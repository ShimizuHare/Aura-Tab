// Tone-based color mapping for manual accent palettes.
// Input/output are opaque sRGB HEX values; target lightness is OKLCH L [0, 1].
const AuraToneScale = (() => {
  const { fromHex, toHex, maxChroma } = AuraColorSpace;
  const ramp = (value, low, high) => {
    const x = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return x * x * (3 - 2 * x);
  };

  function toneAt(source, target) {
    if (target === source.l) return null;
    if (target <= 0 || target >= 1 || source.c === 0) return toHex(target, 0, source.h);
    const distance = target - source.l;
    const strength = source.c ** 2 / (source.c ** 2 + 0.019 ** 2);
    const radians = Math.PI / 180;
    const lobe = (center, width) => Math.exp(width * (Math.cos((source.h - center) * radians) - 1));
    const shadow = Math.max(0, -distance) ** 1.5;
    const highlight = Math.max(0, distance) ** 1.5;
    const hue = source.h - strength * (shadow * (49 * lobe(96, 8) + 49 * lobe(15, 7))
      + highlight * 18 * lobe(267, 4));
    const arch = value => 4 * value * (1 - value);
    const archRatio = (arch(target) + 0.065) / (arch(source.l) + 0.065);
    const spread = 1 - Math.exp(-((distance / 0.072) ** 2));
    const confidence = 1 - spread * Math.exp(-((source.l / 0.145) ** 2));
    const gain = archRatio ** (0.42 + 0.49 * strength);
    const wanted = source.c * (gain <= 1 ? gain : 1 + 1.9 * Math.tanh((gain - 1) / 1.9)) * confidence;
    const low = maxChroma(target, hue);
    const knee = 0.33 * (1 - Math.exp(-((distance / 0.135) ** 2)));
    const start = low * (1 - knee);
    const chroma = wanted <= start ? wanted : start + low * knee
      * (-Math.expm1(-(wanted - start) / Math.max(low * knee, 1e-9)));
    return toHex(target, chroma, hue);
  }

  function tone(seed, target) {
    const source = fromHex(seed);
    return target === source.l ? seed.toUpperCase() : toneAt(source, target);
  }

  function vivid(seed, target) {
    const source = fromHex(seed);
    if (target === source.l) return seed.toUpperCase();
    const color = toneAt(source, target);
    if (!source.c) return color;
    const boost = Math.min(0.035, source.c * 0.55) * ramp(source.l, 0.54, 0.84);
    if (!boost) return color;
    const output = fromHex(color);
    return toHex(output.l, output.c + boost, output.h);
  }

  return { tone, vivid, maxChroma };
})();