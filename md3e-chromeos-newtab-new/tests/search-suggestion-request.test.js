const test = require('node:test');
const assert = require('node:assert/strict');
const { createSuggestionUrl } = require('../scripts/search-suggestion-request.js');

test('adds Google language and country parameters for each supported UI locale', () => {
  const cases = [
    ['zh-CN', 'zh-CN', 'CN'],
    ['zh-TW', 'zh-TW', 'TW'],
    ['ja', 'ja', 'JP'],
    ['en', 'en', 'US'],
  ];

  for (const [locale, hl, gl] of cases) {
    const url = new URL(createSuggestionUrl('google', 'test query', locale));
    assert.equal(url.origin, 'https://suggestqueries.google.com');
    assert.equal(url.pathname, '/complete/search');
    assert.equal(url.searchParams.get('client'), 'firefox');
    assert.equal(url.searchParams.get('q'), 'test query');
    assert.equal(url.searchParams.get('hl'), hl);
    assert.equal(url.searchParams.get('gl'), gl);
  }
});

test('adds Bing market parameter while keeping existing OpenSearch endpoint', () => {
  const cases = [
    ['zh-CN', 'zh-CN'],
    ['zh-TW', 'zh-TW'],
    ['ja', 'ja-JP'],
    ['en', 'en-US'],
  ];

  for (const [locale, market] of cases) {
    const url = new URL(createSuggestionUrl('bing', 'test query', locale));
    assert.equal(url.origin, 'https://api.bing.com');
    assert.equal(url.pathname, '/osjson.aspx');
    assert.equal(url.searchParams.get('query'), 'test query');
    assert.equal(url.searchParams.get('mkt'), market);
  }
});

test('falls back to the existing default locale mapping for unknown languages', () => {
  const google = new URL(createSuggestionUrl('google', 'x', 'unknown'));
  const bing = new URL(createSuggestionUrl('bing', 'x', 'unknown'));
  assert.equal(google.searchParams.get('hl'), 'zh-CN');
  assert.equal(google.searchParams.get('gl'), 'CN');
  assert.equal(bing.searchParams.get('mkt'), 'zh-CN');
});
