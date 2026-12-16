/**
 * Localization helper loading lang/<locale>.json
 */

const AuraI18n = (() => {
  let dict = {};
  let currentLang = 'zh-CN';
  let generation = 0;

  async function load(lang) {
    const valid = ['zh-CN', 'zh-TW', 'ja', 'ja-kanji', 'neko', 'en'].includes(lang) ? lang : 'zh-CN';
    const request = ++generation;
    let next;
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL(`lang/${valid}.json`)
        : `lang/${valid}.json`;
      const res = await fetch(url);
      if (res.ok === false) throw new Error('Language resource unavailable');
      next = await res.json();
    } catch {
      next = {};
    }
    // Publish the language and its dictionary together, including on failure.
    if (request !== generation) return null;
    currentLang = valid;
    dict = next;
    applyToDom();
    return dict;
  }

  function t(key, fallback = '') {
    return dict[key] !== undefined ? dict[key] : (fallback || key);
  }

  function getLang() {
    return currentLang;
  }

  function applyToDom() {
    document.documentElement.lang = currentLang;
    if (dict.pageTitle) document.title = dict.pageTitle;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (dict[k] !== undefined) el.textContent = dict[k];
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const k = el.getAttribute('data-i18n-placeholder');
      if (dict[k] !== undefined) el.setAttribute('placeholder', dict[k]);
    });

    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const k = el.getAttribute('data-i18n-title');
      if (dict[k] !== undefined) el.setAttribute('title', dict[k]);
    });

    const launcherBtn = document.getElementById('launcherToggleBtn');
    if (launcherBtn && dict.launcherTooltip) {
      launcherBtn.setAttribute('data-tooltip', dict.launcherTooltip);
    }
  }

  return { load, t, getLang, applyToDom };
})();
