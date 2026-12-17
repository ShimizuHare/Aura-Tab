/* Central serialized settings backend for the MV3 extension. */
if (typeof STORAGE_KEY === 'undefined' && typeof importScripts === 'function') {
  importScripts('settings-defaults.js', 'shared/equal.js', 'storage/wallpaper-resources.js');
}

(() => {
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  let queue = Promise.resolve();

  function clone(value) {
    return structuredClone(value);
  }

  function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function error(code, message) {
    const value = new Error(message);
    value.code = code;
    return value;
  }

  function readStored() {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get([STORAGE_KEY], (result) => {
        const lastError = chrome.runtime.lastError;
        if (lastError) return reject(lastError);
        resolve(result && result[STORAGE_KEY]);
      });
    });
  }

  function writeBundle(state, resources = {}) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [STORAGE_KEY]: state, ...resources }, () => {
        const lastError = chrome.runtime.lastError;
        if (lastError) return reject(lastError);
        resolve();
      });
    });
  }

  function currentState(data) {
    const saved = record(data) ? data : {};
    return { ...clone(DEFAULT_STATE), ...saved,
      _auraRevision: Number.isSafeInteger(saved._auraRevision) && saved._auraRevision >= 0 ? saved._auraRevision : 0 };
  }

  async function migrateLegacy(current) {
    const { state, resources } = AuraWallpaperResources.split(current, {});
    if (!Object.keys(resources).length) return current;
    // One set replaces inline bytes and writes both resources without staging a second copy.
    try {
      await writeBundle(state, resources);
      return state;
    } catch {
      // Keep the old representation usable and retry on the next load or write.
      return current;
    }
  }

  function validateLink(link, label = 'link') {
    if (!record(link) || typeof link.id !== 'string' || !link.id ||
        Object.keys(link).some((key) => ['__proto__', 'prototype', 'constructor'].includes(key))) {
      throw error('INVALID_ARGUMENT', `Invalid ${label}`);
    }
  }

  function validatePatch(patch) {
    if (!record(patch)) throw error('INVALID_ARGUMENT', 'Patch must be an object');
    for (const key of Object.keys(patch)) {
      if (['__proto__', 'prototype', 'constructor', 'links', '_auraRevision'].includes(key) || !own(DEFAULT_STATE, key)) {
        throw error('INVALID_PATCH', `Patch field is not allowed: ${key}`);
      }
      const expected = DEFAULT_STATE[key];
      const value = patch[key];
      if (typeof value !== typeof expected || (typeof value === 'number' && !Number.isFinite(value))) {
        throw error('INVALID_PATCH', `Invalid value for ${key}`);
      }
    }
  }

  function validateImport(patch, expectedRevision) {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw error('INVALID_ARGUMENT', 'Invalid expected revision');
    if (!record(patch)) throw error('INVALID_ARGUMENT', 'Patch must be an object');
    const fields = { ...patch };
    delete fields.links;
    validatePatch(fields);
    if (own(patch, 'links')) {
      if (!Array.isArray(patch.links)) throw error('INVALID_PATCH', 'Links must be an array');
      const ids = new Set();
      for (const link of patch.links) {
        validateLink(link, 'imported link');
        if (ids.has(link.id)) throw error('INVALID_PATCH', 'Duplicate imported link ID');
        ids.add(link.id);
      }
    }
  }

  async function runOperation(message) {
    const current = currentState(await readStored());
    if (message.action === 'load') return migrateLegacy(current);
    let next;
    let patch = {};
    if (message.action === 'update') {
      validatePatch(message.patch);
      patch = filterImportedWallpaper(current, message);
      if (!Object.keys(patch).length) return current;
      next = { ...current, ...patch };
    } else if (message.action === 'importSettings') {
      validateImport(message.patch, message.expectedRevision);
      if (current._auraRevision !== message.expectedRevision) throw error('IMPORT_CONFLICT', 'Settings changed since the import was prepared');
      patch = message.patch;
      next = { ...current, ...patch };
    } else if (message.action === 'editLink') {
      next = applyLinkEdit(current, message.operation);
    } else throw error('INVALID_ACTION', 'Unknown settings action');
    next._auraRevision = current._auraRevision + 1;
    if (message.action === 'importSettings') next._auraImportRevision = next._auraRevision;
    const { state: snapshot, resources } = AuraWallpaperResources.split(next, patch);
    await writeBundle(snapshot, resources);
    chrome.runtime.sendMessage({ type: 'aura-settings', event: 'committed', snapshot }, () => {
      // Broadcast errors are irrelevant to the already committed write.
      void chrome.runtime.lastError;
    });
    return snapshot;
  }

  function applyLinkEdit(state, operation) {
    if (!record(operation)) throw error('INVALID_ARGUMENT', 'Invalid link operation');
    const links = Array.isArray(state.links) ? clone(state.links) : clone(DEFAULT_STATE.links);
    const index = links.findIndex((item) => item && item.id === operation.id);
    switch (operation.type) {
      case 'add': {
        validateLink(operation.link);
        if (links.some((item) => item && item.id === operation.link.id)) throw error('LINK_CONFLICT', 'Link ID already exists');
        links.push(clone(operation.link));
        break;
      }
      case 'edit':
      case 'delete': {
        if (typeof operation.id !== 'string' || !operation.id) throw error('INVALID_ARGUMENT', 'Invalid link ID');
        if (index < 0) throw error('LINK_MISSING', 'Link does not exist');
        validateLink(operation.expected, 'expected link');
        if (operation.expected.id !== operation.id || !auraEqual(links[index], operation.expected)) {
          throw error('LINK_CONFLICT', 'Link changed since it was read');
        }
        if (operation.type === 'delete') links.splice(index, 1);
        else {
          validateLink(operation.link, 'replacement link');
          if (operation.link.id !== operation.id) throw error('INVALID_ARGUMENT', 'Link ID cannot change');
          links[index] = clone(operation.link);
        }
        break;
      }
      case 'pin':
        if (typeof operation.id !== 'string' || !operation.id || typeof operation.pinned !== 'boolean') throw error('INVALID_ARGUMENT', 'Invalid pin operation');
        if (index < 0) throw error('LINK_MISSING', 'Link does not exist');
        links[index] = { ...links[index], pinned: operation.pinned };
        break;
      default:
        throw error('INVALID_ARGUMENT', 'Unknown link operation');
    }
    return { ...state, links };
  }

  function enqueue(message) {
    const task = queue.then(() => runOperation(message));
    queue = task.catch(() => {});
    return task;
  }

  function allowedSender(sender) {
    if (!sender || sender.id !== chrome.runtime.id || typeof sender.url !== 'string') return false;
    try {
      const url = new URL(sender.url);
      return url.protocol === 'chrome-extension:' && url.hostname === chrome.runtime.id;
    } catch {
      return false;
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.type !== 'aura-settings') return false;
    if (message.event === 'committed') return false;
    if (!allowedSender(sender)) {
      sendResponse({ ok: false, error: { code: 'FORBIDDEN', message: 'Extension page required' } });
      return false;
    }
    enqueue(message).then(
      (snapshot) => sendResponse({ ok: true, snapshot }),
      (failure) => sendResponse({ ok: false, error: { code: failure.code || 'STORAGE_ERROR', message: failure.message || 'Settings operation failed' } }),
    );
    return true;
  });
})();
