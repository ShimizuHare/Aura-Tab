/* Shared persisted state defaults for the Aura Tab page and worker. */
const STORAGE_KEY = 'aura_tab_state_v3';

const DEFAULT_LINKS = [
  { id: 'link-gmail', name: 'Gmail', url: 'https://mail.google.com', pinned: true, iconType: 'material', iconValue: 'mail', iconColor: 'coral' },
  { id: 'link-youtube', name: 'YouTube', url: 'https://www.youtube.com', pinned: true, iconType: 'material', iconValue: 'play_circle', iconColor: 'coral' },
  { id: 'link-github', name: 'GitHub', url: 'https://github.com', pinned: true, iconType: 'material', iconValue: 'code', iconColor: 'primary' },
  { id: 'link-drive', name: 'Drive', url: 'https://drive.google.com', pinned: true, iconType: 'material', iconValue: 'cloud', iconColor: 'blue' },
  { id: 'link-bilibili', name: 'Bilibili', url: 'https://www.bilibili.com', pinned: false, iconType: 'material', iconValue: 'live_tv', iconColor: 'violet' },
  { id: 'link-notion', name: 'Notion', url: 'https://www.notion.so', pinned: false, iconType: 'material', iconValue: 'edit_note', iconColor: 'secondary' },
  { id: 'link-maps', name: 'Maps', url: 'https://maps.google.com', pinned: false, iconType: 'material', iconValue: 'map', iconColor: 'green' },
  { id: 'link-translate', name: 'Translate', url: 'https://translate.google.com', pinned: false, iconType: 'material', iconValue: 'translate', iconColor: 'amber' },
];

const DEFAULT_STATE = {
  engine: 'google', theme: 'auto', seed: 'pixel-blue', customAccent: '', monetEnabled: false,
  logoSize: 46, shortcutIconSize: 26, pageScale: 100, glassBlur: 28, glassOpacity: 78,
  drag3dTilt: true, dragParallax: true, dragEffectIntensity: 1.0,
  musicSpectrum: false, searchSuggestionsEnabled: true, spectrumOpacity: 42,
  spectrumRadius: 8, mediaShowLyrics: true, mediaShelfShowLyrics: true,
  mediaShelfWidth: 230, shelfPushDock: true, cursorTheme: 'auto', cursorSize: 32,
  cursorPhysics: true, linkTarget: 'self',
  dockPosition: 'center', dockMode: 'pill', launcherMode: 'window',
  gestureTrackpadLauncher: true, shortcutSlashSearch: true, showNotesInLauncher: true,
  a11yReduceMotion: false, a11yReduceMotionLevel: 50,
  a11yHighContrast: false, a11yBoldText: false,
  wallpaperType: 'none', wallpaperUrl: '',
  wallpaperWebp: true,
  customFontEnabled: false, customFontFamily: '', customFontWeight: 400,
  bingWallpaperUrl: '', bingWallpaperTitle: '', bingWallpaperDate: '', animeWallpaperUrl: '',
  wallpaperBlur: 0, wallpaperDim: 16, timeFormat: '24h', showSeconds: false,
  calendarJapaneseEra: false, dateFormat: 'compact', calShowCnFestivals: true,
  calShowCnHolidays: true, calShowSolarTerms: true, calShowJpHolidays: false,
  onboardingAccepted: false,
  calendarUseGoogleIframe: false,
  expGoogleKeep: false,
  expDebugOnboarding: false,
  mediaShelfShowPrev: false,
  mediaShelfShowPlay: false,
  mediaShelfShowNext: false,
  language: 'zh-CN', links: DEFAULT_LINKS,
};

// An import can restore the same image. Reject older async wallpaper results
// inside the writer queue even before the requesting page receives the event.
function filterImportedWallpaper(current, { patch, expectedImportRevision }) {
  if ((expectedImportRevision ?? 0) === (current._auraImportRevision || 0)) return patch;
  const safe = { ...patch };
  for (const key of ['wallpaperType', 'wallpaperUrl', 'animeWallpaperUrl', 'bingWallpaperUrl', 'bingWallpaperDate', 'bingWallpaperTitle']) delete safe[key];
  return safe;
}
