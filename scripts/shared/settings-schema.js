// Shared scalar preference rules. Backup shape/version and image contents are separate concerns.
const AuraSettingsSchema = (() => {
  const enums = {
    theme: ['light', 'dark', 'auto'], cursorTheme: ['light', 'dark', 'auto'],
    engine: ['google', 'bing'], language: ['zh-CN', 'zh-TW', 'ja', 'en', 'ja-kanji', 'neko'],
    seed: ['pixel-blue', 'sage-green', 'terracotta', 'lavender', 'monochrome', 'violet-iris', 'ochre-amber'],
    linkTarget: ['self', 'blank'], dockPosition: ['center', 'left'], dateFormat: ['full', 'compact', 'numeric'],
    dockMode: ['pill', 'taskbar'], launcherMode: ['window', 'fullscreen'],
    timeFormat: ['24h', '12h'],
  };
  const ranges = {
    a11yReduceMotionLevel: [0, 100, 5],
    logoSize: [28, 76, 2], pageScale: [80, 125, 5], glassBlur: [0, 48, 2],
    glassOpacity: [35, 98, 1], dragEffectIntensity: [0.2, 2.5, 0.1],
    spectrumOpacity: [10, 95, 1], spectrumRadius: [0, 24, 1],
    mediaShelfWidth: [150, 420, 10], cursorSize: [20, 56, 2], shortcutIconSize: [18, 40, 1],
    wallpaperBlur: [0, 24, 1], wallpaperDim: [0, 60, 2],
  };
  const addedSwitches = ['mediaShelfShowPrev', 'mediaShelfShowPlay', 'mediaShelfShowNext',
    'calendarUseGoogleIframe', 'expGoogleKeep'];
  const switches = [...addedSwitches, 'monetEnabled', 'drag3dTilt', 'dragParallax', 'musicSpectrum',
    'searchSuggestionsEnabled', 'mediaShowLyrics', 'mediaShelfShowLyrics', 'shelfPushDock',
    'cursorPhysics', 'showSeconds', 'calendarJapaneseEra', 'calShowCnFestivals',
    'calShowCnHolidays', 'calShowSolarTerms', 'calShowJpHolidays'];
  // Optional in extended v2/v3. Keep the original required fields unchanged.
  const optionalFields = ['dockMode', 'launcherMode', 'a11yReduceMotionLevel', 'a11yReduceMotion',
    'a11yHighContrast', 'a11yBoldText', 'gestureTrackpadLauncher', 'shortcutSlashSearch', 'showNotesInLauncher'];
  const fields = [...Object.keys(enums), ...Object.keys(ranges), ...switches, 'customAccent']
    .filter(key => !optionalFields.includes(key));
  const wallpaperTypes = ['none', 'bing', 'anime', 'custom'];

  function validValue(key, value) {
    if (!Object.hasOwn(DEFAULT_STATE, key) || key === 'links' || typeof value !== typeof DEFAULT_STATE[key]) return false;
    if (Object.hasOwn(enums, key)) return enums[key].includes(value);
    if (key === 'wallpaperType') return wallpaperTypes.includes(value);
    if (key === 'customAccent') return /^(?:#[a-f0-9]{6})?$/i.test(value);
    if (Object.hasOwn(ranges, key)) {
      const [min, max, step] = ranges[key];
      if (!Number.isFinite(value) || value < min || value > max) return false;
      const ticks = (value - min) / step;
      return Math.abs(ticks - Math.round(ticks)) < 1e-6;
    }
    // Switches, device preferences and wallpaper cache strings use their default type.
    return typeof value === 'boolean' || typeof value === 'string';
  }

  function validatePatch(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw Object.assign(new Error('Patch must be an object'), { code: 'INVALID_ARGUMENT' });
    }
    for (const key of Object.keys(patch)) {
      if (!validValue(key, patch[key])) {
        throw Object.assign(new Error(`Invalid setting: ${key}`), { code: 'INVALID_PATCH' });
      }
    }
  }

  // Compare only after reading the authoritative state in the writer queue/lock.
  // Imports deliberately bypass this: their revision invalidates old wallpaper work.
  function changedPatch(current, message) {
    validatePatch(message.patch);
    const patch = filterImportedWallpaper(current, message);
    const changes = {};
    for (const key of Object.keys(patch)) {
      // A detached image is represented by an empty URL and a live reference.
      // An explicit empty URL here means release the resource, not "unchanged".
      const detached = (key === 'wallpaperUrl' && current._customRef) ||
        (key === 'animeWallpaperUrl' && current._animeRef);
      if (detached || !auraEqual(current[key], patch[key])) changes[key] = patch[key];
    }
    return changes;
  }

  return { validValue, validatePatch, changedPatch, portableFields: fields, optionalFields, addedSwitches };
})();
