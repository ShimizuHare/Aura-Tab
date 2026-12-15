/** Page-local drafts overlay the last committed settings until acknowledged. */
const AuraSettings = (() => {
  function create({ storage, delay = 180, onChange = () => {}, onError = () => {}, onSaved = () => {} }) {
    const state = {};
    let committed = {};
    let pending = {};
    let inFlight = {};
    let timer = null;
    let running = null;
    let stopped = false;
    let unsubscribe = () => {};

    function render() {
      const next = { ...committed, ...inFlight, ...pending };
      const keys = new Set([...Object.keys(state), ...Object.keys(next)]);
      // Acknowledgements often change only the revision. Skip unchanged image strings.
      const changed = [...keys].filter((key) => {
        if (key === '_auraRevision' || Object.is(state[key], next[key])) return false;
        if (typeof next[key] !== 'object' || next[key] === null) return true;
        return JSON.stringify(state[key]) !== JSON.stringify(next[key]);
      });
      for (const key of Object.keys(state)) if (!(key in next)) delete state[key];
      Object.assign(state, next);
      if (changed.length) onChange(changed, state);
    }

    function receive(snapshot) {
      if ((snapshot._auraRevision || 0) < (committed._auraRevision || 0)) return;
      // Drop only cache writes created before the import. Slider drafts stay local.
      const expectedImportRevision = committed._auraImportRevision || 0;
      if ((snapshot._auraImportRevision || 0) !== expectedImportRevision) {
        pending = filterImportedWallpaper(snapshot, { patch: pending, expectedImportRevision });
        inFlight = filterImportedWallpaper(snapshot, { patch: inFlight, expectedImportRevision });
      }
      committed = structuredClone(snapshot);
      render();
    }

    async function flush() {
      clearTimeout(timer);
      timer = null;
      if (running) {
        await running;
        if (Object.keys(pending).length) return flush();
        return true;
      }
      if (!Object.keys(pending).length) return true;
      inFlight = pending;
      pending = {};
      let succeeded = false;
      running = (async () => {
        try {
          const snapshot = await storage.update(inFlight, committed._auraImportRevision || 0);
          receive(snapshot);
          inFlight = {};
          render();
          succeeded = true;
          onSaved();
        } catch (error) {
          pending = { ...inFlight, ...pending };
          inFlight = {};
          render();
          onError(error);
        }
      })();
      await running;
      running = null;
      if (succeeded && Object.keys(pending).length) return flush();
      return succeeded;
    }

    return {
      async load() {
        unsubscribe = storage.subscribe(receive);
        receive(await storage.load());
        return state;
      },
      update(patch, { debounce = false } = {}) {
        if (stopped) return Promise.resolve(false);
        pending = { ...pending, ...structuredClone(patch) };
        Object.assign(state, structuredClone(patch));
        if (!debounce) return flush();
        clearTimeout(timer);
        timer = setTimeout(() => { void flush(); }, delay);
        return Promise.resolve(true);
      },
      receive,
      flush,
      stop() { stopped = true; clearTimeout(timer); unsubscribe(); },
    };
  }
  return { create };
})();
