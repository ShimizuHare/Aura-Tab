/**
 * MD3E Monet Color Engine & Wallpaper Palette Extractor
 */

const AuraMonet = (() => {
  let active = null;
  let systemTheme;
  const queryTheme = () => globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)');

  function hexToHsl(hex) {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function scheme(hex, themeMode, monet = false) {
    const dark = themeMode === 'dark' || (themeMode === 'auto' && !!(systemTheme ?? queryTheme())?.matches);
    return AuraColorScheme.scheme(hex, dark, monet);
  }

  function paint() {
    const { hex, mode, monet } = active;
    const colors = scheme(hex, mode, monet);
    const style = document.documentElement.style;
    // Monet owns fewer roles than a manual theme. Release overrides left by
    // the previous scheme, even when both modes use the same input HEX.
    for (const key of active.keys) if (!(key in colors)) style.removeProperty(key);
    for (const [key, value] of Object.entries(colors)) style.setProperty(key, value);
    active.keys = Object.keys(colors);
  }

  function applyCustomHex(hex, mode, monet = false) {
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return clearCustom();
    if (mode === 'auto' && !systemTheme) {
      systemTheme = queryTheme();
      systemTheme?.addEventListener?.('change', () => {
        if (active?.mode === 'auto') paint();
      });
    }
    active = { hex, mode, monet, keys: active?.keys || [] };
    paint();
  }

  function clearCustom() {
    if (!active) return;
    const style = document.documentElement.style;
    for (const key of active.keys) style.removeProperty(key);
    active = null;
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function readSample(drawable) {
    const canvas = document.createElement('canvas');
    const size = 48;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(drawable, 0, 0, size, size);
    return ctx.getImageData(0, 0, size, size).data;
  }

  async function extractFromImage(src, onSample) {
    if (!src) return [];
    let pixels = await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try { resolve(readSample(img)); }
        catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });

    // Only failed reads warrant a second decode. Ranking errors never refetch.
    if (pixels === null) {
      try {
        const res = await fetch(src);
        const bmp = await createImageBitmap(await res.blob());
        try { pixels = readSample(bmp); }
        finally { bmp.close?.(); }
      } catch { return []; }
    }
    let colors;
    try { colors = AuraMonetPalette.extract(pixels); }
    catch { return []; }
    // A single surviving color may still have a legacy preference to clear.
    if (colors.length) onSample?.(pixels);
    return colors;
  }

  return { applyCustomHex, clearCustom, extractFromImage, scheme, rgbToHex, hexToHsl };
})();