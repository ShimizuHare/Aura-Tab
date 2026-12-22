// sRGB (D65) ↔ OKLab ↔ OKLCH. Matrices: https://bottosson.github.io/posts/oklab/
// RGB inputs are bytes; L is 0..1, C is absolute, H is in degrees. Round only at output.
const AuraColorSpace = (() => {
  const radians = Math.PI / 180;
  function linear(byte) {
    const x = byte / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  }
  function encoded(x) {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
    return Math.round(255 * Math.max(0, Math.min(1, v))).toString(16).padStart(2, '0');
  }
  function rgbToLab(r, g, b) {
    r = linear(r); g = linear(g); b = linear(b);
    const x = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
    const y = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
    const z = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
    return {
      l: 0.2104542553*x + 0.793617785*y - 0.0040720468*z,
      a: 1.9779984951*x - 2.428592205*y + 0.4505937099*z,
      b: 0.0259040371*x + 0.7827717662*y - 0.808675766*z,
    };
  }
  function toLch({ l, a, b }) {
    const c = Math.hypot(a, b);
    // Suppress matrix roundoff on the achromatic axis, not real near-neutral tints.
    return c < 1e-7 ? { l, c: 0, h: 0 } : { l, c, h: (Math.atan2(b, a) / radians + 360) % 360 };
  }
  function bytes(hex) {
    const n = Number.parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const hexToLab = hex => rgbToLab(...bytes(hex));
  const fromHex = hex => toLch(hexToLab(hex));
  function linearRgb(l, a, b) {
    const x = (l + 0.3963377774*a + 0.2158037573*b) ** 3;
    const y = (l - 0.1055613458*a - 0.0638541728*b) ** 3;
    const z = (l - 0.0894841775*a - 1.291485548*b) ** 3;
    return [4.0767416621*x - 3.3077115913*y + 0.2309699292*z,
      -1.2684380046*x + 2.6097574011*y - 0.3413193965*z,
      -0.0041960863*x - 0.7034186147*y + 1.707614701*z];
  }
  function chromaRay(l, h) {
    const cos = Math.cos(h * radians), sin = Math.sin(h * radians);
    return chroma => linearRgb(l, chroma * cos, chroma * sin);
  }

  function searchChroma(at, high, steps, accepts) {
    let low = 0;
    for (let i = 0; i < steps; i++) {
      const mid = (low + high) / 2;
      if (accepts(at(mid))) low = mid;
      else high = mid;
    }
    return low;
  }

  // Tone construction needs the strict sRGB boundary, not the output tolerance.
  const inGamut = channels => channels.every(v => v >= 0 && v <= 1);
  function maxChroma(l, h) {
    return searchChroma(chromaRay(l, h), 0.4, 20, inGamut);
  }

  // Allow matrix roundoff when encoding. Keep the original 17-step rounding path.
  const inOutputGamut = channels => channels.every(v => v >= -2e-7 && v <= 1.0000002);
  function toHex(l, c, h) {
    if (l <= 0) return '#000000';
    if (l >= 1) return '#ffffff';
    const at = chromaRay(l, h);
    let rgb = at(c);
    if (!inOutputGamut(rgb)) {
      // Preserve hue and lightness instead of clipping each RGB component separately.
      rgb = at(searchChroma(at, Math.min(0.4, c), 17, inOutputGamut));
    }
    return '#' + rgb.map(encoded).join('');
  }
  function luminance(hex) {
    const [r, g, b] = bytes(hex);
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  }
  function contrast(first, second) {
    const x = luminance(first), y = luminance(second);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  function ink(background) {
    return contrast(background, '#ffffff') >= contrast(background, '#000000') ? '#ffffff' : '#000000';
  }
  return { rgbToLab, hexToLab, toLch, fromHex, toHex, maxChroma, contrast, ink };
})();