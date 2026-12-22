// Device-local exceptions only. No source URL, image or history in settings snapshots.
const AuraMonetPreferences = (() => {
  async function sampleKey(pixels) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', pixels);
      const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      return `aura_monet_choice_v1:${id}`;
    } catch {
      // A non-secure preview may not have Web Crypto. Keep ordinary Monet working.
      return null;
    }
  }

  async function sample(src) {
    let key = null;
    const colors = await AuraMonet.extractFromImage(src, pixels => { key = sampleKey(pixels); });
    return { colors, key: await key };
  }

  // Older RGB buckets may have disappeared. Only accept a close match in
  // OKLab (less than half the candidate separation). Never migrate on read.
  function match(colors, choice) {
    if (typeof choice !== 'string' || !/^#[0-9a-f]{6}$/i.test(choice)) return;
    const exact = colors.find(hex => hex.toLowerCase() === choice.toLowerCase());
    if (exact) return exact;
    const old = AuraColorSpace.hexToLab(choice);
    let closest, limit = 0.025;
    for (const hex of colors) {
      const next = AuraColorSpace.hexToLab(hex);
      const distance = Math.hypot(next.l - old.l, next.a - old.a, next.b - old.b);
      if (distance <= limit) { closest = hex; limit = distance; }
    }
    return closest;
  }

  function preferred({ colors, key }) {
    if (key) {
      try {
        return match(colors, localStorage.getItem(key)) ?? colors[0];
      } catch { /* Optional storage may be blocked. */ }
    }
    return colors[0];
  }

  function remember({ colors, key }, choice) {
    if (!key || !colors.includes(choice)) return;
    try {
      if (choice === colors[0]) localStorage.removeItem(key);
      else localStorage.setItem(key, choice);
    } catch { /* The normal settings path still saves the current accent. */ }
  }

  return { sample, preferred, remember };
})();