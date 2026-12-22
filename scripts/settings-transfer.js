/* Portable preferences only. The consent and debug flags belong to this device. */
globalThis.AuraTransfer = (() => {
  const maxBytes = 12 * 1024 * 1024;
  const { portableFields: fields, optionalFields, addedSwitches, validValue } = AuraSettingsSchema;
  const addedKeys = ['dockPosition', 'shortcutIconSize', ...addedSwitches];
  const legacyFields = fields.filter(key => !addedKeys.includes(key));
  const linkFields = ['id', 'name', 'url', 'pinned', 'iconType', 'iconValue', 'iconColor'];
  const tintFields = [...linkFields, 'svgTint'];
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
    check(file.format === 'aura-tab-settings' && [1, 2, 3].includes(file.schemaVersion) &&
      typeof file.appVersion === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(file.appVersion));
    const { settings, wallpaper: wp } = file;
    const legacy = file.schemaVersion === 1;
    // A pre-release v1 writer also included dockPosition. No other new keys are valid in v1.
    shape(settings, legacy ? [...legacyFields, 'dockPosition'] : [...fields, ...optionalFields]);
    for (const key of optionalFields) {
      if (Object.hasOwn(settings, key)) check(validValue(key, settings[key]));
    }
    const prefs = legacy ? { ...pick(DEFAULT_STATE, addedKeys), ...settings } : settings;
    for (const key of fields) check(validValue(key, prefs[key]));
    shape(wp, ['type', 'custom', 'anime']);
    check(validValue('wallpaperType', wp.type));
    if ('custom' in wp) check(validImage(wp.custom, validationCache), 'INVALID_WALLPAPER');
    if (wp.type === 'anime') check(embedded(wp.anime, validationCache), 'ANIME_UNAVAILABLE');
    else check(!('anime' in wp));
    if ('links' in file) {
      check(Array.isArray(file.links) && file.links.length <= 2000);
      const ids = new Set();
      for (const link of file.links) {
        shape(link, file.schemaVersion === 3 ? tintFields : linkFields);
        check(typeof link.id === 'string' && link.id.trim() && !ids.has(link.id));
        ids.add(link.id);
        check(typeof link.name === 'string' && link.name.trim() && typeof link.pinned === 'boolean');
        web(link.url);
        check(['material', 'image', 'lawnicon', 'favicon'].includes(link.iconType));
        check(['primary','secondary','tertiary','blue','green','coral','amber','violet'].includes(link.iconColor));
        check(typeof link.iconValue === 'string');
        if (Object.hasOwn(link, 'svgTint')) {
          check(link.svgTint === true && link.iconType === 'image' &&
            (/^data:image\/svg\+xml;/i.test(link.iconValue) ||
             (/^https?:\/\//i.test(link.iconValue) && /\.svg$/i.test(new URL(link.iconValue).pathname))));
        }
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
    const extra = optionalFields.filter(k => state[k] !== undefined && state[k] !== DEFAULT_STATE[k]);
    const extended = extra.length > 0 || addedKeys.some(key => state[key] !== DEFAULT_STATE[key]) ||
      ['ja-kanji', 'neko'].includes(state.language) || ['violet-iris', 'ochre-amber'].includes(state.seed) ||
      state.mediaShelfWidth > 360;
    const tinted = options.links && state.links.some(link => link.svgTint === true);
    const file = { format: 'aura-tab-settings', schemaVersion: tinted ? 3 : extended ? 2 : 1, appVersion,
      settings: pick(state, extended || tinted ? [...fields, ...extra] : legacyFields), wallpaper };
    if (options.links) file.links = state.links.map(link => pick(link, link.svgTint === true ? tintFields : linkFields));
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
    const headers = new Map();
    let custom, anime, links;
    return options => {
      const key = (options.custom ? 1 : 0) + (options.links ? 2 : 0);
      if (previews.has(key)) return previews.get(key);
      const file = build(state, options, appVersion, images);
      const wp = file.wallpaper;
      // Keep create() property order. Leave wallpaper and the root object open.
      // Including tinted links changes both the version and the settings fields.
      if (!headers.has(file.schemaVersion)) {
        headers.set(file.schemaVersion, part(JSON.stringify({ ...file, links: undefined, wallpaper: { type: wp.type } }).slice(0, -2)));
      }
      const parts = [headers.get(file.schemaVersion)];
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
    const patch = { ...pick(DEFAULT_STATE, [...addedKeys, ...optionalFields]), ...settings, wallpaperType: wallpaper.type };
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
    hasExtendedSettings: file => optionalFields.some(k => Object.hasOwn(file.settings, k)),
    validImage: value => validImage(value), embedded: value => embedded(value) };
})();