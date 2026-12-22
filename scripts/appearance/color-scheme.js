// Pure, synchronous sRGB role generation for startup, live themes and editor previews.
// Material-inspired role pairs; these are OKLCH lightness values, not HCT tones.
const AuraColorScheme = (() => {
  const { fromHex, toHex, contrast, ink } = AuraColorSpace;
  const prefix = '--md-sys-color-';
  const ramp = (value, low, high) => {
    const x = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return x * x * (3 - 2 * x);
  };

  // Small amounts of the accent in surface tones replace the preset's blue cast.
  // Keep the dark foundation quieter than the saturated selected states above it.
  function surfaces(roles, dark, c, hue) {
    const neutral = Math.min(c * 0.32, dark ? 0.022 : 0.010);
    const tone = (level, strength = 1) => toHex(level, neutral * strength, hue);
    roles[prefix + 'surface'] = dark ? tone(0.19) : tone(0.987, 0.55);
    const levels = dark ? [0.16, 0.22, 0.25, 0.29, 0.33] : [0.998, 0.982, 0.972, 0.948, 0.924];
    const names = ['-lowest', '-low', '', '-high', '-highest'];
    levels.forEach((level, i) => {
      roles[prefix + 'surface-container' + names[i]] = tone(level, 0.5 + i * 0.15);
    });
    roles[prefix + 'on-surface'] = tone(dark ? 0.93 : 0.235);
    roles[prefix + 'on-surface-variant'] = tone(dark ? 0.81 : 0.405, 1.4);
    roles[prefix + 'outline'] = tone(dark ? 0.70 : 0.575, 1.5);
  }

  const toneAt = (seed, target) => AuraToneScale.tone(seed, target);
  const vividTone = (seed, target) => AuraToneScale.vivid(seed, target);

  // Light manual fills share a continuous lift. Hues with more sRGB headroom
  // at L=.86 (e.g. yellow and green) can stay luminous without washing out.
  function daylightContainers(seed, { l, c, h }) {
    const { maxChroma } = AuraToneScale;
    const bright = ramp(l, 0.76, 0.91) * ramp(c, 0.004, 0.034);
    const wide = bright ? bright * ramp(maxChroma(0.86, h), 0.09, 0.17) : 0;
    // Near white even subtle tints need a lighter base. Blend the two
    // contributions without driving the total lift past one.
    const pale = ramp(l, 0.928, 0.98);
    const lift = wide + (1 - wide) * pale;
    const saturation = lift && c ? Math.min(1, c / Math.max(maxChroma(l, h), 1e-6)) : 0;

    function fill(level, softness = 1) {
      const vivid = vividTone(seed, level);
      // When primary and a container meet, vary chroma gently instead of
      // dropping the entire fill to a darker step at a contrast threshold.
      const near = 1 - ramp(Math.abs(level - l), 0, 0.030);
      if (!lift && !near) return vivid;
      const tone = fromHex(vivid);
      // At high lightness use the unrounded source hue: a one-byte round trip
      // can otherwise move bright yellows across the steep sRGB boundary.
      const hue = tone.h + ((h - tone.h + 540) % 360 - 180) * lift;
      // Blend relative and absolute chroma; near white the seed may be
      // at the gamut edge despite containing barely any color.
      const limit = lift ? maxChroma(level, hue) : 0;
      const relative = Math.min(c * 3.5, c + 0.075, limit * saturation);
      const blended = tone.c + (relative - tone.c) * lift * 0.5;
      const chroma = blended * (1 - lift * (1 - softness));
      return toHex(level, chroma + (c * 0.8 - chroma) * near, hue);
    }
    return {
      primary: fill(0.86 + 0.065 * lift),
      secondary: fill(0.925 + 0.035 * lift, 0.76),
      tertiary: fill(0.78 + 0.08 * lift),
    };
  }

  function darkPrimaryContainer(seed, lightness) {
    // Use the unrounded seed, not a contrast cutoff between two 8-bit fills.
    // Lift the usual .425 tone toward .455 without leaving the vivid curve.
    const base = 0.425;
    const proximity = 1 - ramp(Math.abs(lightness - base), 0.008, 0.058);
    const target = base + 0.030 * proximity;
    const fill = vividTone(seed, target);

    // Where the lifted curve crosses the seed, ease chroma instead of taking
    // another lightness step. Neutral grays stay neutral.
    const overlap = 1 - ramp(Math.abs(lightness - target), 0, 0.025);
    if (!overlap) return fill;
    const { l, c, h } = fromHex(fill);
    return toHex(l, c * (1 - 0.15 * overlap), h);
  }

  // The sampler compares both final primaries without building unrelated roles.
  const monetChroma = c => Math.min(c, 0.19);
  function monetPrimary({ l, c, h }, dark) {
    return toHex((dark ? 0.80 : 0.49) + (l - 0.5) * 0.12, monetChroma(c), h);
  }

  function accentProfile(seed, dark, monet) {
    const source = fromHex(seed);
    const { l, c, h } = source;
    // A manual accent is an exact fill. Only wallpaper themes normalize it.
    const primary = monet ? monetPrimary(source, dark) : seed.toLowerCase();
    // Boost soft but chromatic accents, never neutral grays or wallpaper themes.
    // Near white the available chroma shrinks. Distinguish a tinted white
    // from a one-byte channel difference before carrying its hue into dark UI.
    const tint = Math.max(ramp(c, 0.004, 0.038),
      ramp(c, 0.003, 0.013) * ramp(c / Math.max(1 - l, 0.01), 0.16, 0.45));
    const pastel = monet ? 0 : ramp(l, 0.68, 0.90) * tint * (1 - ramp(c, 0.08, 0.16));
    // Cool pale reds slightly towards rose as they darken, rather than brown.
    const rose = pastel * (1 - ramp(Math.abs((h + 162) % 360 - 180), 8, 42));

    // Colors against the page are independent of on-fill text. A little extra
    // chroma helps a pale seed stay recognizable at mid tones; never impose a floor.
    const baseChroma = Math.min(0.18, c + Math.min(c * 0.65, Math.max(0, 0.11 - c) * 0.42));
    const accentChroma = Math.min(0.18, baseChroma + pastel * 0.076);
    const accentHue = h - rose * (dark ? 13 : 6);
    return { seed, source, dark, monet, primary, pastel, rose, baseChroma, accentChroma, accentHue };
  }

  function onFill(fill, hue, chroma) {
    // Test the rounded colors, moving from tinted text toward black or white.
    const endpoint = ink(fill);
    for (const distance of [0.23, 0.17, 0.10, 0.04]) {
      const level = endpoint === '#ffffff' ? 1 - distance * 0.35 : distance;
      const text = toHex(level, Math.min(chroma * 0.6, 0.065), hue);
      if (contrast(fill, text) >= 4.5) return text;
    }
    return endpoint;
  }

  function addPair(roles, role, fill, hue, chroma) {
    roles[prefix + role] = fill;
    roles[prefix + 'on-' + role] = onFill(fill, hue, chroma);
  }

  function containers(roles, { seed, source, dark, monet, pastel, rose }) {
    const { l, c, h } = source;
    // Containers are fills, not foregrounds on top of primary. Preserve the
    // pastel's lightness instead of forcing a luminance ratio between swatches.
    const daylight = !dark && !monet ? daylightContainers(seed, source) : null;
    const containerHue = h - (dark ? 17 : 4) * rose;
    const containerChroma = Math.min(!monet && dark ? 0.14 : 0.105, c * 0.84 + pastel * (dark ? 0.085 : Math.max(0.026, 0.055 - c * 0.84)));
    const level = dark ? 0.37 + 0.06 * pastel : 0.90 - 0.007 * pastel;
    const container = monet ? toHex(level, containerChroma, containerHue)
      : dark ? darkPrimaryContainer(seed, l) : daylight.primary;
    addPair(roles, 'primary-container', container, containerHue, containerChroma);
    const secondaryHue = h - (dark ? 20 : 7) * rose;
    const tertiaryHue = h + 45 - (dark ? 86 : 80) * rose;
    const secondaryChroma = Math.min(!monet && dark ? 0.075 : 0.05, c * 0.36 + pastel * (dark ? 0.048 : 0.018));
    const tertiaryChroma = Math.min(!monet && dark ? 0.105 : 0.085, c * 0.55 + pastel * (dark ? 0.065 : 0.040));
    const secondary = monet
      ? toHex(dark ? 0.30 + pastel * 0.026 : 0.945, secondaryChroma, secondaryHue)
      : daylight?.secondary ?? vividTone(seed, 0.34);
    const tertiary = monet
      ? toHex(dark ? 0.42 + pastel * 0.065 : 0.855, tertiaryChroma, tertiaryHue)
      : daylight?.tertiary ?? vividTone(seed, 0.515);
    addPair(roles, 'secondary-container', secondary, secondaryHue, secondaryChroma);
    addPair(roles, 'tertiary-container', tertiary, tertiaryHue, tertiaryChroma);
  }

  function controlColors(profile, surface, surfaceContrast) {
    const { seed, dark, monet, primary, pastel, rose, baseChroma, accentChroma, accentHue } = profile;

    // The search only selects lightness. Its caller chooses how to sample color.
    function againstSurface(start, minimum, sample) {
      for (let step = 0; step <= 6; step++) {
        const color = sample(dark ? start + step * 0.015 : start - step * 0.015);
        if (surfaceContrast(color) >= minimum) return color;
      }
      return ink(surface);
    }

    const sampleControl = monet
      ? level => toHex(level, accentChroma, accentHue)
      : level => vividTone(seed, level);
    const control = againstSurface(dark ? 0.735 + pastel * 0.045 : 0.60, 3, sampleControl);
    const outline = againstSurface(dark ? 0.70 + pastel * 0.04 : 0.575 + pastel * 0.017, 3, sampleControl);
    const primaryContrast = surfaceContrast(primary);
    let text = primary;
    if (primaryContrast < 4.5) {
      const inkChroma = Math.min(0.18, baseChroma + pastel * 0.054);
      // Preserve the manual vivid path when the two final chromas coincide.
      const useVividInk = !monet && inkChroma === accentChroma;
      const sampleInk = useVividInk ? sampleControl : level => toHex(level, inkChroma, accentHue - rose * 4);
      text = againstSurface(dark ? 0.75 : 0.50, 4.5, sampleInk);
    }
    return { text, control, outline, edge: primaryContrast < 3 ? outline : 'transparent' };
  }

  function sliderColors({ dark, pastel, baseChroma, accentChroma, accentHue }, surfaceContrast) {
    // The thumb conveys the value. Check it against both track segments;
    // the longer filled segment need not be as dark as the thumb.
    const track = toHex(dark ? 0.51 + pastel * 0.06 : 0.72 + pastel * 0.08,
      Math.min(0.17, baseChroma + pastel * (dark ? 0.10 : 0.055)), accentHue);
    let thumb;
    for (let i = 0; i <= 12; i++) {
      thumb = toHex(dark ? 0.91 + i * 0.02 : 0.505 - i * 0.02, accentChroma, accentHue);
      if (contrast(thumb, track) >= 3 && surfaceContrast(thumb) >= 3) break;
    }
    return { track, thumb };
  }

  function scheme(seed, dark, monet = false) {
    const profile = accentProfile(seed, dark, monet);
    const { source: { c, h }, primary, rose } = profile;
    const roles = {};
    if (!monet) surfaces(roles, dark, c, h - (dark ? 30 : 17) * rose);
    addPair(roles, 'primary', primary, h, monet ? monetChroma(c) : c);
    containers(roles, profile);

    const reference = dark ? '#333741' : '#e0e4ec';
    const surface = roles[prefix + 'surface-container-highest'] || reference;
    const surfaceContrast = color => Math.min(contrast(color, surface), contrast(color, reference));
    const { text, control, outline, edge } = controlColors(profile, surface, surfaceContrast);
    roles['--aura-accent-ink'] = text;
    roles['--aura-accent-control'] = control;
    roles['--aura-accent-outline'] = outline;
    roles['--aura-accent-edge'] = edge;
    if (!monet) {
      const { track, thumb } = sliderColors(profile, surfaceContrast);
      roles['--aura-accent-track'] = track;
      roles['--aura-accent-thumb'] = thumb;
      roles['--aura-selected-edge'] = outline;
    }
    return roles;
  }
  return { scheme, monetPrimary };
})();