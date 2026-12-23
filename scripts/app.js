(() => {
  const ENGINES = {
    google: {
      url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    },
    bing: {
      url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
    },
  };

  const ICON_COLORS = AuraLinkIcons.colors;
  const { normalizeUrl } = AuraLinkIcons;

  let state = null;
  let launcherOpen = false;
  let contextTarget = null;
  let contextTrigger = null;
  let linkEditor;
  let fontEditor;
  let settingsReady = false;
  let failedLinkOperation = null;
  const settingsController = AuraSettings.create({
    storage: AuraStorage,
    onChange: (keys) => {
      if (settingsReady) void applySettingsChanges(keys).catch(reportSettingsError);
      else if (state && currentWpSrc) {
        // The local image can be on screen while translations are still pending.
        discardStaleStartupWallpaper();
        if (keys.includes('wallpaperBlur') || keys.includes('wallpaperDim')) syncWallpaperSliders();
      }
    },
    onError: reportSettingsError,
    onSaved: () => $('settingsSaveNotice')?.remove(),
  });

  const $ = (id) => document.getElementById(id);
  const rootEl = document.documentElement;
  const bodyEl = document.body;

  // Search & Logo
  const logoStage = $('logoStage');
  const logoGoogle = $('logoGoogle');
  const logoBing = $('logoBing');
  const searchForm = $('searchForm');
  const searchInput = $('searchInput');
  const searchClearBtn = $('searchClearBtn');
  const searchSuggestions = $('searchSuggestions');

  let suggestions;
  const engineBtns = document.querySelectorAll('.engine-switch__btn');

  // Launcher & Dock
  const launcherToggleBtn = $('launcherToggleBtn');
  const launcherSheet = $('launcherSheet');
  const launcherScrim = $('launcherScrim');
  const launcherFilterInput = $('launcherFilterInput');
  const launcherFilterClear = $('launcherFilterClear');
  const launcherGrid = $('launcherGrid');
  const launcherEmpty = $('launcherEmpty');
  const dockItems = $('dockItems');
  const settingsBtn = $('settingsBtn');
  const addLinkBtn = $('addLinkBtn');

  // Wallpaper
  const wallpaperLayer = $('wallpaperLayer');
  const wallpaperImgA = $('wallpaperImgA');
  const wallpaperImgB = $('wallpaperImgB');
  let activeWpSlot = 'A';
  let wpFadeTimer = null;
  let currentWpSrc = '';
  let wallpaperGeneration = 0;
  let monetPalette = null;
  let transferUI;

  // Settings Window
  const settingsWindow = $('settingsWindow');
  const settingsTitleBar = $('settingsTitleBar');
  const settingsWindowBody = $('settingsWindowBody');
  const settingsResizeHandles = document.querySelectorAll('#settingsWindow [data-resize]');
  const settingsScrollbar = $('settingsScrollbar');
  const settingsScrollThumb = $('settingsScrollThumb');
  const settingsCloseBtn = $('settingsCloseBtn');
  const settingsBackBtn = $('settingsBackBtn');
  const settingsNavItems = document.querySelectorAll('#settingsNav .settings-nav__item');
  const settingsPages = document.querySelectorAll('#settingsWindowBody .settings-page');
  const keepWindow = $('keepWindow');
  const keepTitleBar = $('keepTitleBar');
  const keepWindowBody = $('keepWindowBody');
  const keepResizeHandles = document.querySelectorAll('#keepWindow [data-resize]');
  const keepCloseBtn = $('keepCloseBtn');
  const googleKeepIframe = $('googleKeepIframe');
  const onboardingOverlay = $('onboardingOverlay');
  const onboardingBadge = $('onboardingA9Badge');
  const onboardingSubtitle = $('onboardingSubtitle');
  const onboardingPermStorage = $('onboardingPermStorage');
  const onboardingPermTabs = $('onboardingPermTabs');
  const onboardingPermScripting = $('onboardingPermScripting');
  const onboardingPermExternal = $('onboardingPermExternal');
  const onboardingAcceptBtn = $('onboardingAcceptBtn');
  const onboardingAcceptLabel = $('onboardingAcceptLabel');
  const seedSwatches = document.querySelectorAll('.seed-swatch');
  const modePills = document.querySelectorAll('#modePills .mode-pill');
  const customAccentPicker = $('customAccentPicker');
  const customAccentHex = $('customAccentHex');
  let accentEditor;
  const monetSwitch = $('monetSwitch');
  const monetPaletteRow = $('monetPaletteRow');
  const logoSizeRange = $('logoSizeRange');
  const shortcutIconSizeRange = $('shortcutIconSizeRange');
  const pageScaleRange = $('pageScaleRange');
  const glassBlurRange = $('glassBlurRange');
  const glassOpacityRange = $('glassOpacityRange');
  const drag3dTiltSwitch = $('drag3dTiltSwitch');
  const dragParallaxSwitch = $('dragParallaxSwitch');
  const dragIntensityRange = $('dragIntensityRange');
  const musicSpectrumSwitch = $('musicSpectrumSwitch');
  const searchSuggestionsSwitch = $('searchSuggestionsSwitch');
  const spectrumActionRow = $('spectrumActionRow');
  const spectrumConnectBtn = $('spectrumConnectBtn');
  const spectrumConnectLabel = $('spectrumConnectLabel');
  const spectrumStatusText = $('spectrumStatusText');
  const spectrumSliders = $('spectrumSliders');
  const spectrumOpacityRange = $('spectrumOpacityRange');
  const spectrumRadiusRange = $('spectrumRadiusRange');
  const linkTargetPills = document.querySelectorAll('#linkTargetPills .mode-pill');
  const dockPositionPills = document.querySelectorAll('#dockPositionPills .mode-pill');
  const dockModePills = document.querySelectorAll('#dockModePills .mode-pill');
  const launcherModePills = document.querySelectorAll('#launcherModePills .mode-pill');
  const notesWindow = $('notesWindow');
  let notes;
  const preferenceSwitches = ['showNotesInLauncher', 'gestureTrackpadLauncher', 'shortcutSlashSearch',
    'a11yReduceMotion', 'a11yHighContrast', 'a11yBoldText'];
  const motionRange = $('a11yReduceMotionLevelRange');
  const wallpaperTypeTabs = document.querySelectorAll('#wallpaperTypeTabs .icon-type-tab');
  const wpBingPanel = $('wpBingPanel');
  const wpAnimePanel = $('wpAnimePanel');
  const wpCustomPanel = $('wpCustomPanel');
  const wpSliders = $('wpSliders');
  const bingWallpaperTitle = $('bingWallpaperTitle');
  const refreshBingBtn = $('refreshBingBtn');
  const refreshAnimeBtn = $('refreshAnimeBtn');
  const animeProgress = $('animeProgress');
  const wallpaperUrlInput = $('wallpaperUrlInput');
  const wallpaperFileInput = $('wallpaperFileInput');
  const wallpaperWebpSwitch = $('wallpaperWebpSwitch');
  const wpBlurRange = $('wpBlurRange');
  const wpDimRange = $('wpDimRange');
  const timeFormatPills = document.querySelectorAll('#timeFormatPills .mode-pill');
  const showSecondsSwitch = $('showSecondsSwitch');
  const calendarJapaneseEraRow = $('japaneseEraRow');
  const calendarJapaneseEraSwitch = $('japaneseEraSwitch');
  const dateFormatDropdown = $('dateFormatDropdown');
  const dateFormatBtn = $('dateFormatBtn');
  const dateFormatLabel = $('dateFormatLabel');
  const dateFormatMenu = $('dateFormatMenu');
  const dateFormatOptions = document.querySelectorAll('#dateFormatMenu .md3e-dropdown__option');
  const mediaShowLyricsSwitch = $('mediaShowLyricsSwitch');
  const mediaShelfLyricsRow = $('mediaShelfLyricsRow');
  const mediaShelfLyricsSwitch = $('mediaShelfLyricsSwitch');
  const mediaShelfPrevSwitch = $('mediaShelfPrevSwitch');
  const mediaShelfPlaySwitch = $('mediaShelfPlaySwitch');
  const mediaShelfNextSwitch = $('mediaShelfNextSwitch');
  const mediaShelfWidthRange = $('mediaShelfWidthRange');
  const shelfPushDockSwitch = $('shelfPushDockSwitch');
  const cursorThemePills = document.querySelectorAll('#cursorThemePills .mode-pill');
  const cursorSizeRange = $('cursorSizeRange');
  const cursorPhysicsSwitch = $('cursorPhysicsSwitch');
  const calCnFestivalsSwitch = $('calCnFestivalsSwitch');
  const calCnHolidaysSwitch = $('calCnHolidaysSwitch');
  const calSolarTermsSwitch = $('calSolarTermsSwitch');
  const calJpHolidaysSwitch = $('calJpHolidaysSwitch');
  const calGoogleIframeSwitch = $('calGoogleIframeSwitch');
  const expGoogleKeepSwitch = $('expGoogleKeepSwitch');
  const expDebugOnboardingSwitch = $('expDebugOnboardingSwitch');
  const langRadios = document.querySelectorAll('#langRadioList .lang-radio-row');

  // Context Menu & Link Dialog
  const itemContextMenu = $('itemContextMenu');
  const ctxPinIcon = $('ctxPinIcon');
  const ctxPinLabel = $('ctxPinLabel');
  const linkDialogScrim = $('linkDialogScrim');

  function reportSettingsError(error, operation = null, currentLink = null, retryForm = null) {
    console.warn('Aura Tab settings operation failed', error);
    const noticeId = operation ? 'linkSaveNotice' : 'settingsSaveNotice';
    let notice = $(noticeId);
    if (!notice) {
      notice = document.createElement('div');
      notice.id = noticeId;
      notice.className = 'settings-save-notice';
      notice.setAttribute('role', 'alert');
    }
    // Form retry/overwrite actions must remain reachable in the modal's Tab cycle.
    const inEditor = operation?.type === 'edit' || operation?.type === 'add';
    const host = inEditor ? linkDialogScrim : document.body;
    if (notice.parentElement !== host) {
      notice.inert = false;
      host.appendChild(notice);
    }
    const text = document.createElement('span');
    const conflict = error.code === 'LINK_CONFLICT';
    const missing = error.code === 'LINK_MISSING';
    text.textContent = conflict
      ? AuraI18n.t('settingsLinkConflict', '此链接已在其他页面修改。输入已保留，请重新编辑后保存。')
      : missing ? AuraI18n.t('settingsLinkMissing', '此链接已在其他页面删除，输入已保留。')
      : AuraI18n.t('settingsSaveFailed', '设置未保存，请重试。');
    notice.replaceChildren(text);
    if (conflict && currentLink && operation?.type === 'edit') {
      text.textContent = `${AuraI18n.t('settingsLinkReview', '其他标签页保存了以下链接。请核对后再覆盖。')}\n${currentLink.name}\n${currentLink.url}`;
      const overwrite = document.createElement('button');
      overwrite.type = 'button';
      overwrite.textContent = AuraI18n.t('settingsLinkOverwrite', '用当前输入覆盖');
      // Authorize only the snapshot shown for review, never a later version.
      overwrite.addEventListener('click', () => retryForm(currentLink));
      notice.appendChild(overwrite);
    } else if (!conflict && !missing) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = AuraI18n.t('settingsRetry', '重试');
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        if (!settingsReady) { window.location.reload(); return; }
        if (!operation) await settingsController.flush();
        else if (operation.type === 'edit' || operation.type === 'add') {
          if (operation === failedLinkOperation) retryForm();
        } else await commitLink(operation);
        retry.disabled = false;
      });
      notice.appendChild(retry);
    } else if (operation?.type !== 'edit') {
      setTimeout(() => { if (notice.contains(text)) notice.remove(); }, 6000);
    }
  }

  function persistSettings(keys, debounce = false) {
    const patch = Object.fromEntries(keys.map((key) => [key, state[key]]));
    return settingsController.update(patch, { debounce });
  }

  function flushSliderSettings() {
    void settingsController.flush();
  }

  function bindSliderFlush() {
    [logoSizeRange, shortcutIconSizeRange, pageScaleRange, glassBlurRange, glassOpacityRange, dragIntensityRange, spectrumOpacityRange, spectrumRadiusRange, wpBlurRange, wpDimRange, mediaShelfWidthRange, cursorSizeRange, motionRange].forEach((input) => {
      input.addEventListener('change', flushSliderSettings);
      input.addEventListener('pointerup', flushSliderSettings);
      input.addEventListener('keyup', flushSliderSettings);
    });
  }

  async function commitLink(operation, form = null) {
    try {
      const snapshot = await AuraStorage.editLink(operation);
      settingsController.receive(snapshot);
      if (form && !form.isCurrent()) return false;
      failedLinkOperation = null;
      $('linkSaveNotice')?.remove();
      return true;
    } catch (error) {
      if (form && !form.isCurrent()) return false;
      let currentLink = null;
      if (operation.type === 'edit' && error.code === 'LINK_CONFLICT') {
        try {
          const latest = await AuraStorage.load();
          currentLink = latest.links.find(link => link.id === operation.id);
          if (!currentLink) error = { code: 'LINK_MISSING' };
        } catch (readError) {
          error = readError;
        }
        if (form && !form.isCurrent()) return false;
      }
      failedLinkOperation = error.code === 'LINK_CONFLICT' || error.code === 'LINK_MISSING' ? null : operation;
      reportSettingsError(error, operation, currentLink, form?.retry);
      return false;
    }
  }

  async function applySettingsChanges(keys) {
    if (!settingsReady) return;
    const changed = new Set(keys);
    const has = (...fields) => fields.some((field) => changed.has(field));
    // Cancel even same-image refreshes before language loading can yield.
    if (has('_auraImportRevision')) ++wallpaperGeneration;
    if (has('engine', 'language', 'searchSuggestionsEnabled')) suggestions.dismiss();
    if (has('engine')) applyEngine(state.engine, false);
    if (has('theme', 'seed', 'customAccent', 'monetEnabled', 'logoSize', 'shortcutIconSize', 'pageScale', 'glassBlur', 'glassOpacity', 'mediaShelfWidth', 'cursorTheme', 'cursorSize', 'cursorPhysics',
      'dockPosition', 'dockMode', 'launcherMode', 'gestureTrackpadLauncher', 'a11yHighContrast', 'a11yBoldText', 'a11yReduceMotion', 'a11yReduceMotionLevel')) applyAppearance(false, changed);
    if (has('customFontEnabled', 'customFontFamily', 'customFontWeight')) fontEditor.sync();
    else if (has('a11yBoldText')) fontEditor.syncWeight();
    if (has('links', 'linkTarget')) renderDock();
    if (has('links', 'linkTarget', 'expGoogleKeep', 'showNotesInLauncher')) renderLauncher(true);
    if (has('expGoogleKeep') && !state.expGoogleKeep) closeKeepWindow();
    if (has('musicSpectrum') && !state.musicSpectrum && typeof AuraSpectrum !== 'undefined') AuraSpectrum.stopCapture();
    if (has('spectrumOpacity', 'spectrumRadius') && typeof AuraSpectrum !== 'undefined') AuraSpectrum.setOptions({ opacity: state.spectrumOpacity, radius: state.spectrumRadius });
    // Only synchronize the URL field when the committed URL itself changed.
    syncSettingsUI(has('wallpaperUrl') && document.activeElement !== wallpaperUrlInput, changed);
    if (has('timeFormat', 'showSeconds', 'calendarJapaneseEra', 'dateFormat', 'calShowCnFestivals', 'calShowCnHolidays', 'calShowSolarTerms', 'calShowJpHolidays', 'calendarUseGoogleIframe', 'mediaShowLyrics', 'mediaShelfShowLyrics', 'mediaShelfShowPrev', 'mediaShelfShowPlay', 'mediaShelfShowNext', 'shelfPushDock', 'musicSpectrum')) AuraInfoShelf.refresh(state, keys);
    else if (has('mediaShelfWidth', 'dockPosition', 'dockMode', 'pageScale', 'a11yBoldText')) AuraInfoShelf.updateDockPush();
    if (has('language')) void refreshLanguage().catch(reportSettingsError);
    if (has('wallpaperBlur', 'wallpaperDim')) syncWallpaperSliders();
    if (has('wallpaperType') || (state.wallpaperType === 'custom' && has('wallpaperUrl', '_customRef')) ||
        (state.wallpaperType === 'anime' && has('animeWallpaperUrl', '_animeRef')) ||
        (state.wallpaperType === 'bing' && has('bingWallpaperUrl'))) {
      await applyWallpaper(false, { remote: true });
    } else if (has('monetEnabled', 'customAccent')) {
      await runMonetExtraction(false, true);
    }
  }

  function updateSliderTrack(input) {
    if (!input) return;
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const val = Number(input.value) || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--pct', `${Math.min(100, Math.max(0, pct))}%`);
  }

  function syncAllSliders() {
    document.querySelectorAll('.md3e-slider').forEach(updateSliderTrack);
  }

  async function loadSvgLogo(path, container) {
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL(path)
        : path;
      const res = await fetch(url);
      const text = await res.text();
      const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
      const svg = doc.querySelector('svg');
      if (svg) {
        svg.removeAttribute('width');
        svg.removeAttribute('height');
        container.replaceChildren(svg);
      }
    } catch {
      container.textContent = path.includes('Google') ? 'Google' : 'Bing';
    }
  }

  function applyEngine(engine, persist = true) {
    const key = ENGINES[engine] ? engine : 'google';
    if (state?.engine !== key) suggestions?.dismiss();
    state.engine = key;
    rootEl.setAttribute('data-engine', key);
    searchInput.placeholder = key === 'google'
      ? AuraI18n.t('searchPlaceholderGoogle', '在 Google 上搜索...')
      : AuraI18n.t('searchPlaceholderBing', '在必应上搜索...');

    searchInput.setAttribute('aria-label', searchInput.placeholder);
    searchClearBtn.setAttribute('aria-label', AuraI18n.t('searchClearLabel', '清空搜索框'));
    $('searchSubmitBtn').setAttribute('aria-label', AuraI18n.t('searchTooltip', '搜索'));
    logoGoogle.classList.toggle('is-active', key === 'google');
    logoBing.classList.toggle('is-active', key === 'bing');

    engineBtns.forEach((btn) => {
      const active = btn.dataset.engine === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (persist) void persistSettings(['engine']);
  }

  function motionScale() {
    return state.a11yReduceMotion ? 1 - (state.a11yReduceMotionLevel ?? 50) / 100 : 1;
  }

  // Shorten finite transitions, slow continuous loops instead of accelerating them.
  // CSS handles 100% so no frame is shown in the initial animation pose.
  function scaleMotion(animation) {
    const scale = motionScale();
    const continuous = animation.effect?.getTiming().iterations === Infinity;
    const rate = continuous ? scale : 1 / Math.max(scale, 0.05);
    if (animation.playbackRate !== rate) animation.updatePlaybackRate(rate);
  }

  function updateMotion() {
    const scale = motionScale();
    const previous = rootEl.getAttribute?.('data-motion');
    if (scale === 1 && previous === 'normal') return;
    // animation:none cancels the entrance without firing animationend.
    if (scale === 0) {
      delete settingsWindow.dataset.settingsTransition;
      activeLaunch?.skip();
    }
    rootEl.setAttribute('data-motion', scale === 0 ? 'off' : scale === 1 ? 'normal' : 'reduced');
    rootEl.style.setProperty('--motion-scale', String(scale));
    if (typeof AuraSpectrum !== 'undefined') AuraSpectrum.setOptions({ motion: scale });
    if (scale > 0 && (previous === 'off' || previous === 'reduced' || scale < 1)) {
      for (const animation of document.getAnimations?.() || []) {
        // Removing animation:none recreates CSS entrances on already visible panels.
        // Finish those before paint, not transitions, loops or later user actions.
        if (previous === 'off' && animation.animationName &&
            Number.isFinite(animation.effect?.getTiming().iterations)) {
          animation.finish();
        } else {
          scaleMotion(animation);
        }
      }
    }
  }

  function setSelected(button, selected) {
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }

  function applyAppearance(persist = true, changed = null) {
    const has = key => !changed || changed.has(key);
    if (has('theme')) rootEl.setAttribute('data-theme', state.theme);
    if (has('gestureTrackpadLauncher')) {
      rootEl.setAttribute('data-launcher-gestures', String(state.gestureTrackpadLauncher !== false));
    }
    if (has('dockPosition')) rootEl.setAttribute('data-dock-position', state.dockPosition || 'center');
    if (has('dockMode')) {
      const mode = state.dockMode || 'pill';
      if (rootEl.getAttribute?.('data-dock-mode') !== mode) {
        rootEl.setAttribute('data-dock-switching', '');
        rootEl.setAttribute('data-dock-mode', mode);
        // Commit the new alignment after shelf measurements, before paint.
        // Only the horizontal transition is suppressed, not the entrance.
        queueMicrotask(() => {
          void dockItems.offsetWidth;
          rootEl.removeAttribute('data-dock-switching');
        });
      }
    }
    if (has('launcherMode')) rootEl.setAttribute('data-launcher-mode', state.launcherMode || 'window');
    if (has('a11yHighContrast')) rootEl.setAttribute('data-high-contrast', String(!!state.a11yHighContrast));
    if (has('a11yBoldText')) rootEl.setAttribute('data-bold-text', String(!!state.a11yBoldText));
    if (has('a11yReduceMotion') || has('a11yReduceMotionLevel')) updateMotion();
    if (has('seed')) rootEl.setAttribute('data-seed', state.seed);
    if (has('logoSize')) rootEl.style.setProperty('--logo-height', `${state.logoSize || 46}px`);
    if (has('shortcutIconSize')) rootEl.style.setProperty('--shortcut-icon-size', `${state.shortcutIconSize || 26}px`);
    if (has('pageScale')) rootEl.style.setProperty('--page-scale', String((state.pageScale || 100) / 100));
    if (has('glassBlur')) rootEl.style.setProperty('--glass-blur', `${state.glassBlur ?? 28}px`);
    if (has('glassOpacity')) rootEl.style.setProperty('--glass-opacity', `${state.glassOpacity ?? 78}%`);
    if (has('mediaShelfWidth')) rootEl.style.setProperty('--media-shelf-width', `${state.mediaShelfWidth || 230}px`);
    if (typeof AuraCursor !== 'undefined' && (has('theme') || has('cursorSize') || has('cursorTheme') || has('cursorPhysics'))) AuraCursor.refresh(state);
    if (!has('theme') && !has('seed') && !has('customAccent') && !has('monetEnabled')) return;

    let seedHex = '#1a73e8';
    seedSwatches.forEach((el) => {
      if (el.dataset.seed === state.seed) seedHex = el.style.getPropertyValue('--swatch').trim() || seedHex;
      setSelected(el, !state.customAccent && !state.monetEnabled && el.dataset.seed === state.seed);
    });
    modePills.forEach((el) => setSelected(el, el.dataset.mode === state.theme));
    monetSwitch.checked = Boolean(state.monetEnabled);

    const accent = state.customAccent || seedHex;
    customAccentPicker.value = accent;
    customAccentPicker.style.setProperty('--accent-color', accent);
    customAccentPicker.classList.toggle('is-active', Boolean(state.customAccent && !state.monetEnabled));
    customAccentHex.textContent = accent.toUpperCase();
    if (state.customAccent) {
      AuraMonet.applyCustomHex(state.customAccent, state.theme, state.monetEnabled);
    } else {
      AuraMonet.clearCustom();
    }

    if (persist) void persistSettings(['theme']);
  }

  function getActiveWallpaperSrc() {
    let src;
    if (state.wallpaperType === 'bing') src = state.bingWallpaperUrl;
    else if (state.wallpaperType === 'anime') src = state.animeWallpaperUrl;
    else if (state.wallpaperType === 'custom') src = state.wallpaperUrl;
    return typeof src === 'string' ? src : '';
  }

  function monetPaletteVisible() {
    return !settingsWindow.hidden && activeSettingsPage === 'appearance' && settingsWindow.dataset.settingsView === 'detail';
  }

  function clearMonetPalette() {
    if (monetPalette) monetPaletteRow.replaceChildren();
    monetPalette = null;
    monetPaletteRow.hidden = true;
  }

  function showMonetPalette() {
    if (state.monetEnabled && monetPaletteVisible()) {
      void runMonetExtraction(false, true).catch(reportSettingsError);
    }
  }

  async function runMonetExtraction(forceApply = false, remote = false, invalidate = false) {
    const generation = wallpaperGeneration;
    const previousAccent = state.customAccent;
    const src = getActiveWallpaperSrc();
    if (invalidate || monetPalette?.src !== src || !state.monetEnabled) clearMonetPalette();
    if (!state.monetEnabled || !src) return;
    const chooseAccent = !remote && (forceApply || !previousAccent);
    if (!chooseAccent && !monetPaletteVisible()) return;

    // Keep just this page's current palette. Share the promise while sampling.
    const entry = monetPalette ??= { src, result: AuraMonetPreferences.sample(src), buttons: [] };
    let palette;
    try {
      palette = await entry.result;
    } catch {
      palette = { colors: [] };
    }
    if (entry !== monetPalette || generation !== wallpaperGeneration || !state.monetEnabled || src !== getActiveWallpaperSrc()) return;
    const { colors } = palette;
    if (colors.length === 0) {
      monetPalette = null;
      monetPaletteRow.hidden = true;
      return;
    }
    const target = chooseAccent && previousAccent === state.customAccent
      ? AuraMonetPreferences.preferred(palette) : state.customAccent;
    if (target !== state.customAccent) {
      state.customAccent = target;
      applyAppearance(false, new Set(['customAccent']));
      void persistSettings(['customAccent']);
    }
    if (!monetPaletteVisible()) return;
    function markSelection() {
      entry.buttons.forEach(btn => {
        btn.className = `monet-chip${state.customAccent === btn.title ? ' is-active' : ''}`;
      });
    }
    if (!entry.buttons.length) colors.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.background = hex;
      btn.title = hex;
      btn.addEventListener('click', () => {
        if (monetPalette !== entry || !state.monetEnabled || src !== getActiveWallpaperSrc()) return;
        AuraMonetPreferences.remember(palette, hex);
        if (state.customAccent === hex) return;
        state.customAccent = hex;
        applyAppearance(false, new Set(['customAccent']));
        void persistSettings(['customAccent']);
        markSelection();
      });
      entry.buttons.push(btn);
      monetPaletteRow.appendChild(btn);
    });
    markSelection();
    monetPaletteRow.hidden = false;
  }

  async function fetchBingDaily(force, generation) {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (!force && state.bingWallpaperUrl && state.bingWallpaperDate === todayStr) {
      bingWallpaperTitle.textContent = state.bingWallpaperTitle || 'Bing Daily';
      return;
    }
    try {
      const res = await fetch('https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN');
      if (res.ok === false) return;
      const data = await res.json();
      if (generation !== wallpaperGeneration || state.wallpaperType !== 'bing') return;
      const item = data?.images?.[0];
      if (item?.url) {
        state.bingWallpaperUrl = `https://www.bing.com${item.url}`;
        state.bingWallpaperTitle = item.title || item.copyright || 'Bing Daily';
        state.bingWallpaperDate = todayStr;
        bingWallpaperTitle.textContent = state.bingWallpaperTitle;
        void persistSettings(['bingWallpaperUrl', 'bingWallpaperTitle', 'bingWallpaperDate']);
        return true;
      }
    } catch {
      if (generation === wallpaperGeneration) bingWallpaperTitle.textContent = 'Bing Daily (Offline)';
    }
  }

  async function fetchAnimeWallpaper(force, generation) {
    if (!force && (state.animeWallpaperUrl || state._animeRef)) return;
    if (animeProgress) animeProgress.hidden = false;
    if (refreshAnimeBtn) refreshAnimeBtn.disabled = true;
    try {
      const res = await fetch(`https://api.mtyqx.cn/tapi/random.php?t=${Date.now()}`);
      if (!res.ok) return;
      const blob = await res.blob();
      if (!blob.size || !blob.type.startsWith('image/')) return;
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(blob);
      });
      if (generation !== wallpaperGeneration || state.wallpaperType !== 'anime') return;
      // A successful HTTP response can still contain an invalid image.
      const image = new Image();
      image.src = dataUrl;
      await image.decode();
      if (generation !== wallpaperGeneration || state.wallpaperType !== 'anime') return;
      if (image.naturalWidth && image.naturalHeight) {
        state.animeWallpaperUrl = dataUrl;
        void persistSettings(['animeWallpaperUrl']);
        return true;
      }
    } catch {
      // Keep the last good image. A random URL would change on reload.
    } finally {
      if (generation === wallpaperGeneration || state.wallpaperType !== 'anime') {
        if (animeProgress) animeProgress.hidden = true;
        if (refreshAnimeBtn) refreshAnimeBtn.disabled = false;
      }
    }
  }

  function syncWallpaperSliders() {
    wpBlurRange.value = String(state.wallpaperBlur || 0);
    wpDimRange.value = String(state.wallpaperDim ?? 16);
    updateSliderTrack(wpBlurRange);
    updateSliderTrack(wpDimRange);

    rootEl.style.setProperty('--wp-blur', `${state.wallpaperBlur || 0}px`);
    rootEl.style.setProperty('--wp-dim', String((state.wallpaperDim ?? 16) / 100));
  }

  // Local User Timing entries only. Start 0 is navigation; no resource or query data.
  function measurePage(name, start = 0) {
    try { globalThis.performance?.measure?.(`aura:${name}`, { start }); }
    catch { /* Optional diagnostics must never block initialization. */ }
  }

  // A startup load and the regular wallpaper pass share the same image and callbacks.
  function loadWallpaperSlot(src, initial) {
    const nextSlot = activeWpSlot === 'A' ? 'B' : 'A';
    const nextImg = nextSlot === 'A' ? wallpaperImgA : wallpaperImgB;
    if (src === currentWpSrc) {
      // The cached image may be ready before its queued load event runs.
      if (nextImg.onload && nextImg.complete && nextImg.naturalWidth > 0 && nextImg.src === src) {
        nextImg.onload();
      }
      return;
    }
    currentWpSrc = src;
    const prevImg = activeWpSlot === 'A' ? wallpaperImgA : wallpaperImgB;
    const isCurrent = () => nextImg.onload === reveal && currentWpSrc === src && getActiveWallpaperSrc() === src;
    function reveal() {
      // decode(), load and the complete fast path can all win this race.
      if (!isCurrent()) return;
      nextImg.onload = nextImg.onerror = null;
      if (initial) {
        bodyEl.classList.add('is-wallpaper-starting');
        syncWallpaperSliders();
        // Keep transitions disabled through the first painted frame, never delay the image.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          bodyEl.classList.remove('is-wallpaper-starting');
        }));
      }
      activeWpSlot = nextSlot;
      nextImg.classList.add('is-visible');
      prevImg.classList.remove('is-visible');
      if (prevImg.src) {
        // Allow the 640 ms crossfade to finish. A reused slot owns its new handlers.
        const retire = prevImg.retireTimer = setTimeout(() => {
          if (prevImg.retireTimer === retire && activeWpSlot === nextSlot && !prevImg.onload) {
            prevImg.retireTimer = null;
            prevImg.removeAttribute('src');
          }
        }, 700);
      }
      wallpaperLayer.hidden = false;
      bodyEl.classList.add('has-wallpaper');
      if (initial) measurePage('wallpaper-show-request');
      if (state.wallpaperType === 'anime' && nextImg.naturalWidth > 0) void transferUI?.wallpaperReady();
    }
    clearTimeout(nextImg.retireTimer);
    nextImg.retireTimer = null;
    nextImg.onload = reveal;
    nextImg.onerror = () => {
      if (!isCurrent()) return;
      nextImg.onload = nextImg.onerror = null;
      currentWpSrc = prevImg.classList.contains('is-visible') ? prevImg.src : '';
      if (!currentWpSrc) {
        wallpaperLayer.hidden = true;
        bodyEl.classList.remove('has-wallpaper');
      }
    };
    const local = src.startsWith('data:image/');
    if (!local || nextImg.src !== src || (nextImg.complete && !nextImg.naturalWidth)) {
      nextImg.src = src;
    }
    if (nextImg.complete && nextImg.naturalWidth > 0) {
      reveal();
    } else if (initial && local) {
      // load/error remain authoritative if decoding is interrupted.
      const start = globalThis.performance?.now();
      void nextImg.decode().then(() => {
        if (currentWpSrc === src && nextImg.src === src) measurePage('wallpaper-decode', start);
        reveal();
      }, () => {});
    }
  }

  function discardStaleStartupWallpaper() {
    if (!currentWpSrc || currentWpSrc === getActiveWallpaperSrc()) return;
    currentWpSrc = '';
    wallpaperLayer.hidden = true;
    bodyEl.classList.remove('has-wallpaper');
    for (const img of [wallpaperImgA, wallpaperImgB]) {
      img.onload = img.onerror = null;
      img.classList.remove('is-visible');
      img.removeAttribute('src');
    }
    activeWpSlot = 'A';
  }

  async function applyWallpaper(persist = true, { remote = false, force = false, recolor = persist, restoring = false, initial = false } = {}) {
    if (!initial) bodyEl.classList.remove('is-wallpaper-starting');
    const generation = ++wallpaperGeneration;
    // A restored or remote image can replace a refresh without starting a new fetch.
    if (animeProgress) animeProgress.hidden = true;
    if (refreshAnimeBtn) refreshAnimeBtn.disabled = false;
    const startingAccent = state.customAccent;
    const previousSrc = getActiveWallpaperSrc();
    let refreshed = false;
    if (persist) void persistSettings(['wallpaperType', 'wallpaperUrl']);
    wallpaperTypeTabs.forEach((t) => t.classList.toggle('is-active', t.dataset.wpType === state.wallpaperType));
    wpBingPanel.hidden = state.wallpaperType !== 'bing';
    wpAnimePanel.hidden = state.wallpaperType !== 'anime';
    wpCustomPanel.hidden = state.wallpaperType !== 'custom';
    wpSliders.hidden = state.wallpaperType === 'none';

    syncWallpaperSliders();
    if (!persist && !force && (state._customRef || state._animeRef)) {
      const pending = AuraWallpaperLoader.prepare(state, AuraStorage, measurePage);
      if (pending) {
        try { await pending; }
        catch (error) {
          if (generation === wallpaperGeneration) {
            discardStaleStartupWallpaper();
            clearMonetPalette();
            console.warn('Aura Tab wallpaper unavailable', error.code);
          }
          return;
        }
        if (generation !== wallpaperGeneration || !getActiveWallpaperSrc()) return;
      }
    }

    if (state.wallpaperType === 'bing') {
      if (remote) bingWallpaperTitle.textContent = state.bingWallpaperTitle || 'Bing Daily';
      else refreshed = await fetchBingDaily(force, generation);
    } else if (!remote && state.wallpaperType === 'anime') {
      refreshed = await fetchAnimeWallpaper(force, generation);
    }

    if (generation !== wallpaperGeneration) return;
    const src = getActiveWallpaperSrc();
    if (src) {
      clearTimeout(wpFadeTimer);
      wallpaperLayer.classList.remove('is-fading-out');
      // Manual changes need the transparent layer in place before the fade starts.
      if (!initial) {
        wallpaperLayer.hidden = false;
        bodyEl.classList.add('has-wallpaper');
      }
      loadWallpaperSlot(src, initial);
    } else {
      // A hidden startup image has no fade-out timer to release its callbacks.
      if (wallpaperLayer.hidden) discardStaleStartupWallpaper();
      currentWpSrc = '';
      bodyEl.classList.remove('has-wallpaper');
      if (!wallpaperLayer.hidden) {
        wallpaperLayer.classList.add('is-fading-out');
        clearTimeout(wpFadeTimer);
        wpFadeTimer = setTimeout(() => {
          wallpaperLayer.hidden = true;
          wallpaperLayer.classList.remove('is-fading-out');
          wallpaperImgA.classList.remove('is-visible');
          wallpaperImgB.classList.remove('is-visible');
          wallpaperImgA.removeAttribute('src');
          wallpaperImgB.removeAttribute('src');
        }, 500);
      }
    }

    if (state.monetEnabled && src) {
      // A new tab reuses its saved shade. Only the tab that changed the
      // wallpaper restores its choice or publishes the new dominant color.
      const changed = recolor || (refreshed && (force || src !== previousSrc));
      const keepAccent = remote || restoring || state.customAccent !== startingAccent;
      await runMonetExtraction(Boolean(changed), keepAccent, persist || Boolean(refreshed));
    } else {
      clearMonetPalette();
    }
  }

  let activeLaunch = null;

  // Sakuraba_Haruhi's 18-segment launch arc. The final anchor is the viewport
  // center; animate offsets instead of changing left/top on every frame.
  function launchKeyframes(dx, dy) {
    const straight = Math.abs(dx) < 12 || Math.abs(dy) < 12;
    const frames = [], steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = 1 - (1 - t) ** 3;
      const theta = p * Math.PI / 2;
      const fast = Math.sin(theta), slow = 1 - Math.cos(theta);
      // Above center, lead vertically; below it, lead horizontally.
      const x = dx * ((straight ? p : dy > 0 ? slow : fast) - 1);
      const y = dy * ((straight ? p : dy > 0 ? fast : slow) - 1);
      frames.push({
        offset: t,
        transform: `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${1 + 0.75 * p})`,
        borderRadius: `${26 + 4 * p}px`,
      });
    }
    return frames;
  }

  function triggerAndroid12Launch(link, iconEl, targetUrl) {
    if (activeLaunch) return;
    const blank = state.linkTarget === 'blank';
    function navigate() {
      if (blank) window.open(targetUrl, '_blank', 'noopener,noreferrer');
      else window.location.href = targetUrl;
    }
    if (!motionScale()) return navigate();

    const rect = iconEl.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const palette = ICON_COLORS[link.iconColor] || ICON_COLORS.primary;

    const overlay = document.createElement('div');
    overlay.className = 'android12-launch-overlay';
    overlay.style.setProperty('--launch-bg', palette.bg);
    overlay.style.setProperty('--launch-fg', palette.fg);

    const maxDim = Math.ceil(Math.hypot(window.innerWidth, window.innerHeight) * 1.15);
    overlay.style.setProperty('--launch-max-dim', `${maxDim}px`);

    const startSize = Math.max(rect.width, rect.height);
    const surface = document.createElement('div');
    surface.className = 'android12-launch-surface';
    surface.style.left = `${x}px`;
    surface.style.top = `${y}px`;
    surface.style.width = `${startSize}px`;
    surface.style.height = `${startSize}px`;
    surface.style.borderRadius = '50%';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'android12-launch-icon';
    iconWrap.style.left = `${x}px`;
    iconWrap.style.top = `${y}px`;
    iconWrap.style.width = `${rect.width}px`;
    iconWrap.style.height = `${rect.height}px`;
    const { node } = AuraLinkIcons.buildLinkIconContent(link, 'launcher-tile__img', 'launcher-tile__monogram');
    iconWrap.appendChild(node);

    overlay.append(surface, iconWrap);
    document.body.appendChild(overlay);

    // Resolve the initial surface before expanding. Read the shared ms tokens
    // once, so background, icon and reduced-motion fallback use one timeline.
    const css = getComputedStyle(overlay);
    const duration = parseFloat(css.getPropertyValue('--md-sys-motion-duration-launch')) || 440;
    const fade = parseFloat(css.getPropertyValue('--md-sys-motion-duration-launch-fade')) || 220;
    void surface.offsetWidth;
    let animation, timer, committed = false;
    function cleanup() {
      if (activeLaunch !== launch) return;
      activeLaunch = null;
      clearTimeout(timer);
      window.removeEventListener('pagehide', cleanup);
      window.removeEventListener('hashchange', fadeOut);
      window.navigation?.removeEventListener('navigatesuccess', fadeOut);
      window.navigation?.removeEventListener('navigateerror', fadeOut);
      if (animation) {
        animation.onfinish = animation.oncancel = null;
        animation.cancel();
      }
      overlay.remove();
    }
    function fadeOut() {
      if (activeLaunch !== launch) return;
      clearTimeout(timer);
      overlay.classList.add('is-fading');
      timer = setTimeout(cleanup, (fade + 10) * motionScale());
    }
    function finish() {
      if (activeLaunch !== launch || committed) return;
      committed = true;
      clearTimeout(timer);
      if (blank) {
        fadeOut();
      } else {
        // Setting href only starts a request. Keep the last frame until pagehide;
        // fade here only when the browser stays on this document.
        window.addEventListener('hashchange', fadeOut);
        window.navigation?.addEventListener('navigatesuccess', fadeOut);
        window.navigation?.addEventListener('navigateerror', fadeOut);
        // Downloads and 204 responses can leave without a completion event.
        // This is a navigation watchdog, not a motion duration.
        timer = setTimeout(fadeOut, 12000);
      }
      try { navigate(); }
      catch (error) { cleanup(); throw error; }
    }
    const launch = { skip() { finish(); cleanup(); } };
    activeLaunch = launch;
    window.addEventListener('pagehide', cleanup, { once: true });

    if (typeof iconWrap.animate === 'function') {
      try {
        const frames = launchKeyframes(window.innerWidth / 2 - x, window.innerHeight / 2 - y);
        animation = iconWrap.animate(frames, { duration, easing: 'linear' });
        iconWrap.style.transition = 'none';
        scaleMotion(animation);
        animation.onfinish = animation.oncancel = finish;
      } catch {
        // Keep the existing CSS center transition if WAAPI is unavailable.
        animation?.cancel();
        animation = null;
        iconWrap.style.transition = '';
      }
    }
    overlay.classList.add('is-expanding');
    // Background tabs may not deliver animation callbacks.
    timer = setTimeout(finish, animation ? duration + 80 : (duration + 10) * motionScale());
  }

  let updateDock;
  function renderDock() {
    updateDock ??= createAuraDock(dockItems, {
      normalizeUrl, buildIcon: AuraLinkIcons.buildLinkIconContent, launch: triggerAndroid12Launch, menu: openContextMenu,
    });
    updateDock(state.links, state.linkTarget);
    if (state.dockMode === 'taskbar') AuraInfoShelf.updateDockPush();
  }

  let launcherDirty = true;
  let launcherTiles = null;
  let launcherQuery = null;
  let launcherKeep = null;

  function createKeepTile() {
    const keepTile = document.createElement('button');
    keepTile.type = 'button';
    keepTile.className = 'launcher-tile launcher-tile--builtin';
    keepTile.style.setProperty('--i', '0');

    const iconWrap = document.createElement('div');
    iconWrap.className = 'launcher-tile__icon';
    iconWrap.setAttribute('style', `--item-bg: ${ICON_COLORS.amber.bg}; --item-fg: ${ICON_COLORS.amber.fg};`);
    const ic = document.createElement('md-icon');
    ic.textContent = 'lightbulb';
    iconWrap.appendChild(ic);

    const label = document.createElement('span');
    label.className = 'launcher-tile__name';
    label.textContent = AuraI18n.t('keepWindowTitle', 'Google Keep');

    keepTile.append(iconWrap, label);
    keepTile.addEventListener('click', () => {
      toggleLauncher(false, { restoreFocus: false });
      openKeepWindow();
    });
    return keepTile;
  }

  function createLauncherTile(link) {
    const tile = document.createElement('a');
    tile.className = 'launcher-tile';
    tile.href = normalizeUrl(link.url);

    if (link.pinned) {
      const pinBadge = document.createElement('span');
      pinBadge.className = 'launcher-tile__pin';
      const pinIcon = document.createElement('md-icon');
      pinIcon.textContent = 'keep';
      pinIcon.style.fontSize = '12px';
      pinBadge.appendChild(pinIcon);
      tile.appendChild(pinBadge);
    }

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'launcher-tile__more';
    moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.setAttribute('aria-controls', 'itemContextMenu');
    moreBtn.setAttribute('aria-expanded', 'false');
    const moreIcon = document.createElement('md-icon');
    moreIcon.textContent = 'more_vert';
    moreBtn.appendChild(moreIcon);
    moreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = moreBtn.getBoundingClientRect();
      openContextMenu(rect.left, rect.bottom + 4, link.id, moreBtn);
      if (!itemContextMenu.hidden && e.detail === 0) itemContextMenu.querySelector('[data-action]')?.focus({ preventScroll: true });
    });

    const iconWrap = document.createElement('div');
    iconWrap.className = 'launcher-tile__icon';
    const { style, node } = AuraLinkIcons.buildLinkIconContent(link, 'launcher-tile__img', 'launcher-tile__monogram');
    iconWrap.setAttribute('style', style);
    iconWrap.appendChild(node);

    const label = document.createElement('span');
    label.className = 'launcher-tile__name';
    label.textContent = link.name;

    tile.append(moreBtn, iconWrap, label);

    tile.addEventListener('click', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      triggerAndroid12Launch(link, iconWrap, tile.href);
    });

    tile.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openContextMenu(e.clientX, e.clientY, link.id, tile);
    });
    return { tile, moreBtn };
  }

  function renderLauncher(invalidate = false) {
    if (invalidate) launcherDirty = true;
    if (!launcherOpen) return;
    const query = launcherFilterInput.value.trim().toLowerCase();
    if (!launcherDirty && query === launcherQuery) return;
    const launcherNotes = state.showNotesInLauncher === false ? null : notes;
    const first = !launcherTiles;
    const started = first ? globalThis.performance?.now() : 0;
    if (launcherDirty) {
      const next = new Map();
      const moreLabel = AuraI18n.t('launcherMore', '更多操作');
      // Only compare on data changes, never on each keystroke. Do not stringify image URLs.
      for (const link of state.links) {
        const old = launcherTiles?.get(link.id);
        const prev = old?.link;
        const reuse = prev && prev.name === link.name && prev.url === link.url &&
          prev.pinned === link.pinned && prev.iconType === link.iconType &&
          prev.iconValue === link.iconValue && prev.iconColor === link.iconColor && prev.svgTint === link.svgTint &&
          auraEqual(prev.lawniconDef, link.lawniconDef);
        const entry = reuse ? old : { ...createLauncherTile(link), link, name: link.name.toLowerCase(), url: link.url.toLowerCase() };
        const { tile, moreBtn } = entry;
        if (entry.moreLabel !== moreLabel) {
          moreBtn.setAttribute('aria-label', moreLabel + ' · ' + link.name);
          entry.moreLabel = moreLabel;
        }
        if (state.linkTarget === 'blank' && tile.target !== '_blank') {
          tile.target = '_blank';
          tile.rel = 'noopener noreferrer';
        } else if (state.linkTarget !== 'blank' && tile.target) {
          tile.removeAttribute('target');
          tile.removeAttribute('rel');
        }
        next.set(link.id, entry);
      }
      // A saved preference alone must not reactivate a withdrawn experiment.
      launcherKeep = expGoogleKeepSwitch && state.expGoogleKeep ? createKeepTile() : null;
      launcherTiles = next;
      const nodes = Array.from(next.values(), entry => entry.tile);
      if (launcherKeep) nodes.unshift(launcherKeep);
      if (launcherNotes) nodes.unshift(launcherNotes.tile);
      else if (notes && document.activeElement === notes.tile) launcherFilterInput.focus({ preventScroll: true });
      if (first) {
        launcherGrid.replaceChildren(...nodes);
      } else {
        // Keep unchanged links attached so editing a neighbour preserves focus.
        const retained = new Set(nodes);
        for (const tile of Array.from(launcherGrid.children)) {
          if (!retained.has(tile)) launcherGrid.removeChild(tile);
        }
        nodes.forEach((tile, index) => {
          const current = launcherGrid.children[index];
          if (current !== tile) launcherGrid.insertBefore(tile, current || null);
        });
      }
      launcherDirty = false;
    }
    let visible = launcherNotes?.filter(query) ? 1 : 0;
    if (launcherKeep) {
      launcherKeep.hidden = !['google keep', '笔记', 'メモ'].some(label => label.includes(query));
      if (!launcherKeep.hidden) visible++;
    }
    for (const entry of launcherTiles.values()) {
      const hidden = query !== '' && !entry.name.includes(query) && !entry.url.includes(query);
      if (entry.tile.hidden !== hidden) entry.tile.hidden = hidden;
      if (!hidden) {
        if (entry.index !== visible) entry.tile.style.setProperty('--i', String(visible));
        entry.index = visible++;
      }
    }
    launcherQuery = query;
    launcherEmpty.hidden = visible > 0;
    if (first) measurePage('launcher-first-build', started);
  }

  function settingsVisible() {
    return !settingsWindow.hidden && !settingsWindow.classList.contains('is-closing');
  }

  function keepVisible() {
    return keepWindow && !keepWindow.hidden && !keepWindow.classList.contains('is-closing');
  }

  // Only open panels participate. Re-rank their root stacking contexts between
  // the launcher scrim (25) and Dock (40), without reparenting focused controls.
  const shelfRoot = $('infoShelfWrap');
  const panelOrder = [];
  const panelFocus = new WeakMap();

  function setPanelFront(panel, visible = true) {
    if (!panel) return;
    if (visible && panelOrder.at(-1) === panel) return;
    const index = panelOrder.indexOf(panel);
    if (index >= 0) panelOrder.splice(index, 1);
    if (visible) panelOrder.push(panel);
    else {
      panelFocus.delete(panel);
      panel.style.zIndex = '';
    }
    panelOrder.forEach((root, i) => { root.style.zIndex = String(30 + i); });
  }

  function focusFrontPanel(fallback) {
    const front = panelOrder.at(-1);
    // Focus the same live control: native inputs retain their selection on blur.
    // Hidden or inert descendants can reject focus; fall back to the panel default.
    const previous = panelFocus.get(front);
    if (previous?.isConnected && front.contains(previous) && !previous.disabled) {
      previous.focus({ preventScroll: true });
      if (document.activeElement === previous) return;
    }
    const target = front === notesWindow ? $('notesTextarea')
      : front === launcherSheet ? launcherFilterInput
      : front === shelfRoot ? $('datePillBtn') : front || fallback;
    target?.focus({ preventScroll: true });
  }

  function restorePanelFocus(event, fallback) {
    if (panelOrder.length) {
      // Never steal focus from an underlying window or the calendar.
      if (!launcherOpen && !settingsVisible()) suggestions.dismiss();
      focusFrontPanel(fallback);
      return;
    }
    if (!suggestions.resumeFromPanel(event, fallback === searchInput)) focusFrontPanel(fallback);
  }

  function toggleLauncher(force, { restoreFocus = true, keepCalendar = false, event } = {}) {
    // During settings preview the Dock button closes the launcher in one click.
    if (force === undefined && launcherOpen && !settingsVisible() && panelOrder.at(-1) !== launcherSheet) {
      setPanelFront(launcherSheet);
      focusFrontPanel();
      return;
    }
    launcherOpen = typeof force === 'boolean' ? force : !launcherOpen;
    bodyEl.classList.toggle('is-launcher-open', launcherOpen);
    launcherToggleBtn.setAttribute('aria-expanded', String(launcherOpen));
    launcherSheet.inert = !launcherOpen;
    launcherSheet.setAttribute('aria-hidden', String(!launcherOpen));

    AuraInfoShelf.closePopover({ keepCalendar });
    setPanelFront(launcherSheet, launcherOpen);
    if (launcherOpen) {
      suggestions.suspendForPanel();
      renderLauncher();
      launcherFilterInput.focus({ preventScroll: true });
    } else {
      closeContextMenu();
      if (restoreFocus) restorePanelFocus(event, searchInput);
    }
  }

  function activateSettings() {
    if (!settingsVisible() || !linkDialogScrim.hidden) return;
    // Keep the launcher and calendar visible for live settings previews.
    AuraInfoShelf.closePopover({ keepCalendar: true });
    setPanelFront(settingsWindow);
  }

  function activateKeep() {
    if (!keepVisible() || !linkDialogScrim.hidden) return;
    AuraInfoShelf.closePopover({ keepCalendar: true });
    setPanelFront(keepWindow);
  }

  function activateLauncher() {
    if (!launcherOpen || !linkDialogScrim.hidden) return;
    AuraInfoShelf.closePopover({ keepCalendar: true });
    setPanelFront(launcherSheet);
  }

  // Reusable Draggable & Resizable ChromeOS Window Controller with 3D Tilt & Parallax
  function attachChromeOSWindowControls({
    win,
    titleBar,
    body,
    resizeHandles,
    closeBtnSelector,
    backBtnSelector,
    scrollbar,
    scrollThumb,
    isVisible,
    iframeEl,
    minW = 390,
    minH = 360,
    onFinish,
  }) {
    if (!win || !titleBar || !body) return { cancelGesture: () => {}, updateScrollbar: () => {} };
    let owner = null;
    let touchOwner = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let origLeft = 0;
    let origTop = 0;
    let origW = 0;
    let origH = 0;
    let lastX = 0;
    let lastY = 0;
    let settleTimer = null;

    // CSS fits the requested settings frame to the current workspace, even
    // after browser zoom or a Dock change. Other windows own their geometry.
    function setFrameValue(key, value) {
      if (win === settingsWindow) win.style.setProperty('--settings-' + key, value + 'px');
      else win.style[key] = value + 'px';
    }

    function applyDragEffects(vx, vy) {
      const mult = (state.dragEffectIntensity ?? 1.0) * motionScale();

      if (state.drag3dTilt && mult) {
        const maxRotY = 14 * mult;
        const maxRotX = 12 * mult;
        const rotY = Math.max(-maxRotY, Math.min(maxRotY, vx * 0.45 * mult));
        const rotX = Math.max(-maxRotX, Math.min(maxRotX, -vy * 0.4 * mult));
        win.style.transform = `perspective(1100px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(${1 + 0.012 * motionScale()})`;
      } else {
        win.style.transform = '';
      }

      if (state.dragParallax && mult) {
        const maxPx = 14 * mult;
        const maxPy = 12 * mult;
        const px = Math.max(-maxPx, Math.min(maxPx, -vx * 0.35 * mult));
        const py = Math.max(-maxPy, Math.min(maxPy, -vy * 0.3 * mult));
        body.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
        body.querySelectorAll('.settings-card').forEach((card, i) => {
          const depth = 1 + i * 0.18;
          card.style.transform = `translate3d(${(px * 0.35 * depth).toFixed(1)}px, ${(py * 0.35 * depth).toFixed(1)}px, 0)`;
        });
      } else {
        body.style.transform = '';
        body.querySelectorAll('.settings-card').forEach((c) => { c.style.transform = ''; });
      }
    }

    function resetDragEffects() {
      win.classList.remove('is-dragging');
      win.style.transform = '';
      body.style.transform = '';
      body.querySelectorAll('.settings-card').forEach((c) => { c.style.transform = ''; });
    }

    function startGesture(control, e) {
      if (owner || e.isPrimary === false || e.button !== 0 || !isVisible()) return false;
      // A contact may already be cancelled when the target receives the event.
      try { control.setPointerCapture(e.pointerId); } catch { return false; }
      owner = control;
      touchOwner = e.pointerType === 'touch';
      pointerId = e.pointerId;
      if (iframeEl) iframeEl.style.pointerEvents = 'none';
      return true;
    }

    function finishGesture() {
      if (!owner) return;
      const control = owner, id = pointerId;
      owner = null;
      pointerId = null;
      clearTimeout(settleTimer);
      if (iframeEl) iframeEl.style.pointerEvents = '';
      if (control === titleBar) resetDragEffects();
      if (control.hasPointerCapture(id)) control.releasePointerCapture(id);
      onFinish?.();
    }

    window.addEventListener('blur', finishGesture);
    document.addEventListener('pointerdown', e => {
      if (touchOwner && owner && e.pointerType === 'touch' && e.isPrimary === false) finishGesture();
    }, true);
    for (const control of [titleBar, ...resizeHandles]) {
      const end = (e) => {
        if (owner === control && e.pointerId === pointerId) finishGesture();
      };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        control.addEventListener(type, end);
      }
    }

    titleBar.addEventListener('pointerdown', (e) => {
      if ((closeBtnSelector && e.target.closest(closeBtnSelector)) ||
          (backBtnSelector && e.target.closest(backBtnSelector)) ||
          !startGesture(titleBar, e)) return;
      const rect = win.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      win.classList.add('is-dragging');
    });

    titleBar.addEventListener('pointermove', (e) => {
      if (owner !== titleBar || e.pointerId !== pointerId) return;
      const maxL = window.innerWidth - win.offsetWidth - 8;
      const maxT = window.innerHeight - win.offsetHeight - 8;
      setFrameValue('left', Math.max(8, Math.min(maxL, origLeft + (e.clientX - startX))));
      setFrameValue('top', Math.max(8, Math.min(maxT, origTop + (e.clientY - startY))));

      const vx = e.clientX - lastX;
      const vy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      applyDragEffects(vx, vy);
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        if (owner === titleBar) applyDragEffects(0, 0);
      }, 90);
    });

    let resizeDir = '';
    let resizeBottom;

    function updateScrollbar() {
      if (!scrollbar || !scrollThumb) return;
      const { scrollTop, scrollHeight, clientHeight } = body;
      if (scrollHeight <= clientHeight + 2) {
        scrollbar.hidden = true;
        return;
      }
      scrollbar.hidden = false;
      const trackH = scrollbar.clientHeight || (clientHeight - 24);
      const thumbH = Math.max(28, (clientHeight / scrollHeight) * trackH);
      const maxScroll = scrollHeight - clientHeight;
      const maxTop = trackH - thumbH;
      const thumbTop = maxScroll > 0 ? (scrollTop / maxScroll) * maxTop : 0;
      scrollThumb.style.height = `${thumbH.toFixed(1)}px`;
      scrollThumb.style.transform = `translateY(${thumbTop.toFixed(1)}px)`;
    }

    if (scrollbar && scrollThumb) {
      let scrollHideTimer = null;
      body.addEventListener('scroll', () => {
        updateScrollbar();
        win.classList.add('is-scrolling');
        clearTimeout(scrollHideTimer);
        scrollHideTimer = setTimeout(() => win.classList.remove('is-scrolling'), 700);
      }, { passive: true });

      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => updateScrollbar()).observe(body);
      }
    }

    resizeHandles.forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!startGesture(handle, e)) return;
        resizeDir = handle.dataset.resize || 'se';
        const rect = win.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        origW = rect.width;
        origH = rect.height;
        // Read the CSS limit once, not on each pointermove. Resizing the
        // south edge must not push the title bar upwards into free space.
        resizeBottom = win === settingsWindow && resizeDir.includes('s')
          ? parseFloat(window.getComputedStyle(win).maxHeight) + 8
          : window.innerHeight - 8;
      });

      handle.addEventListener('pointermove', (e) => {
        if (owner !== handle || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;

        let nextL = origLeft;
        let nextT = origTop;
        let nextW = origW;
        let nextH = origH;

        if (resizeDir.includes('e')) {
          const maxW = window.innerWidth - origLeft - 8;
          nextW = Math.max(minW, Math.min(maxW, origW + dx));
        }
        if (resizeDir.includes('s')) {
          const maxH = resizeBottom - origTop;
          nextH = Math.max(minH, Math.min(maxH, origH + dy));
        }
        if (resizeDir.includes('w')) {
          const maxLeft = origLeft + origW - minW;
          nextL = Math.max(8, Math.min(maxLeft, origLeft + dx));
          nextW = origW + (origLeft - nextL);
        }
        if (resizeDir.includes('n')) {
          const maxTop = origTop + origH - minH;
          nextT = Math.max(8, Math.min(maxTop, origTop + dy));
          nextH = origH + (origTop - nextT);
        }

        setFrameValue('left', nextL);
        setFrameValue('top', nextT);
        setFrameValue('width', nextW);
        setFrameValue('height', nextH);
        updateScrollbar();
      });
    });

    return { cancelGesture: finishGesture, updateScrollbar };
  }

  let cancelSettingsGesture;
  let cancelKeepGesture;
  let activeSettingsPage = 'appearance';

  function isSettingsTwoPane() {
    return settingsWindow && settingsWindow.clientWidth >= 660;
  }

  function updateSettingsLayoutMode() {
    if (!settingsWindow || settingsWindow.hidden) return;
    const twoPane = isSettingsTwoPane();
    const focused = document.activeElement;
    if (settingsWindow.classList.contains('is-two-pane') !== twoPane) {
      settingsWindow.classList.toggle('is-two-pane', twoPane);
      syncSettingsCategory(twoPane);
    }
    if (twoPane) {
      delete settingsWindow.dataset.settingsTransition;
      if (settingsBackBtn) settingsBackBtn.hidden = true;
      if (focused && focused === settingsBackBtn) focusSettingsCategory();
      const wasNav = settingsWindow.dataset.settingsView === 'nav';
      settingsWindow.dataset.settingsView = 'detail';
      if (wasNav) showMonetPalette();
    } else {
      const view = settingsWindow.dataset.settingsView || 'nav';
      settingsWindow.dataset.settingsView = view;
      if (settingsBackBtn) settingsBackBtn.hidden = view !== 'detail';
      if (view === 'detail' && focused?.dataset?.settingsNav) settingsBackBtn?.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => window._updateSettingsScrollbar?.());
  }

  function focusSettingsCategory() {
    Array.from(settingsNavItems).find(btn => btn.dataset.settingsNav === activeSettingsPage)?.focus();
  }

  // In a single pane the saved category is a focus target, not a visible page.
  function syncSettingsCategory(twoPane) {
    settingsNavItems.forEach((btn) => {
      const active = twoPane && btn.dataset.settingsNav === activeSettingsPage;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
  }

  function selectSettingsPage(page, openDetail = true) {
    if (page !== 'experimental' && activeSettingsPage === 'experimental') fontEditor?.discard();
    activeSettingsPage = page;
    const twoPane = isSettingsTwoPane();
    syncSettingsCategory(twoPane);
    settingsPages.forEach((sec) => {
      sec.hidden = sec.dataset.settingsPage !== page;
    });
    if (openDetail && !twoPane) {
      if (settingsWindow.dataset.settingsView === 'nav' && motionScale()) {
        settingsWindow.dataset.settingsTransition = 'settingsEnterDetail';
      }
      settingsWindow.dataset.settingsView = 'detail';
      if (settingsBackBtn) settingsBackBtn.hidden = false;
      settingsBackBtn?.focus({ preventScroll: true });
    }
    showMonetPalette();
    if (settingsWindowBody) settingsWindowBody.scrollTop = 0;
    requestAnimationFrame(() => window._updateSettingsScrollbar?.());
  }

  function initWindowDragAndResize() {
    const settingsCtrl = attachChromeOSWindowControls({
      win: settingsWindow,
      titleBar: settingsTitleBar,
      body: settingsWindowBody,
      resizeHandles: settingsResizeHandles,
      closeBtnSelector: '#settingsCloseBtn',
      backBtnSelector: '#settingsBackBtn',
      scrollbar: settingsScrollbar,
      scrollThumb: settingsScrollThumb,
      isVisible: settingsVisible,
      minW: 390,
      minH: 360,
    });
    cancelSettingsGesture = settingsCtrl.cancelGesture;
    window._updateSettingsScrollbar = settingsCtrl.updateScrollbar;

    if (typeof ResizeObserver !== 'undefined' && settingsWindow) {
      new ResizeObserver(() => updateSettingsLayoutMode()).observe(settingsWindow);
    }

    if (keepWindow) {
      const keepCtrl = attachChromeOSWindowControls({
        win: keepWindow,
        titleBar: keepTitleBar,
        body: keepWindowBody,
        resizeHandles: keepResizeHandles,
        closeBtnSelector: '#keepCloseBtn',
        isVisible: keepVisible,
        iframeEl: googleKeepIframe,
        minW: 360,
        minH: 320,
      });
      cancelKeepGesture = keepCtrl.cancelGesture;
    }
  }

  async function refreshLanguage() {
    if (await AuraI18n.load(state.language) === null) return;
    applyEngine(state.engine, false);
    syncSettingsUI(false, new Set(['language']));
    notes?.localize();
    if (notes || (expGoogleKeepSwitch && state.expGoogleKeep)) renderLauncher(true);
    AuraInfoShelf.refresh(state, ['language']);
  }

  function syncLyricsSettings() {
    const enabled = Boolean(state.mediaShowLyrics);
    mediaShowLyricsSwitch.checked = enabled;
    mediaShelfLyricsSwitch.checked = Boolean(state.mediaShelfShowLyrics);
    if (!enabled && document.activeElement === mediaShelfLyricsSwitch) {
      mediaShowLyricsSwitch.focus({ preventScroll: true });
    }
    if (mediaShelfLyricsRow.hidden === enabled) {
      mediaShelfLyricsRow.hidden = !enabled;
      if (window._updateSettingsScrollbar) requestAnimationFrame(() => window._updateSettingsScrollbar?.());
    }
  }

  function syncSettingsUI(syncUrl = false, changed = null) {
    // openSettingsWindow does a full sync before revealing a hidden window.
    if (changed && settingsWindow.hidden) return;
    const has = key => !changed || changed.has(key);
    const range = (key, input, fallback) => {
      if (!input || !has(key)) return;
      input.value = String(state[key] ?? fallback);
      if (changed) updateSliderTrack(input);
    };
    if (has('dockMode')) dockModePills.forEach((p) => setSelected(p, p.dataset.dockMode === (state.dockMode || 'pill')));
    if (has('launcherMode')) launcherModePills.forEach((p) => setSelected(p, p.dataset.launcherMode === (state.launcherMode || 'window')));
    for (const key of preferenceSwitches) {
      if (has(key)) $(key + 'Switch').checked = Boolean(state[key]);
    }
    if (has('a11yReduceMotion') || has('a11yReduceMotionLevel')) {
      motionRange.disabled = !state.a11yReduceMotion;
      const percent = (state.a11yReduceMotionLevel ?? 50) + '%';
      $('motionValue').textContent = percent;
      motionRange.setAttribute('aria-valuetext', percent);
    }
    range('a11yReduceMotionLevel', motionRange, 50);
    range('logoSize', logoSizeRange, 46);
    range('shortcutIconSize', shortcutIconSizeRange, 26);
    range('pageScale', pageScaleRange, 100);
    range('glassBlur', glassBlurRange, 28);
    range('glassOpacity', glassOpacityRange, 78);
    if (has('drag3dTilt')) drag3dTiltSwitch.checked = Boolean(state.drag3dTilt);
    if (has('dragParallax')) dragParallaxSwitch.checked = Boolean(state.dragParallax);
    range('dragEffectIntensity', dragIntensityRange, 1.0);
    if (has('musicSpectrum')) musicSpectrumSwitch.checked = Boolean(state.musicSpectrum);
    if (has('searchSuggestionsEnabled')) searchSuggestionsSwitch.checked = state.searchSuggestionsEnabled !== false;
    if (has('wallpaperWebp')) wallpaperWebpSwitch.checked = state.wallpaperWebp !== false;
    range('spectrumOpacity', spectrumOpacityRange, 42);
    range('spectrumRadius', spectrumRadiusRange, 8);
    if (has('musicSpectrum') || has('language')) syncSpectrumSettingsUI();
    if (has('linkTarget')) linkTargetPills.forEach((p) => setSelected(p, p.dataset.linkTarget === (state.linkTarget || 'self')));
    if (has('dockPosition')) dockPositionPills.forEach((p) => setSelected(p, p.dataset.dockPosition === (state.dockPosition || 'center')));
    if (has('timeFormat')) timeFormatPills.forEach((p) => setSelected(p, p.dataset.timeFormat === state.timeFormat));
    if (has('showSeconds')) showSecondsSwitch.checked = Boolean(state.showSeconds);
    if (has('language')) calendarJapaneseEraRow.hidden = !['ja', 'ja-kanji'].includes(state.language);
    if (has('calendarJapaneseEra')) calendarJapaneseEraSwitch.checked = Boolean(state.calendarJapaneseEra);
    if (has('dateFormat') || has('language')) {
      const dfVal = state.dateFormat || 'compact';
      const dfKeyMap = { full: 'dateFormatFull', compact: 'dateFormatCompact', numeric: 'dateFormatNumeric' };
      const dfKey = dfKeyMap[dfVal] || 'dateFormatCompact';
      dateFormatLabel.setAttribute('data-i18n', dfKey);
      dateFormatLabel.textContent = AuraI18n.t(dfKey, '精简 (12月12日 周六)');
      dateFormatOptions.forEach((opt) => opt.classList.toggle('is-selected', opt.dataset.value === dfVal));
    }
    if (has('mediaShowLyrics') || has('mediaShelfShowLyrics')) syncLyricsSettings();
    if (has('mediaShelfShowPrev') && mediaShelfPrevSwitch) mediaShelfPrevSwitch.checked = Boolean(state.mediaShelfShowPrev);
    if (has('mediaShelfShowPlay') && mediaShelfPlaySwitch) mediaShelfPlaySwitch.checked = Boolean(state.mediaShelfShowPlay);
    if (has('mediaShelfShowNext') && mediaShelfNextSwitch) mediaShelfNextSwitch.checked = Boolean(state.mediaShelfShowNext);
    range('mediaShelfWidth', mediaShelfWidthRange, 230);
    if (has('shelfPushDock')) shelfPushDockSwitch.checked = Boolean(state.shelfPushDock);
    if (has('cursorTheme')) cursorThemePills.forEach((p) => setSelected(p, p.dataset.cursorTheme === (state.cursorTheme || 'auto')));
    range('cursorSize', cursorSizeRange, 32);
    if (has('cursorPhysics')) cursorPhysicsSwitch.checked = state.cursorPhysics !== false;
    if (has('calShowCnFestivals')) calCnFestivalsSwitch.checked = Boolean(state.calShowCnFestivals);
    if (has('calShowCnHolidays')) calCnHolidaysSwitch.checked = Boolean(state.calShowCnHolidays);
    if (has('calShowSolarTerms')) calSolarTermsSwitch.checked = Boolean(state.calShowSolarTerms);
    if (has('calShowJpHolidays')) calJpHolidaysSwitch.checked = Boolean(state.calShowJpHolidays);
    if (has('calendarUseGoogleIframe') && calGoogleIframeSwitch) calGoogleIframeSwitch.checked = Boolean(state.calendarUseGoogleIframe);
    if (has('expGoogleKeep') && expGoogleKeepSwitch) expGoogleKeepSwitch.checked = Boolean(state.expGoogleKeep);
    if (has('expDebugOnboarding') && expDebugOnboardingSwitch) expDebugOnboardingSwitch.checked = Boolean(state.expDebugOnboarding);
    if (has('language')) langRadios.forEach((row) => {
      const active = row.dataset.lang === state.language;
      row.classList.toggle('is-active', active);
      row.setAttribute('aria-checked', String(active));
    });
    if (syncUrl) {
      // Local uploads share the URL slot. Never lay out their Base64 as editable text.
      const url = state.wallpaperUrl || '';
      wallpaperUrlInput.value = /^data:/i.test(url) ? '' : url;
    }
    if (!changed) syncAllSliders();
  }

  // Closing removes interaction immediately. Only the current exit may hide
  // the window: reopening invalidates both completion and cancellation callbacks.
  const windowExits = new WeakMap();

  function resetWindowExit(win) {
    windowExits.delete(win);
    win.classList.remove('is-closing');
    win.inert = false;
  }

  function exitWindow(win, onHidden) {
    win.inert = true;
    win.classList.add('is-closing');
    function complete() {
      if (windowExits.get(win) !== complete) return;
      windowExits.delete(win);
      win.hidden = true;
      win.classList.remove('is-closing');
      onHidden?.();
    }
    windowExits.set(win, complete);
    const exit = motionScale() && win.getAnimations?.().find(a => a.animationName === 'windowClose');
    // CSS owns timing. Turning motion off cancels an existing animation;
    // without an exit (including 100% reduction), finish synchronously.
    if (exit?.finished) exit.finished.then(complete, complete);
    else complete();
  }

  function syncSpectrumSettingsUI() {
    const enabled = Boolean(state.musicSpectrum);
    const active = typeof AuraSpectrum !== 'undefined' && AuraSpectrum.isActive();
    spectrumActionRow.hidden = !enabled;
    spectrumSliders.hidden = !enabled;
    spectrumConnectBtn.classList.toggle('is-active', active);
    spectrumConnectLabel.textContent = active
      ? AuraI18n.t('spectrumConnected', '频谱运行中')
      : AuraI18n.t('spectrumConnect', '采集音频');
    spectrumStatusText.textContent = active
      ? AuraI18n.t('spectrumConnected', '频谱运行中')
      : AuraI18n.t('settingsMusicSpectrumDesc', '采集正在播放的浏览器媒体音频并渲染动态频谱');
  }

  function openKeepWindow() {
    if (!expGoogleKeepSwitch || !keepWindow) return;
    resetWindowExit(keepWindow);
    if (googleKeepIframe && !googleKeepIframe.getAttribute('src')) {
      googleKeepIframe.src = 'https://keep.google.com/';
    }
    keepWindow.hidden = false;
    activateKeep();
    keepWindow.focus({ preventScroll: true });
  }

  function closeKeepWindow() {
    if (!keepWindow || keepWindow.hidden || keepWindow.classList.contains('is-closing')) return;
    cancelKeepGesture?.();
    exitWindow(keepWindow, () => googleKeepIframe?.removeAttribute('src'));
    setPanelFront(keepWindow, false);
    focusFrontPanel(launcherToggleBtn);
  }

  function openSettingsWindow() {
    suggestions.suspendForPanel();
    if (!settingsVisible()) toggleLauncher(false, { restoreFocus: false });
    resetWindowExit(settingsWindow);
    const wasHidden = settingsWindow.hidden;
    if (wasHidden) syncSettingsUI(true);
    settingsWindow.hidden = false;
    if (wasHidden) {
      settingsWindow.dataset.settingsView = isSettingsTwoPane() ? 'detail' : 'nav';
      selectSettingsPage(activeSettingsPage, false);
    }
    updateSettingsLayoutMode();
    activateSettings();
    focusFrontPanel(settingsWindow);
  }

  function closeSettingsWindow(event) {
    if (settingsWindow.hidden || settingsWindow.classList.contains('is-closing')) return;
    fontEditor?.discard();
    transferUI.cancelOpening();
    cancelSettingsGesture?.();
    delete settingsWindow.dataset.settingsTransition;
    exitWindow(settingsWindow);
    setPanelFront(settingsWindow, false);
    restorePanelFocus(event, launcherToggleBtn);
  }

  function openContextMenu(x, y, linkId, trigger) {
    const link = state.links.find((l) => l.id === linkId);
    if (!link) return closeContextMenu();
    if (contextTrigger) closeContextMenu();
    contextTarget = structuredClone(link);
    contextTrigger = trigger;
    if (trigger?.classList.contains('launcher-tile__more')) trigger.setAttribute('aria-expanded', 'true');

    ctxPinIcon.textContent = link.pinned ? 'keep_off' : 'keep';
    ctxPinLabel.textContent = link.pinned
      ? AuraI18n.t('unpinFromDock', '从 Dock 栏取消固定')
      : AuraI18n.t('pinToDock', '固定到 Dock 栏');

    itemContextMenu.hidden = false;
    itemContextMenu.style.left = `${Math.min(x, window.innerWidth - 208)}px`;
    itemContextMenu.style.top = `${Math.min(y, window.innerHeight - 148)}px`;
  }

  function closeContextMenu(restore = false) {
    const trigger = contextTrigger;
    itemContextMenu.hidden = true;
    if (trigger?.classList.contains('launcher-tile__more')) trigger.setAttribute('aria-expanded', 'false');
    contextTarget = null;
    contextTrigger = null;
    if (restore && trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function openLinkDialog(link, trigger) {
    transferUI.cancelOpening();
    cancelSettingsGesture?.();
    linkEditor.open(link, trigger);
  }

  function clearLinkFailure() {
    if (failedLinkOperation?.type === 'edit' || failedLinkOperation?.type === 'add') {
      failedLinkOperation = null;
    }
    $('linkSaveNotice')?.remove();
  }

  function bindSearch() {
    suggestions = createAuraSearchSuggestions({
      searchForm, searchInput, searchClearBtn, searchSuggestions,
      getConfig: () => ({
        engine: state.engine, language: state.language, launcherOpen,
        enabled: state.searchSuggestionsEnabled !== false,
      }),
      navigate(q) {
        const engine = ENGINES[state.engine] || ENGINES.google;
        window.location.href = engine.url(q);
      },
    });

    function chooseEngine(engine) {
      applyEngine(engine);
      searchInput.focus();
      if (searchInput.value.trim()) suggestions.refresh();
    }
    engineBtns.forEach(btn => btn.addEventListener('click', () => chooseEngine(btn.dataset.engine)));
    logoStage.addEventListener('click', () => chooseEngine(state.engine === 'google' ? 'bing' : 'google'));
  }

  function bindSettingsTransfer() {
    transferUI = AuraTransferUI.bind({
      async snapshot({ importing = false, custom = true, previous } = {}) {
        if (!await settingsController.flush()) throw new Error('Storage pending');
        const stored = await AuraStorage.load();
        if (importing) return stored;
        if (custom && stored._customRef) {
          // Do not read an unreviewed replacement on the final revision check.
          if (!previous) stored.wallpaperUrl = await AuraStorage.readWallpaper(stored, 'custom');
          else if (previous._customRef === stored._customRef) stored.wallpaperUrl = previous.wallpaperUrl;
        }
        // The layer can still show a private image during a mode change.
        // Never copy it into the anime slot, even if the cache is empty.
        if (stored.wallpaperType === 'anime') {
          const active = activeWpSlot === 'A' ? wallpaperImgA : wallpaperImgB;
          if (stored._animeRef && stored._animeRef === state._animeRef) {
            stored.animeWallpaperUrl = state.animeWallpaperUrl;
          }
          const cached = stored.animeWallpaperUrl;
          // currentWpSrc can point at the next image before it becomes visible.
          if (state.wallpaperType !== 'anime' || state.animeWallpaperUrl !== cached ||
              currentWpSrc !== cached || active.src !== cached || active.naturalWidth === 0) {
            stored.animeWallpaperUrl = '';
          }
        }
        return stored;
      },
      loadIcons: AuraLinkIcons.loadLawnicons,
      async commit(patch, expectedRevision) {
        if (!await settingsController.flush()) throw new Error('Storage pending');
        // Fence off older downloads and file reads before the worker starts.
        // Otherwise a late refresh can enqueue a write behind the import.
        ++wallpaperGeneration;
        const saved = await AuraStorage.importSettings(patch, expectedRevision);
        settingsController.receive(saved);
        void applyWallpaper(false, { remote: state.wallpaperType !== 'bing', restoring: true })
          .catch(reportSettingsError);
      },
    });
  }

  // Sakuraba_Haruhi's swipe controls. Follow one primary pointer, lock its
  // first deliberate axis and commit only on release. Never consume native pan.
  function bindSurfaceSwipes({ blocked, onLauncherSwipe }) {
    const grid = $('calGrid'), header = $('launcherHeader'), dock = $('chromeosDock');
    let drag = null, suppressed = null;

    function classify(e) {
      if (grid.contains(e.target)) return 'calendar';
      if (e.pointerType !== 'touch' || state.gestureTrackpadLauncher === false) return;
      if (dock.contains(e.target) || e.target === $('taskbarTouchZone')) return 'dock';
      if (launcherOpen && header.contains(e.target) && !e.target.closest('button,input,textarea,[contenteditable]')) return 'header';
    }

    function track(e) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      const along = drag.calendar ? dx : dy;
      const across = drag.calendar ? dy : dx;
      if (!drag.axis && Math.max(Math.abs(dx), Math.abs(dy)) >= 10) {
        drag.axis = Math.abs(along) > Math.abs(across) * 1.4 ? 'along' : 'reject';
      }
      return { along, across };
    }

    function cancel() { drag = null; }
    window.addEventListener('blur', cancel);
    document.addEventListener('pointerdown', e => {
      suppressed = null;
      if (drag?.id === e.pointerId) cancel(); // Mouse released outside the page.
      if (drag) {
        if (e.pointerType === 'touch') drag.axis = 'reject';
        return;
      }
      if (e.isPrimary === false || e.button !== 0 || blocked(e)) return;
      const source = classify(e);
      if (!source) return;
      drag = { id: e.pointerId, source, calendar: source === 'calendar',
        x: e.clientX, y: e.clientY, open: launcherOpen, mode: state.dockMode };
    }, true);
    document.addEventListener('pointermove', e => {
      if (drag && drag.id === e.pointerId) track(e);
    }, { capture: true, passive: true });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      document.addEventListener(type, e => {
        if (drag?.id === e.pointerId) cancel();
      }, true);
    }
    document.addEventListener('pointerup', e => {
      if (!drag || drag.id !== e.pointerId) return;
      const { along, across } = track(e);
      const swipe = drag;
      drag = null;
      if (!swipe.axis) return; // A tap must still activate the original control.
      suppressed = { id: e.pointerId, time: e.timeStamp };
      if (swipe.axis !== 'along' || Math.abs(along) <= Math.abs(across) * 1.4 || blocked(e)) return;
      if (swipe.calendar) {
        if (Math.abs(along) >= 48) AuraInfoShelf.stepMonth(along < 0 ? 1 : -1);
        return;
      }
      if (state.gestureTrackpadLauncher === false || swipe.open !== launcherOpen ||
          swipe.mode !== state.dockMode) return;
      // At the taskbar button's centre there are only 28px left below the finger.
      const down = swipe.source === 'header' ? 48 : Math.max(14, Math.min(40, (window.innerHeight - swipe.y) * .62));
      if (along >= down && launcherOpen) onLauncherSwipe(false, e.timeStamp);
      else if (along <= -40 && !launcherOpen && swipe.source === 'dock') onLauncherSwipe(true, e.timeStamp);
    }, true);
    document.addEventListener('click', e => {
      // Match only the compatibility click from that drag; never eat a new
      // pointerdown, a keyboard activation or a scripted click on another item.
      if (!suppressed || !e.detail || e.timeStamp - suppressed.time > 500 ||
          (e.pointerId != null && e.pointerId !== suppressed.id)) return;
      suppressed = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);
  }

  // Adapted from Sakuraba_Haruhi's Dock gesture and quick search. Keep the
  // same positive deltaY -> open mapping; OS scroll direction may invert it.
  function bindGesturesAndShortcuts() {
    const dock = $('chromeosDock');
    const stage = $('mainStage');
    let composing = false;
    document.addEventListener('compositionstart', () => { composing = true; }, true);
    document.addEventListener('compositionend', () => { composing = false; }, true);
    document.addEventListener('focusout', () => { composing = false; }, true);

    function blocked(event) {
      return event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
        composing || activeLaunch || stage.inert || !linkDialogScrim.hidden ||
        !onboardingOverlay.hidden || !itemContextMenu.hidden || !dateFormatMenu.hidden;
    }

    // The launcher grid and the separate overflow menu own different arrow keys.
    launcherSheet.addEventListener('keydown', event => {
      const key = event.key;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key) ||
          !launcherOpen || launcherSheet.inert || blocked(event) || event.shiftKey ||
          event.isComposing || event.keyCode === 229) return;

      const fromFilter = event.target === launcherFilterInput;
      if (fromFilter && key !== 'ArrowDown') return;
      const tile = fromFilter ? null : event.target.closest('.launcher-tile');
      if (!fromFilter && !tile) return;
      const tiles = Array.from(launcherGrid.children).filter(item => !item.hidden);
      if (!tiles.length) return;
      const index = tiles.indexOf(tile);
      if (!fromFilter && index < 0) return;

      event.preventDefault(); // Don't scroll the grid independently at an edge.
      let next = tiles[0];
      if (!fromFilter) {
        // offsetTop ignores the staggered tile transforms. Measure just the
        // first row, so zoom, filtering and live layout changes need no cache.
        const top = tiles[0].offsetTop;
        const secondRow = tiles.findIndex(item => item.offsetTop !== top);
        const columns = secondRow < 0 ? tiles.length : secondRow;
        const column = index % columns;
        if (key === 'ArrowLeft') next = column > 0 && tiles[index - 1];
        if (key === 'ArrowRight') next = column < columns - 1 && tiles[index + 1];
        if (key === 'ArrowUp') next = tiles[index - columns] || launcherFilterInput;
        if (key === 'ArrowDown') {
          if (index - column + columns >= tiles.length) return;
          next = tiles[Math.min(index + columns, tiles.length - 1)];
        }
      }
      if (!next) return;
      next.focus({ preventScroll: true });
      if (next !== launcherFilterInput) next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    });

    function inDock(event) {
      if (dock.contains(event.target)) {
        // Even at the scroll boundary, a crowded row owns the entire gesture.
        return !(state.dockMode === 'taskbar' && dockItems.classList.contains('is-overflowing') &&
          dockItems.contains(event.target));
      }
      // The taskbar background intentionally passes clicks through. Only count
      // bare background hits, never windows, the media shelf or the calendar.
      if (state.dockMode !== 'taskbar' ||
          ![bodyEl, rootEl, stage, launcherScrim, $('taskbarTouchZone')].includes(event.target)) return false;
      const bounds = dock.getBoundingClientRect();
      return event.clientY >= bounds.top && event.clientY < bounds.bottom &&
        event.clientX >= bounds.left && event.clientX < bounds.right;
    }

    let distance = 0, last = -Infinity, cooldown = -Infinity;
    function onLauncherSwipe(open, now) {
      distance = 0;
      cooldown = now + 420;
      toggleLauncher(open, { keepCalendar: true });
    }
    bindSurfaceSwipes({ blocked, onLauncherSwipe });
    $('taskbarTouchZone').addEventListener('click', event => {
      if (launcherOpen) toggleLauncher(false, { keepCalendar: true, event });
    });
    document.addEventListener('wheel', event => {
      const { deltaY: dy, timeStamp: now } = event;
      if (state.gestureTrackpadLauncher === false || blocked(event) || event.shiftKey ||
          event.deltaMode !== 0 || Math.abs(dy) <= Math.abs(event.deltaX) || !inDock(event)) {
        distance = 0;
        return;
      }
      // Wheel events don't identify a trackpad. Require a short run of
      // same-direction pixel events instead of reacting to one mouse notch.
      const gap = now - last;
      last = now;
      if (now < cooldown) return;
      if (gap > 240 || distance * dy <= 0) {
        distance = dy;
        return;
      }
      distance += dy;
      if (Math.abs(distance) < 36 || (dy > 0) === launcherOpen) return;
      onLauncherSwipe(dy > 0, now);
    }, { passive: true });

    document.addEventListener('keydown', event => {
      if (event.key !== '/' || state.shortcutSlashSearch === false || event.repeat ||
          event.isComposing || event.keyCode === 229 || blocked(event)) return;
      // Do not route typing through an editor or behind a floating window.
      if (panelOrder.some(panel => panel !== launcherSheet)) return;
      const editing = node => node?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(node?.tagName) ||
        node?.getAttribute?.('role') === 'textbox';
      if (editing(document.activeElement) || event.composedPath().some(editing)) return;
      event.preventDefault();
      if (launcherOpen) toggleLauncher(false, { keepCalendar: true });
      searchInput.focus({ preventScroll: true });
      searchInput.select();
    });
  }

  function bindEvents() {
    fontEditor = AuraFontFamily.bind({ $, state, saveFont: settingsController.saveFont, updateSliderTrack });
    bindSettingsTransfer();
    linkEditor = createAuraLinkEditor({
      scrim: linkDialogScrim,
      commit: commitLink,
      onClose: clearLinkFailure,
      restoreFocus: () => focusFrontPanel(launcherToggleBtn),
    });
    bindSearch();
    bindGesturesAndShortcuts();
    // Chrome owns the address bar. Only fill a focus gap in an already active page.
    if (!document.hidden && document.hasFocus?.() && document.activeElement === document.body) {
      searchInput.focus({ preventScroll: true });
    }

    launcherToggleBtn.addEventListener('click', event => toggleLauncher(undefined, { keepCalendar: true, event }));
    launcherScrim.addEventListener('click', event => toggleLauncher(false, { event }));
    // Keep native horizontal gestures and keyboard scrolling. Map mouse wheels
    // only inside a crowded taskbar and never consume browser zoom gestures.
    dockItems.addEventListener('wheel', event => {
      if (state.dockMode !== 'taskbar' || !dockItems.classList.contains('is-overflowing') ||
          event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.deltaX || !event.deltaY) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? dockItems.clientWidth : 1;
      const before = dockItems.scrollLeft;
      dockItems.scrollLeft += event.deltaY * unit;
      if (dockItems.scrollLeft !== before) event.preventDefault();
    }, { passive: false });
    launcherSheet.addEventListener('pointerdown', activateLauncher, true);
    launcherSheet.addEventListener('focusin', activateLauncher);
    AuraInfoShelf.bindPopoverLayer({
      isFront: () => panelOrder.at(-1) === shelfRoot,
      setVisible: visible => setPanelFront(shelfRoot, visible),
    });

    launcherFilterInput.addEventListener('input', () => {
      launcherFilterClear.hidden = launcherFilterInput.value.length === 0;
      renderLauncher();
    });

    launcherFilterClear.addEventListener('click', () => {
      launcherFilterInput.value = '';
      launcherFilterClear.hidden = true;
      renderLauncher();
      launcherFilterInput.focus();
    });

    settingsBtn.addEventListener('click', openSettingsWindow);
    settingsWindow.addEventListener('pointerdown', activateSettings, true);
    settingsWindow.addEventListener('focusin', activateSettings);
    if (globalThis.AuraNotes) {
      notes = AuraNotes.bind({
        win: notesWindow, attach: attachChromeOSWindowControls, resetWindowExit, exitWindow,
        setVisible: visible => setPanelFront(notesWindow, visible),
        closeLauncher: () => toggleLauncher(false, { restoreFocus: false, keepCalendar: true }),
        restore: event => restorePanelFocus(event, launcherToggleBtn),
      });
    }
    for (const panel of [settingsWindow, launcherSheet, shelfRoot, notesWindow]) {
      panel.addEventListener('focusin', ({ target }) => {
        if (panelOrder.at(-1) !== panel) return;
        if (target === panel) panelFocus.delete(panel);
        else panelFocus.set(panel, target);
      });
    }
    settingsCloseBtn.addEventListener('click', closeSettingsWindow);
    settingsWindow.addEventListener('animationend', (event) => {
      if (event.animationName === settingsWindow.dataset.settingsTransition) {
        delete settingsWindow.dataset.settingsTransition;
      }
    });
    if (settingsBackBtn) {
      settingsBackBtn.addEventListener('click', () => {
        if (isSettingsTwoPane() || settingsWindow.dataset.settingsView !== 'detail') return;
        fontEditor.discard();
        if (motionScale()) settingsWindow.dataset.settingsTransition = 'settingsReturnNav';
        settingsWindow.dataset.settingsView = 'nav';
        settingsBackBtn.hidden = true;
        focusSettingsCategory();
      });
    }
    settingsNavItems.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectSettingsPage(btn.dataset.settingsNav || 'appearance', true);
      });
    });
    if (keepWindow) {
      keepWindow.addEventListener('pointerdown', activateKeep, true);
      keepWindow.addEventListener('focusin', activateKeep);
    }
    if (keepCloseBtn) keepCloseBtn.addEventListener('click', closeKeepWindow);
    addLinkBtn.addEventListener('click', () => openLinkDialog(null, addLinkBtn));

    seedSwatches.forEach((el) => {
      el.addEventListener('click', () => {
        state.seed = el.dataset.seed;
        state.customAccent = '';
        state.monetEnabled = false;
        clearMonetPalette();
        applyAppearance(false);
        void persistSettings(['seed', 'customAccent', 'monetEnabled']);
      });
    });

    modePills.forEach((el) => {
      el.addEventListener('click', () => {
        state.theme = el.dataset.mode;
        applyAppearance();
      });
    });

    customAccentPicker.addEventListener('click', () => {
      transferUI.cancelOpening();
      cancelSettingsGesture?.();
      accentEditor ??= AuraAccentPicker.create();
      accentEditor.open(state.customAccent || customAccentPicker.value || '#1a73e8', state.monetEnabled, hex => {
        if (!state.monetEnabled && state.customAccent === hex) return;
        state.customAccent = hex;
        state.monetEnabled = false;
        clearMonetPalette();
        applyAppearance(false, new Set(['customAccent', 'monetEnabled']));
        void persistSettings(['customAccent', 'monetEnabled']);
      });
    });

    monetSwitch.addEventListener('change', async () => {
      state.monetEnabled = monetSwitch.checked;
      if (!state.monetEnabled) {
        state.customAccent = '';
        applyAppearance(false);
        void persistSettings(['monetEnabled', 'customAccent']);
        clearMonetPalette();
      } else {
        // The same seed can produce different roles when switching from manual to Monet.
        applyAppearance(false, new Set(['monetEnabled']));
        void persistSettings(['monetEnabled', 'customAccent']);
        await runMonetExtraction(true);
      }
    });

    logoSizeRange.addEventListener('input', () => {
      state.logoSize = Number(logoSizeRange.value);
      rootEl.style.setProperty('--logo-height', `${state.logoSize}px`);
      updateSliderTrack(logoSizeRange);
      void persistSettings(['logoSize'], true);
    });

    if (shortcutIconSizeRange) {
      shortcutIconSizeRange.addEventListener('input', () => {
        state.shortcutIconSize = Number(shortcutIconSizeRange.value);
        rootEl.style.setProperty('--shortcut-icon-size', `${state.shortcutIconSize}px`);
        updateSliderTrack(shortcutIconSizeRange);
        void persistSettings(['shortcutIconSize'], true);
      });
    }

    pageScaleRange.addEventListener('input', () => {
      state.pageScale = Number(pageScaleRange.value);
      rootEl.style.setProperty('--page-scale', String(state.pageScale / 100));
      updateSliderTrack(pageScaleRange);
      void persistSettings(['pageScale'], true);
      AuraInfoShelf.updateDockPush();
    });

    glassBlurRange.addEventListener('input', () => {
      state.glassBlur = Number(glassBlurRange.value);
      rootEl.style.setProperty('--glass-blur', `${state.glassBlur}px`);
      updateSliderTrack(glassBlurRange);
      void persistSettings(['glassBlur'], true);
    });

    glassOpacityRange.addEventListener('input', () => {
      state.glassOpacity = Number(glassOpacityRange.value);
      rootEl.style.setProperty('--glass-opacity', `${state.glassOpacity}%`);
      updateSliderTrack(glassOpacityRange);
      void persistSettings(['glassOpacity'], true);
    });

    drag3dTiltSwitch.addEventListener('change', () => {
      state.drag3dTilt = drag3dTiltSwitch.checked;
      void persistSettings(['drag3dTilt']);
    });

    dragParallaxSwitch.addEventListener('change', () => {
      state.dragParallax = dragParallaxSwitch.checked;
      void persistSettings(['dragParallax']);
    });

    dragIntensityRange.addEventListener('input', () => {
      state.dragEffectIntensity = Number(dragIntensityRange.value);
      updateSliderTrack(dragIntensityRange);
      void persistSettings(['dragEffectIntensity'], true);
    });

    musicSpectrumSwitch.addEventListener('change', async () => {
      state.musicSpectrum = musicSpectrumSwitch.checked;
      void persistSettings(['musicSpectrum']);
      if (state.musicSpectrum) {
        if (typeof AuraSpectrum !== 'undefined') await AuraSpectrum.startCapture();
      } else {
        if (typeof AuraSpectrum !== 'undefined') AuraSpectrum.stopCapture();
      }
      syncSpectrumSettingsUI();
      AuraInfoShelf.refresh(state, ['musicSpectrum']);
    });

    spectrumOpacityRange.addEventListener('input', () => {
      state.spectrumOpacity = Number(spectrumOpacityRange.value);
      updateSliderTrack(spectrumOpacityRange);
      void persistSettings(['spectrumOpacity'], true);
      if (typeof AuraSpectrum !== 'undefined') {
        AuraSpectrum.setOptions({ opacity: state.spectrumOpacity, radius: state.spectrumRadius });
      }
    });

    spectrumRadiusRange.addEventListener('input', () => {
      state.spectrumRadius = Number(spectrumRadiusRange.value);
      updateSliderTrack(spectrumRadiusRange);
      void persistSettings(['spectrumRadius'], true);
      if (typeof AuraSpectrum !== 'undefined') {
        AuraSpectrum.setOptions({ opacity: state.spectrumOpacity, radius: state.spectrumRadius });
      }
    });

    spectrumConnectBtn.addEventListener('click', async () => {
      if (typeof AuraSpectrum === 'undefined') return;
      if (AuraSpectrum.isActive()) {
        AuraSpectrum.stopCapture();
      } else {
        await AuraSpectrum.startCapture();
      }
      syncSpectrumSettingsUI();
      AuraInfoShelf.refresh(state, ['musicSpectrum']);
    });

    if (typeof AuraSpectrum !== 'undefined') {
      AuraSpectrum.setOnStatusChange(() => {
        syncSpectrumSettingsUI();
        AuraInfoShelf.refresh(state, ['musicSpectrum']);
      });
    }

    linkTargetPills.forEach((p) => {
      p.addEventListener('click', () => {
        state.linkTarget = p.dataset.linkTarget;
        void persistSettings(['linkTarget']);
        syncSettingsUI(false, new Set(['linkTarget']));
        renderDock();
        renderLauncher(true);
      });
    });

    for (const [key, pills] of [['dockPosition', dockPositionPills], ['dockMode', dockModePills], ['launcherMode', launcherModePills]]) {
      pills.forEach(p => p.addEventListener('click', () => {
        state[key] = p.dataset[key];
        const changed = new Set([key]);
        applyAppearance(false, changed);
        syncSettingsUI(false, changed);
        void persistSettings([key]);
        AuraInfoShelf.updateDockPush();
      }));
    }

    for (const key of preferenceSwitches) {
      const control = $(key + 'Switch');
      control.addEventListener('change', () => {
        state[key] = control.checked;
        const changed = new Set([key]);
        if (key === 'a11yBoldText') fontEditor.syncWeight();
        if (key === 'showNotesInLauncher') renderLauncher(true);
        else applyAppearance(false, changed);
        syncSettingsUI(false, changed);
        void persistSettings([key]);
      });
    }
    motionRange.addEventListener('input', () => {
      state.a11yReduceMotionLevel = Number(motionRange.value);
      updateMotion();
      syncSettingsUI(false, new Set(['a11yReduceMotionLevel']));
      void persistSettings(['a11yReduceMotionLevel'], true);
    });
    function onMotionStart(event) {
      if (motionScale() === 1 || !motionScale()) return;
      for (const animation of event.target.getAnimations?.() || []) scaleMotion(animation);
    }
    document.addEventListener('animationstart', onMotionStart, true);
    document.addEventListener('transitionrun', onMotionStart, true);

    wallpaperTypeTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        if (state.wallpaperType === tab.dataset.wpType) return;
        state.wallpaperType = tab.dataset.wpType;
        void persistSettings(['wallpaperType']);
        void applyWallpaper(false, { recolor: true });
      });
    });

    refreshBingBtn.addEventListener('click', async () => {
      await applyWallpaper(false, { force: true });
    });

    refreshAnimeBtn.addEventListener('click', async () => {
      await applyWallpaper(false, { force: true });
    });

    wallpaperWebpSwitch.addEventListener('change', () => {
      state.wallpaperWebp = wallpaperWebpSwitch.checked;
      void persistSettings(['wallpaperWebp']);
    });

    wallpaperUrlInput.addEventListener('input', () => {
      latestUpload = null;
      globalThis.AuraWallpaperUpload?.cancel?.();
      wallpaperUrlInput.setCustomValidity('');
    });
    let latestUpload = null;
    wallpaperUrlInput.addEventListener('change', () => {
      const value = wallpaperUrlInput.value.trim();
      const invalid = value && !AuraTransfer.validImage(value);
      wallpaperUrlInput.setCustomValidity(invalid ? AuraI18n.t('transferBadWallpaper') : '');
      if (invalid) {
        wallpaperUrlInput.reportValidity();
        return;
      }
      latestUpload = null;
      state.wallpaperUrl = value;
      state.wallpaperType = 'custom';
      if (/^data:/i.test(value)) wallpaperUrlInput.value = '';
      applyWallpaper();
    });

    wallpaperFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = '';
      const generation = wallpaperGeneration;
      const imported = state._auraImportRevision;
      const reader = new FileReader();
      latestUpload = reader;
      const optimize = state.wallpaperWebp !== false && ['image/png', 'image/jpeg'].includes(file.type);
      if (!optimize) globalThis.AuraWallpaperUpload?.cancel?.();
      const selected = optimize ? await AuraWallpaperUpload.convert(file) : file;
      if (latestUpload !== reader) return;
      if (!selected || state._auraImportRevision !== imported) {
        latestUpload = null;
        return;
      }
      reader.onload = () => {
        if (latestUpload !== reader) return;
        latestUpload = null;
        if (state._auraImportRevision !== imported || !reader.result) return;
        state.wallpaperUrl = String(reader.result || '');
        wallpaperUrlInput.setCustomValidity('');
        wallpaperUrlInput.value = '';
        if (generation !== wallpaperGeneration && state.wallpaperType !== 'custom') {
          void persistSettings(['wallpaperUrl']);
          return;
        }
        state.wallpaperType = 'custom';
        applyWallpaper();
      };
      reader.onerror = reader.onabort = () => { if (latestUpload === reader) latestUpload = null; };
      reader.readAsDataURL(selected);
    });

    wpBlurRange.addEventListener('input', () => {
      state.wallpaperBlur = Number(wpBlurRange.value);
      rootEl.style.setProperty('--wp-blur', `${state.wallpaperBlur}px`);
      updateSliderTrack(wpBlurRange);
      void persistSettings(['wallpaperBlur'], true);
    });

    wpDimRange.addEventListener('input', () => {
      state.wallpaperDim = Number(wpDimRange.value);
      rootEl.style.setProperty('--wp-dim', String(state.wallpaperDim / 100));
      updateSliderTrack(wpDimRange);
      void persistSettings(['wallpaperDim'], true);
    });

    searchSuggestionsSwitch.addEventListener('change', () => {
      state.searchSuggestionsEnabled = searchSuggestionsSwitch.checked;
      if (!state.searchSuggestionsEnabled) {
        suggestions.dismiss();
      } else if (document.activeElement === searchInput && searchInput.value.trim()) {
        suggestions.refresh();
      }
      void persistSettings(['searchSuggestionsEnabled']);
    });

    timeFormatPills.forEach((p) => {
      p.addEventListener('click', () => {
        state.timeFormat = p.dataset.timeFormat;
        void persistSettings(['timeFormat']);
        syncSettingsUI(false, new Set(['timeFormat']));
        AuraInfoShelf.refresh(state, ['timeFormat']);
      });
    });

    showSecondsSwitch.addEventListener('change', () => {
      state.showSeconds = showSecondsSwitch.checked;
      void persistSettings(['showSeconds']);
      AuraInfoShelf.refresh(state, ['showSeconds']);
    });

    calendarJapaneseEraSwitch.addEventListener('change', () => {
      state.calendarJapaneseEra = calendarJapaneseEraSwitch.checked;
      void persistSettings(['calendarJapaneseEra']);
      AuraInfoShelf.refresh(state, ['calendarJapaneseEra']);
    });

    function closeDateFormatMenu() {
      dateFormatMenu.hidden = true;
      dateFormatDropdown.classList.remove('is-open');
      dateFormatBtn.setAttribute('aria-expanded', 'false');
    }

    dateFormatBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dateFormatMenu.hidden;
      dateFormatMenu.hidden = !willOpen;
      dateFormatDropdown.classList.toggle('is-open', willOpen);
      dateFormatBtn.setAttribute('aria-expanded', String(willOpen));
    });

    dateFormatOptions.forEach((opt) => {
      opt.addEventListener('click', () => {
        state.dateFormat = opt.dataset.value;
        void persistSettings(['dateFormat']);
        syncSettingsUI(false, new Set(['dateFormat']));
        AuraInfoShelf.refresh(state, ['dateFormat']);
        closeDateFormatMenu();
      });
    });

    mediaShelfWidthRange.addEventListener('input', () => {
      state.mediaShelfWidth = Number(mediaShelfWidthRange.value);
      rootEl.style.setProperty('--media-shelf-width', `${state.mediaShelfWidth}px`);
      updateSliderTrack(mediaShelfWidthRange);
      void persistSettings(['mediaShelfWidth'], true);
      AuraInfoShelf.updateDockPush();
    });

    cursorThemePills.forEach((p) => {
      p.addEventListener('click', () => {
        state.cursorTheme = p.dataset.cursorTheme;
        void persistSettings(['cursorTheme']);
        syncSettingsUI(false, new Set(['cursorTheme']));
        if (typeof AuraCursor !== 'undefined') AuraCursor.refresh(state);
      });
    });

    cursorSizeRange.addEventListener('input', () => {
      state.cursorSize = Number(cursorSizeRange.value);
      updateSliderTrack(cursorSizeRange);
      void persistSettings(['cursorSize'], true);
      if (typeof AuraCursor !== 'undefined') AuraCursor.refresh(state);
    });

    cursorPhysicsSwitch.addEventListener('change', () => {
      state.cursorPhysics = cursorPhysicsSwitch.checked;
      void persistSettings(['cursorPhysics']);
      if (typeof AuraCursor !== 'undefined') AuraCursor.refresh(state);
    });

    [
      [mediaShowLyricsSwitch, 'mediaShowLyrics'],
      [mediaShelfLyricsSwitch, 'mediaShelfShowLyrics'],
      [mediaShelfPrevSwitch, 'mediaShelfShowPrev'],
      [mediaShelfPlaySwitch, 'mediaShelfShowPlay'],
      [mediaShelfNextSwitch, 'mediaShelfShowNext'],
      [shelfPushDockSwitch, 'shelfPushDock'],
    ].forEach(([sw, key]) => {
      if (!sw) return;
      sw.addEventListener('change', () => {
        if (sw === mediaShelfLyricsSwitch && !state.mediaShowLyrics) {
          syncLyricsSettings();
          return;
        }
        state[key] = sw.checked;
        if (sw === mediaShowLyricsSwitch) syncLyricsSettings();
        void persistSettings([key]);
        AuraInfoShelf.refresh(state, [key]);
      });
    });

    [
      [calCnFestivalsSwitch, 'calShowCnFestivals'],
      [calCnHolidaysSwitch, 'calShowCnHolidays'],
      [calSolarTermsSwitch, 'calShowSolarTerms'],
      [calJpHolidaysSwitch, 'calShowJpHolidays'],
      [calGoogleIframeSwitch, 'calendarUseGoogleIframe'],
    ].forEach(([sw, key]) => {
      if (!sw) return;
      sw.addEventListener('change', () => {
        state[key] = sw.checked;
        void persistSettings([key]);
        AuraInfoShelf.refresh(state, [key]);
      });
    });

    if (expGoogleKeepSwitch) {
      expGoogleKeepSwitch.addEventListener('change', () => {
        state.expGoogleKeep = expGoogleKeepSwitch.checked;
        void persistSettings(['expGoogleKeep']);
        renderLauncher(true);
        if (!state.expGoogleKeep) closeKeepWindow();
      });
    }

    if (expDebugOnboardingSwitch) {
      expDebugOnboardingSwitch.addEventListener('change', () => {
        state.expDebugOnboarding = expDebugOnboardingSwitch.checked;
        void persistSettings(['expDebugOnboarding']);
      });
    }

    langRadios.forEach((row) => {
      row.addEventListener('click', () => {
        state.language = row.dataset.lang;
        suggestions.dismiss();
        void persistSettings(['language']);
        void refreshLanguage().catch(reportSettingsError);
      });
    });

    itemContextMenu.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Tab') {
        // Resume native Tab traversal from the launcher, not the hidden menu.
        closeContextMenu(true);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = [...itemContextMenu.querySelectorAll('[data-action]')];
      const index = items.indexOf(document.activeElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
        : (index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      e.preventDefault();
      items[next]?.focus({ preventScroll: true });
    });
    itemContextMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || !contextTarget) return;
      const action = btn.dataset.action;
      const link = contextTarget;

      if (action === 'pin') {
        void commitLink({ type: 'pin', id: link.id, pinned: !link.pinned });
      } else if (action === 'edit') {
        openLinkDialog(link, contextTrigger);
      } else if (action === 'delete') {
        void commitLink({ type: 'delete', id: link.id, expected: structuredClone(link) });
      }
      closeContextMenu(e.detail === 0 && action !== 'edit');
    });

    // Capture before shelf controls stop propagation. Keep the original path
    // so a menu item can still run even if its handler replaces the target.
    function dismissOutsideMenus(e) {
      if (itemContextMenu.hidden && dateFormatMenu.hidden) return;
      const path = e.composedPath();
      if (!itemContextMenu.hidden && !path.includes(itemContextMenu)) closeContextMenu();
      if (!dateFormatMenu.hidden && !path.includes(dateFormatDropdown) &&
          !path.includes(dateFormatBtn) && !path.includes(dateFormatMenu)) closeDateFormatMenu();
    }
    document.addEventListener('pointerdown', dismissOutsideMenus, true);
    document.addEventListener('click', dismissOutsideMenus, true);
    document.addEventListener('contextmenu', dismissOutsideMenus, true);

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.repeat || e.isComposing || e.defaultPrevented) return;
      // Escape follows the same order as painting, including reactivated panels.
      const front = panelOrder.at(-1);
      if (!linkDialogScrim.hidden) linkEditor.close();
      else if (!itemContextMenu.hidden) closeContextMenu(itemContextMenu.contains(document.activeElement));
      else if (front === shelfRoot) {
        AuraInfoShelf.closePopover();
        focusFrontPanel();
      } else if (front === launcherSheet) toggleLauncher(false, { keepCalendar: true });
      else if (front === notesWindow) notes.close(e);
      else if (front === keepWindow) {
        closeKeepWindow();
      } else if (front === settingsWindow) {
        if (!dateFormatMenu.hidden) {
          closeDateFormatMenu();
          dateFormatBtn.focus({ preventScroll: true });
        } else {
          closeSettingsWindow();
        }
      }
    });

  }

  function detectBrowserLangForOnboarding() {
    const raw = (navigator.language || 'en').toLowerCase();
    if (raw.startsWith('zh-tw') || raw.startsWith('zh-hk') || raw.startsWith('zh-mo') || raw.includes('hant')) return 'zh-TW';
    if (raw.startsWith('zh')) return 'zh-CN';
    if (raw.startsWith('ja')) return 'ja';
    return 'en';
  }

  async function initOnboarding() {
    if (state.onboardingAccepted && !state.expDebugOnboarding) return;
    // First launch precedes app localization. A debug replay uses the saved locale.
    const lang = state.expDebugOnboarding && AuraSettingsSchema.validValue('language', state.language)
      ? state.language : detectBrowserLangForOnboarding();
    let dict = {};
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL(`lang/${lang}.json`)
        : `lang/${lang}.json`;
      const res = await fetch(url);
      if (res.ok) dict = await res.json();
    } catch {}
    const pick = (k, fb) => dict[k] || AuraI18n.t(k, fb);
    onboardingOverlay.lang = lang === 'neko' ? 'zh-CN' : lang === 'ja-kanji' ? 'ja' : lang;
    onboardingBadge.textContent = pick('onboardingA9Badge', '权限说明');
    if (onboardingSubtitle) onboardingSubtitle.textContent = pick('onboardingSubtitle', '开始使用前，请了解以下权限和联网服务的用途：');
    if (onboardingPermStorage) onboardingPermStorage.textContent = pick('onboardingPermStorage', '本地存储（storage）：保存您的快捷方式、主题配色、壁纸与偏好备份。');
    if (onboardingPermTabs) onboardingPermTabs.textContent = pick('onboardingPermTabs', '标签页管理（tabs）：检测后台正在播放的媒体标签页，支持媒体栏控制与跳转。');
    if (onboardingPermScripting) onboardingPermScripting.textContent = pick('onboardingPermScripting', '媒体同步脚本（scripting）：检测媒体标签页的播放状态，支持播放控制和歌词同步。');
    if (onboardingPermExternal) onboardingPermExternal.textContent = pick('onboardingPermExternal', '联网服务：加载字体、网站图标，按设置获取壁纸、搜索建议、歌词及节假日数据。');
    if (onboardingAcceptLabel) onboardingAcceptLabel.textContent = pick('onboardingAccept', '同意并开始使用');

    if (state.onboardingAccepted && !state.expDebugOnboarding) return;
    await new Promise(resolve => {
      AuraModal.open(onboardingOverlay, onboardingAcceptBtn, searchInput);
      onboardingAcceptBtn.addEventListener('click', () => {
        AuraModal.close(onboardingOverlay);
        if (!state.onboardingAccepted) {
          state.onboardingAccepted = true;
          void persistSettings(['onboardingAccepted']);
        }
        resolve();
      }, { once: true });
    });
  }

  function loadWebFonts() {
    // Only text families use the network, after onboarding.
    AuraFontFamily.startWebFonts(state);
  }

  async function init() {
    try {
      const started = globalThis.performance?.now();
      state = await settingsController.load();
      if (state.customFontEnabled || state.a11yBoldText) AuraFontFamily.apply(state);
      if (!globalThis.AuraStorage?.early) measurePage('settings-read', started);
      applyAppearance(false);
    } finally {
      globalThis.AuraThemePreview?.reveal();
    }
    const firstRevision = state._auraRevision;
    await initOnboarding();
    // Paint local images independently of translations. Network work and Monet
    // still start only after input handlers have been bound.
    const localSrc = state.wallpaperType === 'anime' || state.wallpaperType === 'custom'
      ? getActiveWallpaperSrc() : '';
    if (localSrc.startsWith('data:image/')) loadWallpaperSlot(localSrc, true);
    else if (state._customRef || state._animeRef) {
      const early = AuraWallpaperLoader.prepare(state, AuraStorage, measurePage);
      early?.then(ready => {
        if (ready && !settingsReady && getActiveWallpaperSrc().startsWith('data:image/')) {
          loadWallpaperSlot(getActiveWallpaperSrc(), true);
        }
      }).catch(() => {}); // The regular pass retries or reports an unavailable resource.
    }
    loadWebFonts();
    // Before settingsReady, the controller merges newer preferences without rendering.
    let requestedLanguage;
    do {
      requestedLanguage = state.language;
      await AuraI18n.load(requestedLanguage);
    } while (requestedLanguage !== state.language);
    if (localSrc || state._customRef || state._animeRef) discardStaleStartupWallpaper();
    applyEngine(state.engine, false);
    if (firstRevision !== state._auraRevision) applyAppearance(false);
    renderDock();
    if (typeof AuraSpectrum !== 'undefined') {
      AuraSpectrum.setOptions({ opacity: state.spectrumOpacity ?? 42, radius: state.spectrumRadius ?? 8 });
    }
    if (typeof AuraCursor !== 'undefined') AuraCursor.init(state);
    AuraInfoShelf.init(state);
    initWindowDragAndResize();
    bindEvents();
    bindSliderFlush();
    syncAllSliders();
    settingsReady = true;
    measurePage('search-ready');

    // Optional visuals must not delay search, settings, or launcher controls.
    void Promise.all([
      loadSvgLogo('assets/Google.svg', logoGoogle),
      loadSvgLogo('assets/Bing.svg', logoBing),
    ]).catch((error) => {
      console.warn('Aura Tab logo initialization failed', error);
    });
    void applyWallpaper(false, { initial: true }).catch((error) => {
      console.warn('Aura Tab wallpaper initialization failed', error);
    });
  }

  init().catch(reportSettingsError);
})();
