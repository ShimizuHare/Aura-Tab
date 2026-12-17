// One pending read per page. Bytes live only in the active view, never the settings cache.
const AuraWallpaperLoader = (() => {
  let pending;
  function prepare(state, storage, measure) {
    const mode = state.wallpaperType;
    if (mode !== 'anime' && mode !== 'custom') return null;
    const field = mode === 'anime' ? 'animeWallpaperUrl' : 'wallpaperUrl';
    const ref = mode === 'anime' ? '_animeRef' : '_customRef';
    const id = state[ref];
    if (!id || state[field]) return null;
    if (pending?.mode === mode && pending.id === id) return pending.promise;
    const entry = pending = { mode, id };
    const start = globalThis.performance?.now();
    const early = storage.takeStartupWallpaper?.(state, mode);
    entry.promise = (early || storage.readWallpaper(state, mode)).then(value => {
      if (!early) measure('wallpaper-read', start);
      if (entry !== pending || state.wallpaperType !== mode || state[ref] !== id || state[field]) return false;
      state[field] = value;
      return true;
    }).finally(() => { if (entry === pending) pending = null; });
    return entry.promise;
  }
  return { prepare };
})();
