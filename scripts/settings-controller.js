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

    // Only the displayed resource lives in page state. Never copy it into committed.
    const slots = [['custom','wallpaperUrl','_customRef'], ['anime','animeWallpaperUrl','_animeRef']];
    function render() {
      const next = { ...committed, ...inFlight, ...pending };
      for (const [mode, field, ref] of slots) {
        if (Object.hasOwn(pending, field) || Object.hasOwn(inFlight, field)) {
          // Hold the old reference until the writer identifies our exact commit.
          delete next[ref];
          if (!state[ref]) continue;
          next[ref] = state[ref];
        } else if (next[ref] && state[ref] === next[ref] && next.wallpaperType === mode && !next[field]) {
          next[field] = state[field] || '';
        }
      }
      const keys = new Set([...Object.keys(state), ...Object.keys(next)]);
      // Acknowledgements often change only the revision. Skip unchanged image strings.
      const changed = [...keys].filter(key => key !== '_auraRevision' && !auraEqual(state[key], next[key]));
      for (const key of Object.keys(state)) if (!(key in next)) delete state[key];
      Object.assign(state, next);
      if (changed.length) onChange(changed, state);
    }

    function receive(snapshot) {
      // A subscription and the request reply can deliver the same commit in either order.
      // Revision zero is valid on the first load. Unversioned fixtures still need merging.
      if (Number.isSafeInteger(committed._auraRevision) &&
          (snapshot._auraRevision ?? 0) <= committed._auraRevision) return;
      // Drop only cache writes created before the import. Slider drafts stay local.
      const expectedImportRevision = committed._auraImportRevision || 0;
      if ((snapshot._auraImportRevision || 0) !== expectedImportRevision) {
        pending = filterImportedWallpaper(snapshot, { patch: pending, expectedImportRevision });
        inFlight = filterImportedWallpaper(snapshot, { patch: inFlight, expectedImportRevision });
      }
      committed = structuredClone(snapshot);
      render();
    }

    async function drain() {
      while (Object.keys(pending).length) {
        inFlight = pending;
        pending = {};
        try {
          let ack;
          const snapshot = await storage.update(inFlight, committed._auraImportRevision || 0, saved => { ack = saved; });
          const submitted = inFlight;
          // Accept the actual reply only, never a newer snapshot substituted by the client.
          if (ack) for (const [mode, field, ref] of slots) {
            if (!Object.hasOwn(submitted, field) || Object.hasOwn(pending, field)) continue;
            if (ack[ref] && ack[ref] === String(ack._auraRevision)) {
              state[ref] = ack[ref];
              if (state.wallpaperType !== mode) state[field] = '';
            } else if (!ack[ref] && submitted[field] === ack[field]) delete state[ref];
          }
          inFlight = {};
          const previous = committed;
          receive(snapshot);
          // When an inactive upload was overtaken, both URL fields can be empty
          // but the later reference still has to replace the acknowledgement.
          if (previous === committed && (slots.some(([, field, ref]) =>
            Object.hasOwn(submitted, field) && state[ref] !== committed[ref]) ||
            Object.keys(submitted).some(key => !Object.hasOwn(pending, key) &&
              !Object.is(state[key], committed[key])))) render();
          onSaved();
        } catch (error) {
          pending = { ...inFlight, ...pending };
          inFlight = {};
          render();
          onError(error);
          return false;
        }
      }
      return true;
    }

    async function flush() {
      clearTimeout(timer);
      timer = null;
      if (!running && Object.keys(pending).length) running = drain().finally(() => { running = null; });
      if (running && !await running) return false;
      if (running || Object.keys(pending).length) return flush();
      return true;
    }

    return {
      async load() {
        unsubscribe = storage.subscribe(receive);
        receive(await storage.load());
        return state;
      },
      // Font drafts live in the editor, not the generic retry queue. Only
      // publish an acknowledged value; a later slider flush must not retry it.
      async saveFont(patch, expected) {
        if (stopped) return 'failed';
        try {
          receive(await storage.update(patch, committed._auraImportRevision || 0, undefined, expected));
          return 'saved';
        } catch (error) {
          if (error.code !== 'FONT_CONFLICT') return 'failed';
          // The writer can see another tab's commit before its broadcast arrives.
          try { receive(await storage.load()); }
          catch { return 'failed'; }
          return 'conflict';
        }
      },
      update(patch, { debounce = false } = {}) {
        if (stopped) return Promise.resolve(false);
        // Invalid input is not a transient save failure. Keep it out of the retry queue.
        try { AuraSettingsSchema.validatePatch(patch); }
        catch (error) {
          render();
          onError(error);
          return Promise.resolve(false);
        }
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
