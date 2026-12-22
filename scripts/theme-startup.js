// Synchronous first paint only. The settings backend remains authoritative.
globalThis.AuraThemePreview = (() => {
  const key = 'aura_tab_theme_preview_v1';
  const root = document.documentElement;
  let timeout;
  function reveal() {
    clearTimeout(timeout);
    root.hidden = false;
  }
  function valid(value) {
    return value && ['auto', 'dark', 'light'].includes(value.theme) &&
      ['pixel-blue', 'sage-green', 'terracotta', 'lavender', 'monochrome', 'violet-iris', 'ochre-amber'].includes(value.seed) &&
      typeof value.customAccent === 'string' && /^(?:#[0-9a-f]{6})?$/i.test(value.customAccent);
  }
  function remember({ theme, seed, customAccent, monetEnabled }) {
    const preview = { theme, seed, customAccent };
    if (monetEnabled && customAccent) preview.monetEnabled = true;
    if (!valid(preview)) return;
    try {
      const next = JSON.stringify(preview);
      if (localStorage.getItem(key) !== next) localStorage.setItem(key, next);
    } catch { /* Preview storage is optional. */ }
  }
  let preview;
  try { preview = JSON.parse(localStorage.getItem(key)); } catch { /* cold start */ }
  if (valid(preview)) {
    root.setAttribute('data-theme', preview.theme);
    root.setAttribute('data-seed', preview.seed);
    if (preview.customAccent) AuraMonet.applyCustomHex(preview.customAccent, preview.theme, preview.monetEnabled === true);
  } else {
    // Avoid painting the blue defaults on first launch after an upgrade.
    root.hidden = true;
    timeout = setTimeout(reveal, 1500);
  }
  return { remember, reveal };
})();
