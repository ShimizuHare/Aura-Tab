// Best-effort public completion endpoints, not stable documented APIs.
// Their response and availability can change; direct search does not depend on them.
const LOCALE_MARKETS = Object.freeze({
  'zh-CN': Object.freeze({ googleLanguage: 'zh-CN', googleCountry: 'CN', bingMarket: 'zh-CN' }),
  'zh-TW': Object.freeze({ googleLanguage: 'zh-TW', googleCountry: 'TW', bingMarket: 'zh-TW' }),
  ja: Object.freeze({ googleLanguage: 'ja', googleCountry: 'JP', bingMarket: 'ja-JP' }),
  en: Object.freeze({ googleLanguage: 'en', googleCountry: 'US', bingMarket: 'en-US' }),
});

function createSuggestionUrl(engine, query, locale = 'zh-CN') {
  const q = String(query || '').trim();
  const market = LOCALE_MARKETS[locale === 'ja-kanji' ? 'ja' : locale] || LOCALE_MARKETS['zh-CN'];
  const params = new URLSearchParams();

  if (engine === 'bing') {
    params.set('query', q);
    params.set('mkt', market.bingMarket);
    return `https://api.bing.com/osjson.aspx?${params.toString()}`;
  }

  params.set('client', 'firefox');
  params.set('q', q);
  params.set('hl', market.googleLanguage);
  params.set('gl', market.googleCountry);
  return `https://suggestqueries.google.com/complete/search?${params.toString()}`;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createSuggestionUrl, LOCALE_MARKETS };
}
