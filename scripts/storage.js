/* Browser client for the centralized Aura Tab settings backend. */
(() => {
  const extension = typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime?.sendMessage && chrome.storage?.local;
  const listeners = new Set();
  let latestSnapshot = null;
  let initialLoad = null;

  let localQueue = Promise.resolve();
  let clientQueue = Promise.resolve();
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const forbiddenKeys = ['__proto__', 'prototype', 'constructor'];
  function clone(value) { return structuredClone(value); }
  function makeError(code, message) { const failure = new Error(message || 'Settings operation failed'); failure.code = code || 'STORAGE_ERROR'; return failure; }
  function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }

  function publish(snapshot) {
    if (!isRecord(snapshot)) return;
    const revision = Number.isSafeInteger(snapshot._auraRevision) ? snapshot._auraRevision : 0;
    const lastRevision = latestSnapshot?._auraRevision ?? -1;
    if (revision < lastRevision || (revision === lastRevision && latestSnapshot)) return;
    latestSnapshot = clone(snapshot);
    AuraWallpaperResources.invalidate(latestSnapshot);
    globalThis.AuraThemePreview?.remember(latestSnapshot);
    for (const listener of [...listeners]) { try { listener(clone(latestSnapshot)); } catch (error) { console.error('AuraStorage subscriber failed', error); } }
  }
  function withLocalLock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) return navigator.locks.request('aura_tab_state_v3', fn);
    const task = localQueue.then(fn); localQueue = task.catch(() => {}); return task;
  }
  function readLocal() {
    let stored;
    try { const raw = localStorage.getItem(STORAGE_KEY); stored = raw ? JSON.parse(raw) : null; }
    catch (error) { throw makeError('STORAGE_ERROR', error.message); }
    const source = isRecord(stored) ? stored : {};
    return { ...clone(DEFAULT_STATE), ...source, _auraRevision: Number.isSafeInteger(source._auraRevision) && source._auraRevision >= 0 ? source._auraRevision : 0 };
  }
  function commitLocal(snapshot) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); }
    catch (error) { throw makeError('STORAGE_ERROR', error.message); }
    publish(snapshot); return clone(snapshot);
  }
  function request(action, payload = {}, acknowledge) {
    return new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage({ type: 'aura-settings', action, ...payload }, (response) => {
          const lastError = chrome.runtime.lastError;
          if (lastError) return reject(makeError('STORAGE_ERROR', lastError.message));
          if (!response || response.ok !== true) return reject(makeError(response?.error?.code, response?.error?.message));
          const snapshot = response.snapshot;
          acknowledge?.(snapshot);
          publish(snapshot);
          // Chrome gives this request its own copy. publish() isolates the cache
          // and each subscriber. Only an out-of-order reply needs a newer copy.
          resolve(latestSnapshot && latestSnapshot._auraRevision > (snapshot?._auraRevision ?? -1)
            ? clone(latestSnapshot) : snapshot);
        });
      } catch (error) { reject(makeError('STORAGE_ERROR', error.message)); }
    });
  }
  function validatePatch(patch) {
    if (!isRecord(patch)) throw makeError('INVALID_ARGUMENT', 'Patch must be an object');
    for (const key of Object.keys(patch)) {
      if (forbiddenKeys.includes(key) || key === 'links' || key === '_auraRevision' || !own(DEFAULT_STATE, key)) throw makeError('INVALID_PATCH', `Patch field is not allowed: ${key}`);
      const type = typeof DEFAULT_STATE[key];
      if (typeof patch[key] !== type || (type === 'number' && !Number.isFinite(patch[key]))) throw makeError('INVALID_PATCH', `Invalid value for ${key}`);
    }
  }
  function validateImport(patch, expectedRevision) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw makeError('INVALID_ARGUMENT', 'Invalid expected revision');
    if (!isRecord(patch)) throw makeError('INVALID_ARGUMENT', 'Patch must be an object');
    const fields = { ...patch }; delete fields.links; validatePatch(fields);
    if (own(patch, 'links')) {
      if (!Array.isArray(patch.links)) throw makeError('INVALID_PATCH', 'Links must be an array');
      const ids = new Set();
      for (const link of patch.links) {
        if (!isRecord(link) || typeof link.id !== 'string' || !link.id || Object.keys(link).some(key => forbiddenKeys.includes(key)) || ids.has(link.id)) throw makeError('INVALID_PATCH', 'Invalid or duplicate imported link');
        ids.add(link.id);
      }
    }
  }
  function validateLink(link) {
    if (!isRecord(link) || typeof link.id !== 'string' || !link.id || Object.keys(link).some((key) => forbiddenKeys.includes(key))) throw makeError('INVALID_ARGUMENT', 'Invalid link');
  }
  function applyLinkOperation(state, operation) {
    if (!isRecord(operation)) throw makeError('INVALID_ARGUMENT', 'Invalid link operation');
    const links = Array.isArray(state.links) ? clone(state.links) : clone(DEFAULT_STATE.links);
    const index = links.findIndex((item) => item && item.id === operation.id);
    if (operation.type === 'add') {
      validateLink(operation.link); if (links.some((item) => item && item.id === operation.link.id)) throw makeError('LINK_CONFLICT', 'Link ID already exists'); links.push(clone(operation.link));
    } else if (operation.type === 'edit' || operation.type === 'delete') {
      if (typeof operation.id !== 'string' || !operation.id) throw makeError('INVALID_ARGUMENT', 'Invalid link ID');
      if (index < 0) throw makeError('LINK_MISSING', 'Link does not exist');
      validateLink(operation.expected);
      if (operation.expected.id !== operation.id || !auraEqual(links[index], operation.expected)) throw makeError('LINK_CONFLICT', 'Link changed since it was read');
      if (operation.type === 'delete') links.splice(index, 1);
      else { validateLink(operation.link); if (operation.link.id !== operation.id) throw makeError('INVALID_ARGUMENT', 'Link ID cannot change'); links[index] = clone(operation.link); }
    } else if (operation.type === 'pin') {
      if (typeof operation.id !== 'string' || !operation.id || typeof operation.pinned !== 'boolean') throw makeError('INVALID_ARGUMENT', 'Invalid pin operation');
      if (index < 0) throw makeError('LINK_MISSING', 'Link does not exist'); links[index] = { ...links[index], pinned: operation.pinned };
    } else throw makeError('INVALID_ARGUMENT', 'Unknown link operation');
    return { ...state, links };
  }
  async function localMutate(action, payload = {}) {
    return withLocalLock(() => {
      const current = readLocal(); let next = current;
      if (action === 'update') {
        validatePatch(payload.patch);
        const patch = filterImportedWallpaper(current, payload);
        if (!Object.keys(patch).length) return current;
        next = { ...current, ...clone(patch) };
      } else if (action === 'importSettings') {
        validateImport(payload.patch, payload.expectedRevision);
        if (current._auraRevision !== payload.expectedRevision) throw makeError('IMPORT_CONFLICT', 'Settings changed since the import was prepared');
        next = { ...current, ...clone(payload.patch) };
      } else if (action === 'editLink') next = applyLinkOperation(current, payload.operation);
      next._auraRevision = current._auraRevision + 1;
      if (action === 'importSettings') next._auraImportRevision = next._auraRevision;
      return commitLocal(next);
    });
  }
  function serializedClient(action, payload, acknowledge) {
    const task = clientQueue.then(() => extension ? request(action, payload, acknowledge) : localMutate(action, payload));
    clientQueue = task.catch(() => {});
    return task;
  }

  if (extension) {
    chrome.runtime.onMessage.addListener((message) => { if (message?.type === 'aura-settings' && message.event === 'committed') publish(message.snapshot); return false; });
  } else if (globalThis.window?.addEventListener) {
    window.addEventListener('storage', (event) => {
      // In web previews the defaults script can still be loading in the body.
      if (typeof STORAGE_KEY === 'undefined' || event.key !== STORAGE_KEY || !event.newValue) return;
      try { publish(JSON.parse(event.newValue)); } catch { /* Ignore malformed external data. */ }
    });
  }

  // The extension starts its normal worker request in the head. A later
  // broadcast can win while the rest of the document is still being parsed.
  const early = Boolean(extension && globalThis.document?.currentScript?.hasAttribute('data-startup'));
  async function startLoad() {
    const start = globalThis.performance?.now();
    await request('load');
    try { globalThis.performance?.measure?.('aura:settings-read', { start }); } catch {}
    AuraWallpaperResources.preload(latestSnapshot);
    return true;
  }
  if (early) initialLoad = startLoad().catch(() => false);

  const AuraStorage = {
    early,
    takeStartupWallpaper: AuraWallpaperResources.take,
    readWallpaper: AuraWallpaperResources.read,
    async load() {
      if (initialLoad) {
        const task = initialLoad;
        initialLoad = null;
        // If prefetch failed, retry once at the normal startup point. Let the
        // usual error UI handle persistent failures without writing defaults.
        if (!await task) await startLoad();
        return clone(latestSnapshot);
      }
      if (extension) return request('load');
      const snapshot = readLocal();
      publish(snapshot);
      return clone(latestSnapshot || snapshot);
    },
    update(patch, expectedImportRevision = latestSnapshot?._auraImportRevision || 0, acknowledge) {
      try { validatePatch(patch); } catch (error) { return Promise.reject(error); }
      return serializedClient('update', { patch: clone(patch), expectedImportRevision }, acknowledge);
    },
    importSettings(patch, expectedRevision) {
      try { validateImport(patch, expectedRevision); } catch (error) { return Promise.reject(error); }
      return serializedClient('importSettings', { patch: clone(patch), expectedRevision });
    },
    editLink(operation) { return serializedClient('editLink', { operation: clone(operation) }); },
    subscribe(listener) { if (typeof listener !== 'function') throw new TypeError('Listener must be a function'); listeners.add(listener); return () => listeners.delete(listener); },
  };
  globalThis.AuraStorage = AuraStorage;
})();
