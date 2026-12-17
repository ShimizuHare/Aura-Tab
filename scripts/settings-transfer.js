/* Portable preferences only. The consent and debug flags belong to this device. */
globalThis.AuraTransfer = (() => {
  const maxBytes = 12 * 1024 * 1024;
  const enums = {
    theme: ['light', 'dark', 'auto'], cursorTheme: ['light', 'dark', 'auto'],
    engine: ['google', 'bing'], language: ['zh-CN', 'zh-TW', 'ja', 'en', 'ja-kanji', 'neko'],
    seed: ['pixel-blue', 'sage-green', 'terracotta', 'lavender', 'monochrome', 'violet-iris', 'ochre-amber'],
    linkTarget: ['self', 'blank'], dockPosition: ['center', 'left'], dateFormat: ['full', 'compact', 'numeric'],
    timeFormat: ['24h', '12h'],
  };
  const ranges = {
    logoSize: [28, 76, 2], pageScale: [80, 125, 5], glassBlur: [0, 48, 2],
    glassOpacity: [35, 98, 1], dragEffectIntensity: [0.2, 2.5, 0.1],
    spectrumOpacity: [10, 95, 1], spectrumRadius: [0, 24, 1],
    mediaShelfWidth: [150, 420, 10], cursorSize: [20, 56, 2], shortcutIconSize: [18, 40, 1],
    wallpaperBlur: [0, 24, 1], wallpaperDim: [0, 60, 2],
  };
  const addedSwitches = ['mediaShelfShowPrev', 'mediaShelfShowPlay', 'mediaShelfShowNext',
    'calendarUseGoogleIframe', 'expGoogleKeep'];
  const addedKeys = ['dockPosition', 'shortcutIconSize', ...addedSwitches];
  const switches = [...addedSwitches, 'monetEnabled', 'drag3dTilt', 'dragParallax', 'musicSpectrum',
    'searchSuggestionsEnabled', 'mediaShowLyrics', 'mediaShelfShowLyrics', 'shelfPushDock',
    'cursorPhysics', 'showSeconds', 'calendarJapaneseEra', 'calShowCnFestivals',
    'calShowCnHolidays', 'calShowSolarTerms', 'calShowJpHolidays'];
  const fields = [...Object.keys(enums), ...Object.keys(ranges), ...switches, 'customAccent'];
  const legacyFields = fields.filter(key => !addedKeys.includes(key));
  const linkFields = ['id', 'name', 'url', 'pinned', 'iconType', 'iconValue', 'iconColor'];
  const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k]]));
  function check(ok, code = 'INVALID_FILE') {
    if (!ok) throw Object.assign(new Error(code), { code });
  }
  function shape(obj, keys) {
    check(obj && typeof obj === 'object' && !Array.isArray(obj) &&
      Object.keys(obj).every(k => keys.includes(k)));
  }
  function web(value) {
    check(typeof value === 'string' && /^https?:\/\//i.test(value));
    const url = new URL(value);
    check(url.hostname && !url.username && !url.password);
  }
  function embedded(value, validationCache) {
    if (validationCache?.has(value)) return validationCache.get(value);
    if (typeof value !== 'string' || !/^data:image\/(?:png|jpeg|webp|gif|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,/i.test(value)) return false;
    const data = value.slice(value.indexOf(',') + 1);
    let valid = false;
    try { valid = data.length > 0 && atob(data).length > 0; } catch { valid = false; }
    validationCache?.set(value, valid);
    return valid;
  }
  function validImage(value, validationCache) {
    if (embedded(value, validationCache)) return true;
    try { web(value); return true; } catch { return false; }
  }
  function validate(file, validationCache) {
    shape(file, ['format', 'schemaVersion', 'appVersion', 'settings', 'wallpaper', 'links']);
    check(file.format === 'aura-tab-settings' && [1, 2].includes(file.schemaVersion) &&
      typeof file.appVersion === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(file.appVersion));
    const { settings, wallpaper: wp } = file;
    const legacy = file.schemaVersion === 1;
    // A pre-release v1 writer also included dockPosition. No other new keys are valid in v1.
    shape(settings, legacy ? [...legacyFields, 'dockPosition'] : fields);
    const prefs = legacy ? { ...pick(DEFAULT_STATE, addedKeys), ...settings } : settings;
    for (const key of switches) check(typeof prefs[key] === 'boolean');
    for (const [key, values] of Object.entries(enums)) check(values.includes(prefs[key]));
    for (const [key, [min, max, step]] of Object.entries(ranges)) {
      const v = prefs[key];
      const ticks = (v - min) / step;
      check(Number.isFinite(v) && v >= min && v <= max && Math.abs(ticks - Math.round(ticks)) < 1e-6);
    }
    check(typeof prefs.customAccent === 'string' && /^(?:#[a-f0-9]{6})?$/i.test(prefs.customAccent));
    shape(wp, ['type', 'custom', 'anime']);
    check(['none', 'bing', 'anime', 'custom'].includes(wp.type));
    if ('custom' in wp) check(validImage(wp.custom, validationCache), 'INVALID_WALLPAPER');
    if (wp.type === 'anime') check(embedded(wp.anime, validationCache), 'ANIME_UNAVAILABLE');
    else check(!('anime' in wp));
    if ('links' in file) {
      check(Array.isArray(file.links) && file.links.length <= 2000);
      const ids = new Set();
      for (const link of file.links) {
        shape(link, linkFields);
        check(typeof link.id === 'string' && link.id.trim() && !ids.has(link.id));
        ids.add(link.id);
        check(typeof link.name === 'string' && link.name.trim() && typeof link.pinned === 'boolean');
        web(link.url);
        check(['material', 'image', 'lawnicon', 'favicon'].includes(link.iconType));
        check(['primary','secondary','tertiary','blue','green','coral','amber','violet'].includes(link.iconColor));
        check(typeof link.iconValue === 'string');
        if (link.iconType === 'image' && link.iconValue) {
          if (!validImage(link.iconValue, validationCache)) {
            throw Object.assign(new Error('Invalid icon'), { code: 'INVALID_ICON', linkName: link.name });
          }
        } else check(link.iconValue.length <= 256);
      }
    }
    return file;
  }
  function build(state, options, appVersion, validationCache) {
    const wallpaper = { type: state.wallpaperType };
    if (options.custom && state.wallpaperUrl) wallpaper.custom = state.wallpaperUrl;
    if (wallpaper.type === 'anime') wallpaper.anime = state.animeWallpaperUrl;
    // Old readers reject unknown keys, so keep their exact format whenever lossless.
    const extended = addedKeys.some(key => state[key] !== DEFAULT_STATE[key]) ||
      ['ja-kanji', 'neko'].includes(state.language) || ['violet-iris', 'ochre-amber'].includes(state.seed) ||
      state.mediaShelfWidth > 360;
    const file = { format: 'aura-tab-settings', schemaVersion: extended ? 2 : 1, appVersion,
      settings: pick(state, extended ? fields : legacyFields), wallpaper };
    if (options.links) file.links = state.links.map(link => pick(link, linkFields));
    return validate(file, validationCache);
  }
  function create(state, options, appVersion) {
    return build(state, options, appVersion);
  }

  // Count serialized UTF-8 without allocating another buffer for ASCII data URLs.
  function part(text) {
    let size = text.length;
    if (!/[^\x00-\x7f]/.test(text)) return { text, size };
    for (let i = 0; i < text.length; i++) {
      const code = text.codePointAt(i);
      if (code > 0xffff) { size += 2; i++; }
      else if (code >= 0x800) size += 2;
      else if (code >= 0x80) size++;
    }
    return { text, size };
  }

  // The dialog already owns one isolated snapshot. Discard this cache when it changes.
  function exportSession(state, appVersion) {
    const images = new Map(), previews = new Map();
    let header, custom, anime, links;
    return options => {
      const key = (options.custom ? 1 : 0) + (options.links ? 2 : 0);
      if (previews.has(key)) return previews.get(key);
      const file = build(state, options, appVersion, images);
      const wp = file.wallpaper;
      // Keep create() property order. Leave wallpaper and the root object open.
      header ??= part(JSON.stringify({ ...file, links: undefined, wallpaper: { type: wp.type } }).slice(0, -2));
      const parts = [header];
      if (wp.custom) parts.push(custom ??= part(',"custom":' + JSON.stringify(wp.custom)));
      if (wp.anime) parts.push(anime ??= part(',"anime":' + JSON.stringify(wp.anime)));
      parts.push(part('}'));
      if (file.links) parts.push(links ??= part(',"links":' + JSON.stringify(file.links)));
      parts.push(part('}'));
      const size = parts.reduce((sum, p) => sum + p.size, 0);
      const preview = { file, size, blob: () => new Blob(parts.map(p => p.text), { type: 'application/json' }) };
      previews.set(key, preview);
      return preview;
    };
  }
  function parse(text) {
    check(typeof text === 'string' && new Blob([text]).size <= maxBytes);
    return validate(JSON.parse(text));
  }
  async function restore(file, options, loadIcons) {
    const { settings, wallpaper, links } = validate(file);
    const patch = { ...pick(DEFAULT_STATE, addedKeys), ...settings, wallpaperType: wallpaper.type };
    if (options.custom && wallpaper.custom) patch.wallpaperUrl = wallpaper.custom;
    else if (wallpaper.type === 'custom') patch.wallpaperType = 'none';
    if (wallpaper.type === 'anime') patch.animeWallpaperUrl = wallpaper.anime;
    if (options.links && links) {
      patch.links = structuredClone(links);
      const icons = patch.links.filter(link => link.iconType === 'lawnicon');
      if (icons.length) {
        const library = await loadIcons();
        check(Array.isArray(library), 'ICON_UNAVAILABLE');
        const byName = new Map(library.map(item => [item.n, item]));
        for (const link of icons) {
          const entry = byName.get(link.iconValue);
          check(entry, 'ICON_UNAVAILABLE');
          link.lawniconDef = entry.v ? { v: entry.v, p: entry.p } : { p: entry.p };
        }
      }
    }
    return patch;
  }
  return { create, exportSession, parse, restore, maxBytes,
    validImage: value => validImage(value), embedded: value => embedded(value) };
})();