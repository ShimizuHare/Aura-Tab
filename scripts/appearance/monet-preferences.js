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

  function preferred({ colors, key }) {
    if (key) {
      try {
        const choice = localStorage.getItem(key);
        if (colors.includes(choice)) return choice;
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
