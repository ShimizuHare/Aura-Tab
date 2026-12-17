(() => {
  const ENGINES = {
    google: {
      url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
    },
    bing: {
      url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`,
    },
  };

  const ICON_COLORS = {
    primary:   { bg: 'var(--md-sys-color-primary-container)',   fg: 'var(--md-sys-color-on-primary-container)' },
    secondary: { bg: 'var(--md-sys-color-secondary-container)', fg: 'var(--md-sys-color-on-secondary-container)' },
    tertiary:  { bg: 'var(--md-sys-color-tertiary-container)',  fg: 'var(--md-sys-color-on-tertiary-container)' },
    blue:      { bg: '#d3e3fd', fg: '#041e49' },
    green:     { bg: '#c4eed0', fg: '#072711' },
    coral:     { bg: '#ffdad6', fg: '#410002' },
    amber:     { bg: '#ffdea6', fg: '#261900' },
    violet:    { bg: '#eaddff', fg: '#21005d' },
  };

  const MATERIAL_ICONS = [
    'mail', 'play_circle', 'code', 'cloud', 'live_tv', 'edit_note',
    'map', 'translate', 'terminal', 'music_note', 'photo_library', 'shopping_bag',
    'newspaper', 'school', 'work', 'chat', 'forum', 'auto_awesome',
    'bookmark', 'star', 'favorite', 'explore', 'public', 'palette',
    'movie', 'sports_esports', 'podcasts', 'calendar_month', 'folder', 'description',
    'calculate', 'lightbulb', 'rocket_launch', 'science', 'headphones', 'smart_toy',
  ];

  let state = null;
  let launcherOpen = false;
  let contextTarget = null;
  let contextTrigger = null;
  let editingId = null;
  let editingOriginal = null;
  let linkSubmitting = false;
  let linkDialogSession = 0;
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
  let draftIconType = 'material';
  let pendingIconReader = null;
  // Keep each tab's selection independent, including the Lawnicon name and paths as a pair.
  let draftLawnicon = null;
  let draftMaterialIcon = 'public';
  let lawniconsData = null;
  let lawniconsPromise = null;
  let lawniconFiltered = [];
  let lawniconRendered = 0;

  let draftIconColor = 'primary';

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

  let suggestTimer = null;
  let suggestAbort = null;
  let currentSuggestions = [];
  let activeSuggestIdx = -1;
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
  const onboardingTitle = $('onboardingTitle');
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
  const linkDialogTitle = $('linkDialogTitle');
  const linkForm = $('linkForm');
  const linkNameInput = $('linkNameInput');
  const linkUrlInput = $('linkUrlInput');
  const linkPinnedSwitch = $('linkPinnedSwitch');
  const dialogIconPreview = $('dialogIconPreview');
  const iconTypeTabs = document.querySelectorAll('#linkDialog .icon-type-tab');
  const iconColorPicker = $('iconColorPicker');
  const panelMaterial = $('panelMaterial');
  const panelLawnicon = $('panelLawnicon');
  const panelImage = $('panelImage');
  const panelFavicon = $('panelFavicon');
  const materialIconGrid = $('materialIconGrid');
  const lawniconSearchInput = $('lawniconSearchInput');
  const lawniconGrid = $('lawniconGrid');
  const lawniconCount = $('lawniconCount');
  const lawniconHint = $('lawniconHint');
  const dialogSaveBtn = $('dialogSaveBtn');
  const colorDots = document.querySelectorAll('.color-dot');
  const linkIconUrlInput = $('linkIconUrlInput');
  const linkIconFileInput = $('linkIconFileInput');
  const imageDraft = AuraLinkIcons.imageDraft(linkIconUrlInput);
  let previewLink = null;
  const iconReadError = $('iconReadError');
  const dialogCancelBtn = $('dialogCancelBtn');

  function reportSettingsError(error, operation = null, currentLink = null) {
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
      const dialog = linkDialogSession;
      text.textContent = `${AuraI18n.t('settingsLinkReview', '其他标签页保存了以下链接。请核对后再覆盖。')}\n${currentLink.name}\n${currentLink.url}`;
      const overwrite = document.createElement('button');
      overwrite.type = 'button';
      overwrite.textContent = AuraI18n.t('settingsLinkOverwrite', '用当前输入覆盖');
      overwrite.addEventListener('click', () => {
        if (dialog !== linkDialogSession || editingId !== currentLink.id) return;
        // Only authorize replacement of the snapshot actually shown for review.
        editingOriginal = structuredClone(currentLink);
        return linkForm.requestSubmit();
      });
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
          if (operation === failedLinkOperation) linkForm.requestSubmit();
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
    [logoSizeRange, shortcutIconSizeRange, pageScaleRange, glassBlurRange, glassOpacityRange, dragIntensityRange, spectrumOpacityRange, spectrumRadiusRange, wpBlurRange, wpDimRange, mediaShelfWidthRange, cursorSizeRange].forEach((input) => {
      input.addEventListener('change', flushSliderSettings);
      input.addEventListener('pointerup', flushSliderSettings);
      input.addEventListener('keyup', flushSliderSettings);
    });
  }

  async function commitLink(operation) {
    const fromForm = operation.type === 'add' || operation.type === 'edit';
    const dialog = linkDialogSession;
    try {
      const snapshot = await AuraStorage.editLink(operation);
      settingsController.receive(snapshot);
      if (fromForm && dialog !== linkDialogSession) return false;
      failedLinkOperation = null;
      $('linkSaveNotice')?.remove();
      return true;
    } catch (error) {
      if (fromForm && dialog !== linkDialogSession) return false;
      let currentLink = null;
      if (operation.type === 'edit' && error.code === 'LINK_CONFLICT') {
        try {
          const latest = await AuraStorage.load();
          currentLink = latest.links.find(link => link.id === operation.id);
          if (!currentLink) error = { code: 'LINK_MISSING' };
        } catch (readError) {
          error = readError;
        }
        if (dialog !== linkDialogSession) return false;
      }
      failedLinkOperation = error.code === 'LINK_CONFLICT' || error.code === 'LINK_MISSING' ? null : operation;
      reportSettingsError(error, operation, currentLink);
      return false;
    }
  }

  async function applySettingsChanges(keys) {
    if (!settingsReady) return;
    const changed = new Set(keys);
    const has = (...fields) => fields.some((field) => changed.has(field));
    // Cancel even same-image refreshes before language loading can yield.
    if (has('_auraImportRevision')) ++wallpaperGeneration;
    if (has('engine', 'language', 'searchSuggestionsEnabled')) invalidateSuggestions();
    if (has('engine')) applyEngine(state.engine, false);
    if (has('theme', 'seed', 'customAccent', 'monetEnabled', 'logoSize', 'shortcutIconSize', 'pageScale', 'glassBlur', 'glassOpacity', 'mediaShelfWidth', 'cursorTheme', 'cursorSize', 'cursorPhysics', 'dockPosition')) applyAppearance(false, changed);
    if (has('links', 'linkTarget')) renderDock();
    if (has('links', 'linkTarget', 'expGoogleKeep')) renderLauncher(true);
    if (has('expGoogleKeep') && !state.expGoogleKeep) closeKeepWindow();
    if (has('musicSpectrum') && !state.musicSpectrum && typeof AuraSpectrum !== 'undefined') AuraSpectrum.stopCapture();
    if (has('spectrumOpacity', 'spectrumRadius') && typeof AuraSpectrum !== 'undefined') AuraSpectrum.setOptions({ opacity: state.spectrumOpacity, radius: state.spectrumRadius });
    // Only synchronize the URL field when the committed URL itself changed.
    syncSettingsUI(has('wallpaperUrl') && document.activeElement !== wallpaperUrlInput, changed);
    if (has('timeFormat', 'showSeconds', 'calendarJapaneseEra', 'dateFormat', 'calShowCnFestivals', 'calShowCnHolidays', 'calShowSolarTerms', 'calShowJpHolidays', 'calendarUseGoogleIframe', 'mediaShowLyrics', 'mediaShelfShowLyrics', 'mediaShelfShowPrev', 'mediaShelfShowPlay', 'mediaShelfShowNext', 'shelfPushDock', 'musicSpectrum')) AuraInfoShelf.refresh(state, keys);
    else if (has('mediaShelfWidth', 'dockPosition', 'pageScale')) AuraInfoShelf.updateDockPush();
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

  function normalizeUrl(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function getFaviconUrl(siteUrl) {
    try {
      const u = new URL(normalizeUrl(siteUrl));
      return `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(u.origin)}`;
    } catch {
      return '';
    }
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STROKE_CAPS = ['butt', 'round', 'square'];
  const STROKE_JOINS = ['miter', 'round', 'bevel'];

  function buildLawniconSvg(entry, className = 'lawnicon-svg') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    const vb = entry.v || 192;
    svg.setAttribute('viewBox', `0 0 ${vb} ${vb}`);
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);

    for (const p of (entry.p || [])) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', p.d);
      path.setAttribute('fill', p.f ? 'currentColor' : 'none');
      if (p.e) path.setAttribute('fill-rule', 'evenodd');
      if (p.w === 0) {
        path.setAttribute('stroke', 'none');
      } else {
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', String(p.w ?? 12));
        path.setAttribute('stroke-linecap', STROKE_CAPS[p.c ?? 1] || 'round');
        path.setAttribute('stroke-linejoin', STROKE_JOINS[p.j ?? 1] || 'round');
      }
      svg.appendChild(path);
    }
    return svg;
  }

  function hasLawnicon(icon) {
    const paths = icon?.lawniconDef?.p;
    return typeof icon?.iconValue === 'string' && icon.iconValue.trim() !== '' &&
      Array.isArray(paths) && paths.length > 0 &&
      paths.every(path => typeof path?.d === 'string' && path.d.trim() !== '');
  }

  function buildLinkIconContent(link, imgClass, monogramClass) {
    const palette = ICON_COLORS[link.iconColor] || ICON_COLORS.primary;
    const style = `--item-bg: ${palette.bg}; --item-fg: ${palette.fg};`;

    if (link.iconType === 'material') {
      const icon = document.createElement('md-icon');
      icon.textContent = link.iconValue || 'public';
      return { style, node: icon };
    }

    if (link.iconType === 'lawnicon') {
      if (hasLawnicon(link)) return { style, node: buildLawniconSvg(link.lawniconDef, 'lawnicon-svg') };
      // A missing selection (including old incomplete records) must stay local.
      const placeholder = document.createElement('md-icon');
      placeholder.textContent = 'image';
      return { style, node: placeholder };
    }

    if (link.iconType === 'image' && link.iconValue) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.src = link.iconValue;
      img.alt = link.name || '';
      img.onerror = () => {
        const mono = document.createElement('span');
        mono.className = monogramClass;
        mono.textContent = (img.alt || '?').slice(0, 1).toUpperCase();
        img.replaceWith(mono);
      };
      return { style, node: img };
    }

    const fav = getFaviconUrl(link.url);
    if (fav) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.src = fav;
      img.alt = link.name || '';
      img.onerror = () => {
        const mono = document.createElement('span');
        mono.className = monogramClass;
        mono.textContent = (img.alt || '?').slice(0, 1).toUpperCase();
        img.replaceWith(mono);
      };
      return { style: `--item-bg: var(--md-sys-color-surface-container-highest); --item-fg: var(--md-sys-color-on-surface);`, node: img };
    }

    const mono = document.createElement('span');
    mono.className = monogramClass;
    mono.textContent = (link.name || '?').slice(0, 1).toUpperCase();
    return { style, node: mono };
  }

  function applyEngine(engine, persist = true) {
    const key = ENGINES[engine] ? engine : 'google';
    if (state?.engine !== key) invalidateSuggestions();
    state.engine = key;
    rootEl.setAttribute('data-engine', key);
    searchInput.placeholder = key === 'google'
      ? AuraI18n.t('searchPlaceholderGoogle', '在 Google 上搜索...')
      : AuraI18n.t('searchPlaceholderBing', '在必应上搜索...');

    logoGoogle.classList.toggle('is-active', key === 'google');
    logoBing.classList.toggle('is-active', key === 'bing');

    engineBtns.forEach((btn) => {
      const active = btn.dataset.engine === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    if (persist) void persistSettings(['engine']);
  }

  function applyAppearance(persist = true, changed = null) {
    const has = key => !changed || changed.has(key);
    if (has('theme')) rootEl.setAttribute('data-theme', state.theme);
    if (has('dockPosition')) rootEl.setAttribute('data-dock-position', state.dockPosition || 'center');
    if (has('seed')) rootEl.setAttribute('data-seed', state.seed);
    if (has('logoSize')) rootEl.style.setProperty('--logo-height', `${state.logoSize || 46}px`);
    if (has('shortcutIconSize')) rootEl.style.setProperty('--shortcut-icon-size', `${state.shortcutIconSize || 26}px`);
    if (has('pageScale')) rootEl.style.setProperty('--page-scale', String((state.pageScale || 100) / 100));
    if (has('glassBlur')) rootEl.style.setProperty('--glass-blur', `${state.glassBlur ?? 28}px`);
    if (has('glassOpacity')) rootEl.style.setProperty('--glass-opacity', `${state.glassOpacity ?? 78}%`);
    if (has('mediaShelfWidth')) rootEl.style.setProperty('--media-shelf-width', `${state.mediaShelfWidth || 230}px`);
    if (typeof AuraCursor !== 'undefined' && (has('theme') || has('cursorSize') || has('cursorTheme') || has('cursorPhysics'))) AuraCursor.refresh(state);
    if (!has('theme') && !has('seed') && !has('customAccent') && !has('monetEnabled')) return;

    seedSwatches.forEach((el) => {
      el.classList.toggle('is-active', !state.customAccent && !state.monetEnabled && el.dataset.seed === state.seed);
    });
    modePills.forEach((el) => el.classList.toggle('is-active', el.dataset.mode === state.theme));
    monetSwitch.checked = Boolean(state.monetEnabled);

    if (state.customAccent) {
      customAccentPicker.value = state.customAccent;
      customAccentHex.textContent = state.customAccent.toUpperCase();
      AuraMonet.applyCustomHex(state.customAccent, state.theme);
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

  let isLaunching = false;

  function triggerAndroid12Launch(link, iconEl, targetUrl) {
    if (isLaunching) return;
    isLaunching = true;

    const rect = iconEl.getBoundingClientRect();
    const cs = getComputedStyle(iconEl);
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
    surface.style.left = `${rect.left + rect.width / 2}px`;
    surface.style.top = `${rect.top + rect.height / 2}px`;
    surface.style.width = `${startSize}px`;
    surface.style.height = `${startSize}px`;
    surface.style.borderRadius = '50%';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'android12-launch-icon';
    iconWrap.style.left = `${rect.left + rect.width / 2}px`;
    iconWrap.style.top = `${rect.top + rect.height / 2}px`;
    iconWrap.style.width = `${rect.width}px`;
    iconWrap.style.height = `${rect.height}px`;
    const { node } = buildLinkIconContent(link, 'launcher-tile__img', 'launcher-tile__monogram');
    iconWrap.appendChild(node);

    overlay.append(surface, iconWrap);
    document.body.appendChild(overlay);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        overlay.classList.add('is-expanding');
      });
    });

    setTimeout(() => {
      if (state.linkTarget === 'blank') {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
        overlay.classList.add('is-fading');
        setTimeout(() => {
          overlay.remove();
          isLaunching = false;
        }, 230);
      } else {
        window.location.href = targetUrl;
      }
    }, 450);
  }

  let updateDock;
  function renderDock() {
    updateDock ??= createAuraDock(dockItems, {
      normalizeUrl, buildIcon: buildLinkIconContent, launch: triggerAndroid12Launch, menu: openContextMenu,
    });
    updateDock(state.links, state.linkTarget);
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
    const moreIcon = document.createElement('md-icon');
    moreIcon.textContent = 'more_vert';
    moreBtn.appendChild(moreIcon);
    moreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = moreBtn.getBoundingClientRect();
      openContextMenu(rect.left, rect.bottom + 4, link.id, moreBtn);
    });

    const iconWrap = document.createElement('div');
    iconWrap.className = 'launcher-tile__icon';
    const { style, node } = buildLinkIconContent(link, 'launcher-tile__img', 'launcher-tile__monogram');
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
    return tile;
  }

  function renderLauncher(invalidate = false) {
    if (invalidate) launcherDirty = true;
    if (!launcherOpen) return;
    const query = launcherFilterInput.value.trim().toLowerCase();
    if (!launcherDirty && query === launcherQuery) return;
    const first = !launcherTiles;
    const started = first ? globalThis.performance?.now() : 0;
    if (launcherDirty) {
      const next = new Map();
      // Only compare on data changes, never on each keystroke. Do not stringify image URLs.
      for (const link of state.links) {
        const old = launcherTiles?.get(link.id);
        const prev = old?.link;
        const reuse = prev && prev.name === link.name && prev.url === link.url &&
          prev.pinned === link.pinned && prev.iconType === link.iconType &&
          prev.iconValue === link.iconValue && prev.iconColor === link.iconColor &&
          auraEqual(prev.lawniconDef, link.lawniconDef);
        const tile = reuse ? old.tile : createLauncherTile(link);
        if (state.linkTarget === 'blank' && tile.target !== '_blank') {
          tile.target = '_blank';
          tile.rel = 'noopener noreferrer';
        } else if (state.linkTarget !== 'blank' && tile.target) {
          tile.removeAttribute('target');
          tile.removeAttribute('rel');
        }
        next.set(link.id, reuse ? old : { link, tile, name: link.name.toLowerCase(), url: link.url.toLowerCase() });
      }
      // A saved preference alone must not reactivate a withdrawn experiment.
      launcherKeep = expGoogleKeepSwitch && state.expGoogleKeep ? createKeepTile() : null;
      launcherTiles = next;
      const nodes = Array.from(next.values(), entry => entry.tile);
      if (launcherKeep) nodes.unshift(launcherKeep);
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
    let visible = 0;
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

  function setPanelFront(panel, visible = true) {
    if (!panel) return;
    if (visible && panelOrder.at(-1) === panel) return;
    const index = panelOrder.indexOf(panel);
    if (index >= 0) panelOrder.splice(index, 1);
    if (visible) panelOrder.push(panel);
    else panel.style.zIndex = '';
    panelOrder.forEach((root, i) => { root.style.zIndex = String(30 + i); });
  }

  function focusFrontPanel(fallback) {
    const front = panelOrder.at(-1);
    const target = front === launcherSheet ? launcherFilterInput
      : front === shelfRoot ? $('datePillBtn') : front || fallback;
    target?.focus({ preventScroll: true });
  }

  function toggleLauncher(force, { restoreFocus = true, keepCalendar = false } = {}) {
    // During settings preview the Dock button closes the launcher in one click.
    if (force === undefined && launcherOpen && !settingsVisible() && panelOrder.at(-1) !== launcherSheet) {
      setPanelFront(launcherSheet);
      launcherFilterInput.focus({ preventScroll: true });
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
      renderLauncher();
      launcherFilterInput.focus({ preventScroll: true });
    } else {
      closeContextMenu();
      if (restoreFocus) focusFrontPanel(searchInput);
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
  }) {
    if (!win || !titleBar || !body) return { cancelGesture: () => {}, updateScrollbar: () => {} };
    let owner = null;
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

    function applyDragEffects(vx, vy) {
      const mult = state.dragEffectIntensity ?? 1.0;

      if (state.drag3dTilt) {
        const maxRotY = 14 * mult;
        const maxRotX = 12 * mult;
        const rotY = Math.max(-maxRotY, Math.min(maxRotY, vx * 0.45 * mult));
        const rotX = Math.max(-maxRotX, Math.min(maxRotX, -vy * 0.4 * mult));
        win.style.transform = `perspective(1100px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale(1.012)`;
      } else {
        win.style.transform = '';
      }

      if (state.dragParallax) {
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
      if (owner || e.button !== 0 || !isVisible()) return false;
      control.setPointerCapture(e.pointerId);
      owner = control;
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
    }

    window.addEventListener('blur', finishGesture);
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
      win.style.left = `${Math.max(8, Math.min(maxL, origLeft + (e.clientX - startX)))}px`;
      win.style.top = `${Math.max(8, Math.min(maxT, origTop + (e.clientY - startY)))}px`;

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
          const maxH = window.innerHeight - origTop - 8;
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

        win.style.left = `${nextL}px`;
        win.style.top = `${nextT}px`;
        win.style.width = `${nextW}px`;
        win.style.height = `${nextH}px`;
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
    settingsWindow.classList.toggle('is-two-pane', twoPane);
    if (twoPane) {
      if (settingsBackBtn) settingsBackBtn.hidden = true;
      const wasNav = settingsWindow.dataset.settingsView === 'nav';
      settingsWindow.dataset.settingsView = 'detail';
      if (wasNav) showMonetPalette();
    } else {
      const view = settingsWindow.dataset.settingsView || 'nav';
      settingsWindow.dataset.settingsView = view;
      if (settingsBackBtn) settingsBackBtn.hidden = view !== 'detail';
    }
    requestAnimationFrame(() => window._updateSettingsScrollbar?.());
  }

  function selectSettingsPage(page, openDetail = true) {
    activeSettingsPage = page;
    settingsNavItems.forEach((btn) => {
      const active = btn.dataset.settingsNav === page;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });
    settingsPages.forEach((sec) => {
      sec.hidden = sec.dataset.settingsPage !== page;
    });
    if (openDetail && !isSettingsTwoPane()) {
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
    if (expGoogleKeepSwitch && state.expGoogleKeep) renderLauncher(true);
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
    if (has('linkTarget')) linkTargetPills.forEach((p) => p.classList.toggle('is-active', p.dataset.linkTarget === (state.linkTarget || 'self')));
    if (has('dockPosition')) dockPositionPills.forEach((p) => p.classList.toggle('is-active', p.dataset.dockPosition === (state.dockPosition || 'center')));
    if (has('timeFormat')) timeFormatPills.forEach((p) => p.classList.toggle('is-active', p.dataset.timeFormat === state.timeFormat));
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
    if (has('cursorTheme')) cursorThemePills.forEach((p) => p.classList.toggle('is-active', p.dataset.cursorTheme === (state.cursorTheme || 'auto')));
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

  let settingsCloseTimer = null;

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

  let keepCloseTimer = null;

  function openKeepWindow() {
    if (!expGoogleKeepSwitch || !keepWindow) return;
    clearTimeout(keepCloseTimer);
    keepWindow.classList.remove('is-closing');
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
    keepWindow.classList.add('is-closing');
    setPanelFront(keepWindow, false);
    focusFrontPanel(launcherToggleBtn);
    clearTimeout(keepCloseTimer);
    keepCloseTimer = setTimeout(() => {
      keepWindow.hidden = true;
      googleKeepIframe?.removeAttribute('src');
      keepWindow.classList.remove('is-closing');
    }, 240);
  }

  function openSettingsWindow() {
    if (!settingsVisible()) toggleLauncher(false, { restoreFocus: false });
    clearTimeout(settingsCloseTimer);
    settingsWindow.classList.remove('is-closing');
    const wasHidden = settingsWindow.hidden;
    if (wasHidden) syncSettingsUI(true);
    settingsWindow.hidden = false;
    if (wasHidden) {
      settingsWindow.dataset.settingsView = isSettingsTwoPane() ? 'detail' : 'nav';
      selectSettingsPage(activeSettingsPage, false);
    }
    updateSettingsLayoutMode();
    activateSettings();
    settingsWindow.focus({ preventScroll: true });
  }

  function closeSettingsWindow() {
    if (settingsWindow.hidden || settingsWindow.classList.contains('is-closing')) return;
    transferUI.cancelOpening();
    cancelSettingsGesture?.();
    settingsWindow.classList.add('is-closing');
    setPanelFront(settingsWindow, false);
    focusFrontPanel(launcherToggleBtn);
    clearTimeout(settingsCloseTimer);
    settingsCloseTimer = setTimeout(() => {
      settingsWindow.hidden = true;
      settingsWindow.classList.remove('is-closing');
    }, 240);
  }

  function openContextMenu(x, y, linkId, trigger) {
    const link = state.links.find((l) => l.id === linkId);
    if (!link) return closeContextMenu();
    contextTarget = structuredClone(link);
    contextTrigger = trigger;

    ctxPinIcon.textContent = link.pinned ? 'keep_off' : 'keep';
    ctxPinLabel.textContent = link.pinned
      ? AuraI18n.t('unpinFromDock', '从 Dock 栏取消固定')
      : AuraI18n.t('pinToDock', '固定到 Dock 栏');

    itemContextMenu.hidden = false;
    itemContextMenu.style.left = `${Math.min(x, window.innerWidth - 208)}px`;
    itemContextMenu.style.top = `${Math.min(y, window.innerHeight - 148)}px`;
  }

  function closeContextMenu() {
    itemContextMenu.hidden = true;
    contextTarget = null;
    contextTrigger = null;
  }

  const LAWNICON_BATCH = 120;

  function showLawniconStatus(text) {
    const status = document.createElement('div');
    status.className = 'lawnicon-status';
    status.textContent = text;
    lawniconGrid.replaceChildren(status);
  }

  async function ensureLawniconsLoaded() {
    if (lawniconsData) return lawniconsData;
    if (!lawniconsPromise) {
      lawniconCount.textContent = '';
      showLawniconStatus(AuraI18n.t('lawniconLoading', '正在加载图标…'));

      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL('assets/lawnicons.json')
        : 'assets/lawnicons.json';
      lawniconsPromise = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error('Lawnicons unavailable');
          return r.json();
        })
        .then((data) => {
          if (!Array.isArray(data) || !data.length) throw new Error('Empty Lawnicons library');
          lawniconsData = data;
          return lawniconsData;
        })
        .catch(() => null)
        .finally(() => { lawniconsPromise = null; });
    }
    return lawniconsPromise;
  }

  function appendLawniconBatch() {
    if (lawniconRendered >= lawniconFiltered.length) return;
    const end = Math.min(lawniconFiltered.length, lawniconRendered + LAWNICON_BATCH);
    const frag = document.createDocumentFragment();
    for (let i = lawniconRendered; i < end; i++) {
      const entry = lawniconFiltered[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `icon-choice${draftLawnicon?.iconValue === entry.n ? ' is-active' : ''}`;
      btn.title = entry.n.replace(/^_/, '').replace(/_/g, ' ');
      btn.dataset.lawnicon = entry.n;
      btn.appendChild(buildLawniconSvg(entry, 'lawnicon-svg'));
      btn.addEventListener('click', () => {
        draftLawnicon = {
          iconValue: entry.n,
          lawniconDef: entry.v ? { v: entry.v, p: entry.p } : { p: entry.p },
        };
        lawniconGrid.querySelectorAll('.icon-choice.is-active').forEach((el) => el.classList.remove('is-active'));
        btn.classList.add('is-active');
        updateDialogPreview();
      });
      frag.appendChild(btn);
    }
    lawniconGrid.appendChild(frag);
    lawniconRendered = end;
  }

  function renderLawniconPicker() {
    if (!lawniconsData) return;
    const q = (lawniconSearchInput?.value || '').trim().toLowerCase();
    const qUnder = q.replace(/\s+/g, '_');
    lawniconFiltered = q
      ? lawniconsData.filter((item) => item.n.includes(qUnder) || item.n.replace(/_/g, ' ').includes(q))
      : lawniconsData;

    if (lawniconCount) {
      lawniconCount.textContent = q
        ? `${lawniconFiltered.length} / ${lawniconsData.length}`
        : String(lawniconsData.length);
    }

    lawniconGrid.replaceChildren();
    lawniconGrid.scrollTop = 0;
    lawniconRendered = 0;

    if (lawniconFiltered.length === 0) {
      showLawniconStatus(AuraI18n.t('lawniconNoResults', '没有匹配的图标'));
      return;
    }

    appendLawniconBatch();
  }

  function renderMaterialPicker() {
    materialIconGrid.replaceChildren();
    MATERIAL_ICONS.forEach((name) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `icon-choice${draftMaterialIcon === name ? ' is-active' : ''}`;
      btn.title = name;
      const ic = document.createElement('md-icon');
      ic.textContent = name;
      btn.appendChild(ic);
      btn.addEventListener('click', () => {
        draftMaterialIcon = name;
        renderMaterialPicker();
        updateDialogPreview();
      });
      materialIconGrid.appendChild(btn);
    });
  }

  function cancelIconRead() {
    const reader = pendingIconReader;
    // Invalidate first: abort can dispatch its callback synchronously.
    pendingIconReader = null;
    linkIconUrlInput.setCustomValidity('');
    reader?.abort();
    iconReadError.hidden = true;
  }

  function currentIconDraft() {
    const base = { iconType: draftIconType, iconColor: draftIconColor };
    if (draftIconType === 'lawnicon') return { ...base, ...draftLawnicon };
    return { ...base, iconValue: draftIconType === 'image' ? imageDraft.read() : draftMaterialIcon };
  }

  function updateDialogPreview() {
    const tempLink = {
      name: linkNameInput.value.trim() || 'A',
      url: linkUrlInput.value.trim() || 'https://example.com',
      ...currentIconDraft(),
    };
    const needsIcon = tempLink.iconType === 'lawnicon' && !hasLawnicon(tempLink);
    dialogSaveBtn.disabled = needsIcon || pendingIconReader !== null;
    lawniconHint.hidden = !needsIcon;
    AuraLinkIcons.update(dialogIconPreview, previewLink, tempLink, buildLinkIconContent, 'preview-img');
    previewLink = tempLink;
  }

  function setIconTypeTab(type) {
    if (type !== draftIconType) cancelIconRead();
    draftIconType = type;
    iconTypeTabs.forEach((t) => t.classList.toggle('is-active', t.dataset.iconType === type));
    if (iconColorPicker) iconColorPicker.hidden = type !== 'material' && type !== 'lawnicon';
    panelMaterial.hidden = type !== 'material';
    if (panelLawnicon) panelLawnicon.hidden = type !== 'lawnicon';
    panelImage.hidden = type !== 'image';
    panelFavicon.hidden = type !== 'favicon';
    if (type === 'lawnicon') {
      const session = linkDialogSession;
      ensureLawniconsLoaded().then((data) => {
        if (session !== linkDialogSession || draftIconType !== 'lawnicon') return;
        if (data) renderLawniconPicker();
        else showLawniconStatus(AuraI18n.t('lawniconLoadFailed', '图标库加载失败，请再次点击 Lawnicons 重试。'));
      });
    }
    updateDialogPreview();
  }

  function openLinkDialog(link = null, trigger = document.activeElement) {
    transferUI.cancelOpening();
    cancelSettingsGesture?.();
    cancelIconRead();
    editingId = link ? link.id : null;
    editingOriginal = link ? structuredClone(link) : null;
    linkDialogTitle.textContent = link
      ? AuraI18n.t('dialogEditTitle', '编辑常用链接')
      : AuraI18n.t('dialogAddTitle', '添加常用链接');
    linkNameInput.value = link ? link.name : '';
    linkUrlInput.value = link ? link.url : '';
    linkPinnedSwitch.checked = link ? Boolean(link.pinned) : true;

    draftIconType = link ? link.iconType : 'material';
    draftIconColor = link?.iconColor || 'primary';
    draftMaterialIcon = link?.iconType === 'material' ? link.iconValue : 'public';
    draftLawnicon = link?.iconType === 'lawnicon' && hasLawnicon(link)
      ? { iconValue: link.iconValue, lawniconDef: link.lawniconDef } : null;
    imageDraft.reset(link?.iconType === 'image' ? link.iconValue : '');
    previewLink = null;
    if (lawniconSearchInput) lawniconSearchInput.value = '';

    colorDots.forEach((d) => d.classList.toggle('is-active', d.dataset.color === draftIconColor));
    setIconTypeTab(draftIconType);
    renderMaterialPicker();

    AuraModal.open(linkDialogScrim, linkNameInput, trigger, () => focusFrontPanel(launcherToggleBtn));
  }

  function closeLinkDialog() {
    linkDialogSession++;
    cancelIconRead();
    if (failedLinkOperation?.type === 'edit' || failedLinkOperation?.type === 'add') {
      failedLinkOperation = null;
    }
    $('linkSaveNotice')?.remove();
    editingId = null;
    editingOriginal = null;
    imageDraft.reset();
    previewLink = null;
    dialogIconPreview.replaceChildren();
    AuraModal.close(linkDialogScrim);
  }

  function invalidateSuggestions() {
    clearTimeout(suggestTimer);
    suggestTimer = null;
    if (suggestAbort) {
      suggestAbort.abort();
      suggestAbort = null;
    }
    hideSuggestions();
  }

  function hideSuggestions() {
    currentSuggestions = [];
    activeSuggestIdx = -1;
    searchSuggestions.hidden = true;
    searchSuggestions.replaceChildren();
  }

  function submitSearch(query) {
    const q = (query || '').trim();
    if (!q) return;
    const engine = ENGINES[state.engine] || ENGINES.google;
    window.location.href = engine.url(q);
  }

  function renderSuggestions(query, list) {
    currentSuggestions = list.slice(0, 7);
    activeSuggestIdx = -1;
    searchSuggestions.replaceChildren();

    if (currentSuggestions.length === 0) {
      searchSuggestions.hidden = true;
      return;
    }

    const qLower = query.toLowerCase();
    currentSuggestions.forEach((item, idx) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'search-suggestion-item';
      row.setAttribute('role', 'option');

      const ripple = document.createElement('md-ripple');
      const icon = document.createElement('md-icon');
      icon.textContent = 'search';

      const textSpan = document.createElement('span');
      textSpan.className = 'search-suggestion-item__text';
      if (item.toLowerCase().startsWith(qLower)) {
        const matchSpan = document.createElement('span');
        matchSpan.className = 'search-suggestion-item__match';
        matchSpan.textContent = item.slice(0, query.length);
        const restNode = document.createTextNode(item.slice(query.length));
        textSpan.append(matchSpan, restNode);
      } else {
        textSpan.textContent = item;
      }

      const fillBtn = document.createElement('span');
      fillBtn.className = 'search-suggestion-item__fill';
      const fillIcon = document.createElement('md-icon');
      fillIcon.textContent = 'north_west';
      fillBtn.appendChild(fillIcon);
      fillBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        searchInput.value = item;
        searchClearBtn.hidden = false;
        searchInput.focus();
        scheduleSuggestions(item);
      });

      row.append(ripple, icon, textSpan, fillBtn);
      row.addEventListener('click', () => submitSearch(item));
      searchSuggestions.appendChild(row);
    });

    searchSuggestions.hidden = false;
  }

  function updateSuggestionSelection() {
    const items = searchSuggestions.querySelectorAll('.search-suggestion-item');
    items.forEach((el, i) => {
      el.classList.toggle('is-selected', i === activeSuggestIdx);
    });
    if (activeSuggestIdx >= 0 && currentSuggestions[activeSuggestIdx]) {
      searchInput.value = currentSuggestions[activeSuggestIdx];
      searchClearBtn.hidden = false;
    }
  }

  async function fetchSuggestions(query) {
    const q = query.trim();
    if (!q || state.searchSuggestionsEnabled === false) {
      hideSuggestions();
      return;
    }
    if (suggestAbort) suggestAbort.abort();
    const controller = new AbortController();
    suggestAbort = controller;
    const requestEngine = state.engine;
    const isCurrent = () => !controller.signal.aborted &&
      state.searchSuggestionsEnabled !== false &&
      requestEngine === state.engine &&
      q === searchInput.value.trim() &&
      !launcherOpen;

    const url = createSuggestionUrl(requestEngine, q, state.language);

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok || res.status === 204) {
        if (isCurrent()) hideSuggestions();
        return;
      }
      const data = await res.json();
      const list = Array.isArray(data?.[1]) ? data[1].filter((s) => typeof s === 'string' && s.trim()) : [];
      if (isCurrent()) renderSuggestions(q, list);
    } catch {
      if (isCurrent()) hideSuggestions();
    } finally {
      if (suggestAbort === controller) suggestAbort = null;
    }
  }

  function scheduleSuggestions(query) {
    clearTimeout(suggestTimer);
    if (state.searchSuggestionsEnabled === false || !query.trim()) {
      invalidateSuggestions();
      return;
    }
    suggestTimer = setTimeout(() => {
      suggestTimer = null;
      void fetchSuggestions(query);
    }, 130);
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
      loadIcons: ensureLawniconsLoaded,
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

  function bindEvents() {
    bindSettingsTransfer();
    engineBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyEngine(btn.dataset.engine);
        searchInput.focus();
        if (searchInput.value.trim()) scheduleSuggestions(searchInput.value);
      });
    });

    logoStage.addEventListener('click', () => {
      applyEngine(state.engine === 'google' ? 'bing' : 'google');
      searchInput.focus();
      if (searchInput.value.trim()) scheduleSuggestions(searchInput.value);
    });

    searchInput.addEventListener('input', () => {
      searchClearBtn.hidden = searchInput.value.length === 0;
      scheduleSuggestions(searchInput.value);
    });
    searchInput.addEventListener('focus', () => {
      if (state.searchSuggestionsEnabled !== false && searchInput.value.trim() && currentSuggestions.length === 0) {
        scheduleSuggestions(searchInput.value);
      }
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape' && (!searchSuggestions.hidden || suggestAbort || suggestTimer !== null)) {
        e.stopPropagation();
        invalidateSuggestions();
        return;
      }
      if (searchSuggestions.hidden || currentSuggestions.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        activeSuggestIdx = (activeSuggestIdx + 1) % currentSuggestions.length;
        updateSuggestionSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        activeSuggestIdx = activeSuggestIdx <= 0 ? currentSuggestions.length - 1 : activeSuggestIdx - 1;
        updateSuggestionSelection();
      }
    });

    searchClearBtn.addEventListener('click', () => {
      searchInput.value = '';
      searchClearBtn.hidden = true;
      invalidateSuggestions();
      searchInput.focus();
    });

    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      submitSearch(searchInput.value);
    });

    document.addEventListener('click', (e) => {
      if ((!searchSuggestions.hidden || suggestAbort || suggestTimer !== null) && !e.target.closest('.search-hero')) {
        invalidateSuggestions();
      }
    });

    launcherToggleBtn.addEventListener('click', () => toggleLauncher(undefined, { keepCalendar: launcherOpen }));
    launcherScrim.addEventListener('click', () => toggleLauncher(false));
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
    settingsCloseBtn.addEventListener('click', closeSettingsWindow);
    if (settingsBackBtn) {
      settingsBackBtn.addEventListener('click', () => {
        settingsWindow.dataset.settingsView = 'nav';
        settingsBackBtn.hidden = true;
        Array.from(settingsNavItems).find(btn => btn.dataset.settingsNav === activeSettingsPage)?.focus();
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

    customAccentPicker.addEventListener('input', () => {
      state.customAccent = customAccentPicker.value;
      state.monetEnabled = false;
      clearMonetPalette();
      applyAppearance(false);
      void persistSettings(['customAccent', 'monetEnabled']);
    });

    monetSwitch.addEventListener('change', async () => {
      state.monetEnabled = monetSwitch.checked;
      if (!state.monetEnabled) {
        state.customAccent = '';
        applyAppearance(false);
        void persistSettings(['monetEnabled', 'customAccent']);
        clearMonetPalette();
      } else {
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

    dockPositionPills.forEach((p) => {
      p.addEventListener('click', () => {
        state.dockPosition = p.dataset.dockPosition;
        rootEl.setAttribute('data-dock-position', state.dockPosition);
        void persistSettings(['dockPosition']);
        syncSettingsUI(false, new Set(['dockPosition']));
        AuraInfoShelf.updateDockPush();
      });
    });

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
        invalidateSuggestions();
      } else if (searchInput.value.trim()) {
        scheduleSuggestions(searchInput.value);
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
        invalidateSuggestions();
        void persistSettings(['language']);
        void refreshLanguage().catch(reportSettingsError);
      });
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
      closeContextMenu();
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

    iconTypeTabs.forEach((tab) => {
      tab.addEventListener('click', () => setIconTypeTab(tab.dataset.iconType));
    });

    if (lawniconSearchInput) {
      let lawniconDebounce = null;
      // This filter lives inside the shortcut form. Keep Enter local to the filter.
      lawniconSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
      });
      lawniconSearchInput.addEventListener('input', () => {
        clearTimeout(lawniconDebounce);
        lawniconDebounce = setTimeout(() => renderLawniconPicker(), 70);
      });
    }

    if (lawniconGrid) {
      lawniconGrid.addEventListener('scroll', () => {
        if (lawniconGrid.scrollTop + lawniconGrid.clientHeight >= lawniconGrid.scrollHeight - 80) {
          appendLawniconBatch();
        }
      }, { passive: true });
    }

    colorDots.forEach((dot) => {
      dot.addEventListener('click', () => {
        draftIconColor = dot.dataset.color;
        colorDots.forEach((d) => d.classList.toggle('is-active', d === dot));
        updateDialogPreview();
      });
    });

    linkNameInput.addEventListener('input', updateDialogPreview);
    linkUrlInput.addEventListener('input', updateDialogPreview);
    linkIconUrlInput.addEventListener('paste', (event) => {
      const value = event.clipboardData?.getData('text/plain').trim();
      if (!/^data:image\//i.test(value)) return;
      event.preventDefault();
      cancelIconRead();
      imageDraft.reset(value);
      updateDialogPreview();
    });
    linkIconUrlInput.addEventListener('input', () => {
      cancelIconRead();
      imageDraft.input();
      updateDialogPreview();
    });

    linkIconFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      e.target.value = ''; // Allow selecting the same file again after a failed read.
      if (!file || linkDialogScrim.hidden || draftIconType !== 'image') return;
      cancelIconRead();
      const session = linkDialogSession;
      const reader = new FileReader();
      pendingIconReader = reader;
      dialogSaveBtn.disabled = true;
      const finish = (value) => {
        if (session !== linkDialogSession || reader !== pendingIconReader || draftIconType !== 'image') return;
        pendingIconReader = null;
        if (value) imageDraft.reset(value);
        iconReadError.hidden = Boolean(value);
        updateDialogPreview();
      };
      reader.onload = () => finish(reader.result);
      reader.onerror = reader.onabort = () => finish(null);
      try {
        reader.readAsDataURL(file);
      } catch {
        finish(null);
      }
    });

    dialogCancelBtn.addEventListener('click', closeLinkDialog);
    linkDialogScrim.addEventListener('click', (e) => {
      if (e.target === linkDialogScrim) closeLinkDialog();
    });

    linkForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (linkSubmitting || pendingIconReader) return;
      const name = linkNameInput.value.trim();
      const url = normalizeUrl(linkUrlInput.value);
      if (!name || !url) return;
      const icon = currentIconDraft();
      if (icon.iconType === 'image' && icon.iconValue && !AuraTransfer.validImage(icon.iconValue)) {
        linkIconUrlInput.setCustomValidity(AuraI18n.t('transferBadIcon'));
        linkIconUrlInput.reportValidity();
        return;
      }
      if (icon.iconType === 'lawnicon' && !hasLawnicon(icon)) return;

      const payload = {
        id: editingId || `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        url,
        pinned: linkPinnedSwitch.checked,
        ...icon,
      };
      const operation = editingId
        ? { type: 'edit', id: editingId, expected: structuredClone(editingOriginal), link: payload }
        : { type: 'add', link: payload };
      linkSubmitting = true;
      const saved = await commitLink(operation);
      linkSubmitting = false;
      if (saved) closeLinkDialog();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      // Escape follows the same order as painting, including reactivated panels.
      const front = panelOrder.at(-1);
      if (!linkDialogScrim.hidden) closeLinkDialog();
      else if (!itemContextMenu.hidden) closeContextMenu();
      else if (front === shelfRoot) {
        AuraInfoShelf.closePopover();
        focusFrontPanel();
      } else if (front === launcherSheet) toggleLauncher(false, { keepCalendar: true });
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
    const lang = detectBrowserLangForOnboarding();
    let dict = {};
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL(`lang/${lang}.json`)
        : `lang/${lang}.json`;
      const res = await fetch(url);
      if (res.ok) dict = await res.json();
    } catch {}
    const pick = (k, fb) => dict[k] || AuraI18n.t(k, fb);
    if (onboardingTitle) onboardingTitle.textContent = pick('onboardingTitle', '欢迎使用 Aura Tab');
    if (onboardingSubtitle) onboardingSubtitle.textContent = pick('onboardingSubtitle', '在开始之前，请确认本扩展程序为提供新标签页功能所需的权限说明：');
    if (onboardingPermStorage) onboardingPermStorage.textContent = pick('onboardingPermStorage', '本地存储（storage）：保存您的快捷方式、主题配色、壁纸与偏好备份。');
    if (onboardingPermTabs) onboardingPermTabs.textContent = pick('onboardingPermTabs', '标签页管理（tabs）：检测后台正在播放的媒体标签页，支持媒体栏控制与跳转。');
    if (onboardingPermScripting) onboardingPermScripting.textContent = pick('onboardingPermScripting', '媒体同步脚本（scripting）：仅在媒体控制或歌词同步时读取网页播放状态。');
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
    const fonts = $('webFonts');
    document.head.append(fonts.content);
    fonts.remove();
  }

  async function init() {
    try {
      const started = globalThis.performance?.now();
      state = await settingsController.load();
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
