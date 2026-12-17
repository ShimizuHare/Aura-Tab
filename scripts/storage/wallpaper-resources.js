// Resource keys are fixed. A revision in both records detects a concurrent replacement.
const AuraWallpaperResources = (() => {
  const WALLPAPER_RESOURCE_KEYS = { custom: 'aura_wallpaper_custom_v1', anime: 'aura_wallpaper_anime_v1' };
  const slots = [
    { mode: 'custom', field: 'wallpaperUrl', ref: '_customRef' },
    { mode: 'anime', field: 'animeWallpaperUrl', ref: '_animeRef' },
  ];

  // Only embedded images need separate storage. Keep editable web addresses inline.
  function split(source, changes) {
    const state = { ...source }, resources = {};
    for (const { mode, field, ref } of slots) {
      const key = WALLPAPER_RESOURCE_KEYS[mode];
      const value = source[field];
      if (typeof value === 'string' && /^data:/i.test(value)) {
        const id = String(source._auraRevision);
        state[field] = '';
        state[ref] = id;
        resources[key] = { id, value };
      } else if (source[ref] && Object.hasOwn(changes, field)) {
        // Replacing an upload with an address must also release its old bytes.
        delete state[ref];
        resources[key] = null;
      }
    }
    return { state, resources };
  }

  async function read(snapshot, mode) {
    const slot = slots.find(s => s.mode === mode);
    if (!slot) return '';
    const id = snapshot[slot.ref];
    if (snapshot[slot.field] || !id) return snapshot[slot.field] || '';
    const key = WALLPAPER_RESOURCE_KEYS[mode];
    const resource = await new Promise((resolve, reject) => {
      chrome.storage.local.get([key], result => {
        const error = chrome.runtime.lastError;
        if (error) reject(Object.assign(new Error(error.message), { code: 'WALLPAPER_UNAVAILABLE' }));
        else resolve(result?.[key]);
      });
    });
    if (resource?.id !== id || typeof resource.value !== 'string' || !/^data:/i.test(resource.value)) {
      throw Object.assign(new Error('Wallpaper storage changed or missing'), { code: 'WALLPAPER_UNAVAILABLE' });
    }
    return resource.value;
  }
  // A one-use promise bridges the head and the page loader. Never hydrate the
  // committed snapshot or share a speculative read with export validation.
  let startup;
  function preload(snapshot) {
    startup = null;
    if (snapshot.onboardingAccepted !== true || snapshot.expDebugOnboarding) return;
    const slot = slots.find(s => s.mode === snapshot.wallpaperType);
    if (!slot || !snapshot[slot.ref] || snapshot[slot.field]) return;
    const start = globalThis.performance?.now();
    const entry = { slot, id: snapshot[slot.ref] };
    startup = entry;
    entry.promise = read(snapshot, slot.mode).then(value => {
      try { globalThis.performance?.measure?.('aura:wallpaper-read', { start }); } catch {}
      return value;
    });
    entry.promise.catch(() => { if (startup === entry) startup = null; });
  }
  function take(snapshot, mode) {
    const entry = startup;
    startup = null;
    if (entry && entry.slot.mode === mode && snapshot[entry.slot.ref] === entry.id) return entry.promise;
    return null;
  }
  function invalidate(snapshot) {
    if (startup && (!snapshot.onboardingAccepted || snapshot.expDebugOnboarding ||
        snapshot.wallpaperType !== startup.slot.mode || snapshot[startup.slot.ref] !== startup.id)) startup = null;
  }
  return { split, read, preload, take, invalidate };
})();
