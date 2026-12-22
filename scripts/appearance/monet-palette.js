// Pure palette selection on the existing 48 x 48 RGBA sample. No image or DOM work.
const AuraMonetPalette = (() => {
  const { rgbToLab, hexToLab, toLch, toHex } = AuraColorSpace;
  const distance2 = (x, y) => (x.l-y.l)**2 + (x.a-y.a)**2 + (x.b-y.b)**2;

  function pointsFrom(data) {
    const weights = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i+3];
      if (!alpha) continue;
      const key = (data[i] << 16) | (data[i+1] << 8) | data[i+2];
      weights.set(key, (weights.get(key) || 0) + alpha);
    }
    // Canonical order stabilizes both tie breaks and floating point sums.
    return [...weights.keys()].sort((a,b) => a-b).map(key => ({
      ...rgbToLab(key >> 16, (key >> 8) & 255, key & 255), weight: weights.get(key) / 255,
    }));
  }

  function clusters(points) {
    // Weighted farthest-first seeding, with a perceptual stop for flat images.
    const centers = [];
    const nearest = new Float64Array(points.length).fill(Infinity);
    while (centers.length < 12) {
      const last = centers[centers.length - 1];
      let best = 0, next;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (last) nearest[i] = Math.min(nearest[i], distance2(last, p));
        if (nearest[i] < 0.038 ** 2) continue;
        const merit = last ? nearest[i] * Math.sqrt(p.weight) : p.weight;
        if (merit > best) { best = merit; next = p; }
      }
      if (!next) break;
      centers.push({...next});
    }
    // Bounded Lloyd refinement; never reread the canvas or mutate the RGBA bytes.
    for (let pass = 0; pass < 4; pass++) {
      const sums = centers.map(() => ({l:0, a:0, b:0, weight:0}));
      for (const p of points) {
        let at = 0, best = Infinity;
        for (let i = 0; i < centers.length; i++) {
          const d = distance2(p, centers[i]);
          if (d < best) { best = d; at = i; }
        }
        const sum = sums[at];
        sum.weight += p.weight;
        sum.l += p.l * p.weight; sum.a += p.a * p.weight; sum.b += p.b * p.weight;
      }
      let moved = false;
      for (let i = 0; i < sums.length; i++) {
        const p = sums[i];
        if (!p.weight) { centers[i].weight = 0; continue; }
        p.l /= p.weight; p.a /= p.weight; p.b /= p.weight;
        if (distance2(p, centers[i]) > 1e-8) moved = true;
        centers[i] = p;
      }
      if (!moved) break;
    }
    return centers.filter(p => p.weight > 0);
  }

  function theme(item) {
    const source = toLch(item);
    return [false, true].map(dark => hexToLab(AuraColorScheme.monetPrimary(source, dark)));
  }

  function rank(items) {
    // Support follows related colors across shadows and highlights, not just
    // the largest cluster. Saturation has diminishing returns, not a veto.
    for (const p of items) {
      let support = p.weight;
      for (const q of items) {
        if (p === q) continue;
        const delta = (p.a-q.a)**2 + (p.b-q.b)**2 + (0.12 * (p.l-q.l))**2;
        support += 0.75 * q.weight * Math.max(0, 1 - delta / 0.055**2);
      }
      const chroma = 0.60 + 0.80 * p.c / (p.c + 0.035);
      const tone = 0.75 + 0.25 * Math.min(1, p.l / 0.19, (1-p.l) / 0.12);
      // The geometric mean prevents a narrow transitional shade from taking
      // all the credit for a broad family of related colors.
      p.score = Math.sqrt(p.weight * support) * chroma * tone;
    }
    return items.sort((a,b) => b.score - a.score || b.weight - a.weight);
  }

  function extract(data) {
    const points = pointsFrom(data);
    if (!points.length) return [];
    // Relative to visible coverage, not canvas size: a sparse transparent icon
    // can still have a valid palette. Reject isolated resampling specks.
    const total = points.reduce((sum, p) => sum + p.weight, 0);
    const items = [];
    for (const p of clusters(points)) {
      const {l,c,h} = toLch(p);
      if (p.weight < total * 0.005 || (c < 0.004 && l > 0.995)) continue;
      // Compare the swatches that will actually be shown after gamut mapping.
      const hex = toHex(l,c,h);
      const lab = hexToLab(hex);
      items.push({...lab, c: Math.hypot(lab.a, lab.b), weight: p.weight, hex});
    }
    // Letterbox bars should not outweigh the night sky. A genuinely neutral
    // image stays neutral: a tiny colorful outlier alone cannot trigger this.
    const colored = items.reduce((sum, p) => p.c >= 0.015 ? sum + p.weight : sum, 0);
    const pool = colored >= total * 0.10
      ? items.filter(p => p.c >= 0.01 || (p.l > 0.12 && p.l < 0.96)) : items;
    const selected = [];
    for (const item of rank(pool)) {
      if (selected.some(p => distance2(item, p) < 0.055**2)) continue;
      if (item.c < 0.01 && selected.some(p => p.c < 0.01)) continue;
      item.theme = theme(item);
      if (selected.some(p => item.theme.every((color,i) => distance2(color, p.theme[i]) < 0.045**2))) continue;
      selected.push(item);
      if (selected.length === 5) break;
    }
    return selected.map(item => item.hex);
  }
  return { extract };
})();