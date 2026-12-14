/**
 * MD3E Monet Color Engine & Wallpaper Palette Extractor
 */

const AuraMonet = (() => {
  const DYNAMIC_PROPS = [
    '--md-sys-color-primary',
    '--md-sys-color-on-primary',
    '--md-sys-color-primary-container',
    '--md-sys-color-on-primary-container',
    '--md-sys-color-secondary-container',
    '--md-sys-color-on-secondary-container',
    '--md-sys-color-tertiary-container',
    '--md-sys-color-on-tertiary-container',
  ];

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

  function hsl(h, s, l) {
    return `hsl(${((h % 360) + 360) % 360}, ${Math.max(0, Math.min(100, s))}%, ${Math.max(0, Math.min(100, l))}%)`;
  }

  function isDarkActive(themeMode) {
    if (themeMode === 'dark') return true;
    if (themeMode === 'light') return false;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function applyCustomHex(hex, themeMode) {
    if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
      clearCustom();
      return;
    }
    const { h, s } = hexToHsl(hex);
    const sat = Math.max(28, Math.min(82, s));
    const dark = isDarkActive(themeMode);
    const root = document.documentElement.style;

    if (dark) {
      root.setProperty('--md-sys-color-primary', hsl(h, sat, 78));
      root.setProperty('--md-sys-color-on-primary', hsl(h, sat, 18));
      root.setProperty('--md-sys-color-primary-container', hsl(h, Math.min(sat, 64), 30));
      root.setProperty('--md-sys-color-on-primary-container', hsl(h, sat, 90));
      root.setProperty('--md-sys-color-secondary-container', hsl(h, Math.max(18, sat * 0.45), 28));
      root.setProperty('--md-sys-color-on-secondary-container', hsl(h, Math.max(20, sat * 0.5), 88));
      root.setProperty('--md-sys-color-tertiary-container', hsl(h + 45, Math.max(24, sat * 0.55), 30));
      root.setProperty('--md-sys-color-on-tertiary-container', hsl(h + 45, sat * 0.7, 90));
    } else {
      root.setProperty('--md-sys-color-primary', hsl(h, sat, 42));
      root.setProperty('--md-sys-color-on-primary', '#ffffff');
      root.setProperty('--md-sys-color-primary-container', hsl(h, Math.min(sat + 8, 90), 89));
      root.setProperty('--md-sys-color-on-primary-container', hsl(h, sat, 15));
      root.setProperty('--md-sys-color-secondary-container', hsl(h, Math.max(16, sat * 0.4), 88));
      root.setProperty('--md-sys-color-on-secondary-container', hsl(h, Math.max(20, sat * 0.45), 16));
      root.setProperty('--md-sys-color-tertiary-container', hsl(h + 45, Math.max(22, sat * 0.55), 89));
      root.setProperty('--md-sys-color-on-tertiary-container', hsl(h + 45, sat * 0.7, 16));
    }
  }

  function clearCustom() {
    const root = document.documentElement.style;
    DYNAMIC_PROPS.forEach((p) => root.removeProperty(p));
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function extractFromDrawable(drawable) {
    const canvas = document.createElement('canvas');
    const size = 48;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(drawable, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = (max + min) / 510;
      if (lum < 0.12 || lum > 0.92) continue;

      const qr = Math.round(r / 24) * 24;
      const qg = Math.round(g / 24) * 24;
      const qb = Math.round(b / 24) * 24;
      const key = `${qr},${qg},${qb}`;
      const weight = 1 + sat * 3.5;
      const prev = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };
      prev.r += r;
      prev.g += g;
      prev.b += b;
      prev.count += 1;
      prev.score += weight;
      buckets.set(key, prev);
    }

    return [...buckets.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((c) => rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count));
  }

  // Extract vibrant/dominant hex colors from an image URL or Data URL
  async function extractFromImage(src) {
    if (!src) return [];
    const fromImg = await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const size = 48;
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, size, size);
          const { data } = ctx.getImageData(0, 0, size, size);

          const buckets = new Map();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (max + min) / 510;
            if (lum < 0.12 || lum > 0.92) continue;

            const qr = Math.round(r / 24) * 24;
            const qg = Math.round(g / 24) * 24;
            const qb = Math.round(b / 24) * 24;
            const key = `${qr},${qg},${qb}`;
            const weight = 1 + sat * 3.5;
            const prev = buckets.get(key) || { r: 0, g: 0, b: 0, count: 0, score: 0 };
            prev.r += r;
            prev.g += g;
            prev.b += b;
            prev.count += 1;
            prev.score += weight;
            buckets.set(key, prev);
          }

          const sorted = [...buckets.values()]
            .sort((a, b) => b.score - a.score)
            .slice(0, 5)
            .map((c) => rgbToHex(c.r / c.count, c.g / c.count, c.b / c.count));

          resolve(sorted);
        } catch {
          resolve([]);
        }
      };
      img.onerror = () => resolve([]);
      img.src = src;
    });

    if (fromImg.length > 0) return fromImg;

    // Fallback via extension fetch() to bypass image CORS tainting
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const colors = extractFromDrawable(bmp);
      bmp.close?.();
      return colors;
    } catch {
      return [];
    }
  }

  return { applyCustomHex, clearCustom, extractFromImage };
})();
