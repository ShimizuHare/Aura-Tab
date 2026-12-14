const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'calendar-holidays.js'), 'utf8');

function createCalendar({ fetchImpl, stored = {} } = {}) {
  const data = { ...stored };
  const calls = [];
  const storage = {
    get(keys, callback) {
      const result = {};
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        if (Object.hasOwn(data, key)) result[key] = data[key];
      }
      callback(result);
    },
    set(values, callback) {
      Object.assign(data, values);
      callback?.();
    },
  };
  const sandbox = {
    Date,
    Intl,
    Promise,
    Map,
    Set,
    Object,
    Array,
    String,
    Number,
    Math,
    JSON,
    TextDecoder: class {
      decode(buffer) { return new TextDecoder('utf-8').decode(buffer); }
    },
    TextEncoder,
    fetch: async (...args) => {
      calls.push(args);
      if (!fetchImpl) throw new Error('network unavailable');
      return fetchImpl(...args);
    },
    chrome: { storage: { local: storage } },
    setTimeout,
    clearTimeout,
    console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'calendar-holidays.js' });
  const calendar = vm.runInContext('AuraCalendarData', sandbox);
  return { calendar, data, calls };
}

const apiResponse = {
  code: 0,
  holiday: {
    '01-01': { holiday: true, name: '元旦' },
    '01-02': { holiday: false, name: '元旦后补班' },
    '01-03': null,
  },
};

test('loads annual API data and maps rest/work dates into calendar status', async () => {
  const { calendar, calls } = createCalendar({ fetchImpl: async () => ({ ok: true, json: async () => apiResponse }) });

  await calendar.loadYear(2027);

  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /2027\/$/);
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 1), { calShowCnHolidays: true }).holidayStatus, 'rest');
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 2), { calShowCnHolidays: true }).holidayStatus, 'work');
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 3), { calShowCnHolidays: true }).holidayStatus, null);
});

test('uses a fresh persisted year cache without a network request', async () => {
  const key = 'aura_cn_holiday_cache_v1';
  const stored = {
    [key]: {
      2027: { fetchedAt: Date.now(), days: { '2027-01-01': 'rest', '2027-01-02': 'work' } },
    },
  };
  const { calendar, calls } = createCalendar({ stored, fetchImpl: async () => ({ ok: true, json: async () => apiResponse }) });

  const result = await calendar.loadYear(2027);

  assert.equal(result.status, 'cached');
  assert.equal(calls.length, 0);
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 1), { calShowCnHolidays: true }).holidayStatus, 'rest');
});

test('retains stale cached dates when the API is unavailable', async () => {
  const key = 'aura_cn_holiday_cache_v1';
  const stored = {
    [key]: {
      2027: { fetchedAt: 1, days: { '2027-01-01': 'rest', '2027-01-02': 'work' } },
    },
  };
  const { calendar } = createCalendar({ stored, fetchImpl: async () => { throw new Error('offline'); } });

  const result = await calendar.loadYear(2027);

  assert.equal(result.status, 'cached');
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 1), { calShowCnHolidays: true }).holidayStatus, 'rest');
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 2), { calShowCnHolidays: true }).holidayStatus, 'work');
});

test('keeps valid stale dates when the API temporarily returns an empty year', async () => {
  const key = 'aura_cn_holiday_cache_v1';
  const stored = {
    [key]: {
      2027: { fetchedAt: 1, days: { '2027-01-01': 'rest' }, status: 'available' },
    },
  };
  const { calendar } = createCalendar({ stored, fetchImpl: async () => ({ ok: true, json: async () => ({ code: 0, holiday: {} }) }) });

  const result = await calendar.loadYear(2027);

  assert.equal(result.status, 'cached');
  assert.equal(calendar.getDayInfo(new Date(2027, 0, 1), { calShowCnHolidays: true }).holidayStatus, 'rest');
});

const solarTermSlugs = [
  'xiaohan', 'dahan', 'lichun', 'yushui', 'jingzhe', 'chunfen',
  'qingming', 'guyu', 'lixia', 'xiaoman', 'mangzhong', 'xiazhi',
  'xiaoshu', 'dashu', 'liqiu', 'chushu', 'bailu', 'qiufen',
  'hanlu', 'shuangjiang', 'lidong', 'xiaoxue', 'daxue', 'dongzhi',
];

function makeSolarTermsResponse(year, overrides = {}) {
  return {
    meta: { generator: 'koyomidays.com', license: 'CC BY 4.0' },
    year,
    items: solarTermSlugs.map((term_slug, index) => ({
      term_slug,
      longitude: (285 + index * 15) % 360,
      utc_iso: `${year}-01-01T00:00:00Z`,
      jst_iso: `${year}-01-01T09:00:00+09:00`,
      cst_iso: `${year}-01-${String(index + 1).padStart(2, '0')}T08:00:00+08:00`,
      ...overrides[term_slug],
    })),
  };
}

function solarTermDays(dataset) {
  return Object.fromEntries(dataset.items.map((item) => [item.cst_iso.slice(0, 10), solarTermNamesBySlug[item.term_slug]]));
}

const solarTermNamesBySlug = Object.fromEntries(solarTermSlugs.map((slug, index) => [
  slug,
  ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'][index],
]));

test('loads Koyomi static solar-term JSON and marks the China Standard Time date', async () => {
  const dataset = makeSolarTermsResponse(2026, {
    mangzhong: { utc_iso: '2026-06-05T15:48:20Z', cst_iso: '2026-06-05T23:48:20+08:00' },
  });
  const { calendar, calls } = createCalendar({ fetchImpl: async () => ({ ok: true, json: async () => dataset }) });

  const result = await calendar.loadSolarTermsYear(2026);

  assert.equal(result.status, 'available');
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /koyomidays\.com\/data\/solar-terms-2026\.json$/);
  assert.equal(calendar.getDayInfo(new Date(2026, 5, 5), { calShowSolarTerms: true }).primaryTag, '芒种');
  assert.equal(calendar.getDayInfo(new Date(2026, 5, 6), { calShowSolarTerms: true }).primaryTag, '');
});

test('reuses cached Koyomi solar terms without a network request', async () => {
  const key = 'aura_solar_terms_cache_v1';
  const stored = {
    [key]: {
      2026: {
        fetchedAt: Date.now(),
        status: 'available',
        days: solarTermDays(makeSolarTermsResponse(2026, {
          mangzhong: { utc_iso: '2026-06-05T15:48:20Z', cst_iso: '2026-06-05T23:48:20+08:00' },
        })),
      },
    },
  };
  const { calendar, calls } = createCalendar({ stored, fetchImpl: async () => ({ ok: true, json: async () => makeSolarTermsResponse(2026) }) });

  const result = await calendar.loadSolarTermsYear(2026);

  assert.equal(result.status, 'cached');
  assert.equal(calls.length, 0);
  assert.equal(calendar.getDayInfo(new Date(2026, 5, 5), { calShowSolarTerms: true }).primaryTag, '芒种');
});

test('retains cached Koyomi solar terms when the static JSON host is unavailable', async () => {
  const key = 'aura_solar_terms_cache_v1';
  const stored = {
    [key]: {
      2026: {
        fetchedAt: 1,
        status: 'available',
        days: solarTermDays(makeSolarTermsResponse(2026, {
          mangzhong: { utc_iso: '2026-06-05T15:48:20Z', cst_iso: '2026-06-05T23:48:20+08:00' },
        })),
      },
    },
  };
  const { calendar } = createCalendar({ stored, fetchImpl: async () => { throw new Error('offline'); } });

  const result = await calendar.loadSolarTermsYear(2026);

  assert.equal(result.status, 'cached');
  assert.equal(calendar.getDayInfo(new Date(2026, 5, 5), { calShowSolarTerms: true }).primaryTag, '芒种');
});

test('does not mark solar terms when the requested year is outside the data source coverage', async () => {
  const { calendar } = createCalendar({ fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) });

  const result = await calendar.loadSolarTermsYear(2040);

  assert.equal(result.status, 'unavailable');
  assert.equal(calendar.getDayInfo(new Date(2040, 5, 5), { calShowSolarTerms: true }).primaryTag, '');
});

test('rejects incomplete solar-term JSON instead of caching a partial year', async () => {
  const response = makeSolarTermsResponse(2026);
  response.items = response.items.slice(0, 23);
  const { calendar } = createCalendar({ fetchImpl: async () => ({ ok: true, json: async () => response }) });

  const result = await calendar.loadSolarTermsYear(2026);

  assert.equal(result.status, 'unavailable');
  assert.equal(calendar.getDayInfo(new Date(2026, 5, 5), { calShowSolarTerms: true }).primaryTag, '');
});

const officialJapanCsv = [
  '国民の祝日・休日月日,国民の祝日・休日名称',
  '2026/1/1,元日',
  '2026/1/12,成人の日',
  '2026/2/11,建国記念の日',
  '2026/2/23,天皇誕生日',
  '2026/3/20,春分の日',
  '2026/4/29,昭和の日',
  '2026/5/3,憲法記念日',
  '2026/5/4,みどりの日',
  '2026/5/5,こどもの日',
  '2026/5/6,休日',
  '2026/7/20,海の日',
  '2026/8/11,山の日',
  '2026/9/21,敬老の日',
  '2026/9/22,休日',
  '2026/9/23,秋分の日',
  '2026/10/12,スポーツの日',
  '2026/11/3,文化の日',
  '2026/11/23,勤労感謝の日',
  '2027/1/1,元日',
  '2027/1/11,成人の日',
  '2027/2/11,建国記念の日',
  '2027/2/23,天皇誕生日',
  '2027/3/21,春分の日',
  '2027/3/22,休日',
  '2027/4/29,昭和の日',
  '2027/5/3,憲法記念日',
  '2027/5/4,みどりの日',
  '2027/5/5,こどもの日',
  '2027/7/19,海の日',
  '2027/8/11,山の日',
  '2027/9/20,敬老の日',
  '2027/9/23,秋分の日',
  '2027/10/11,スポーツの日',
  '2027/11/3,文化の日',
  '2027/11/23,勤労感謝の日',
].join(String.fromCharCode(10));

function makeCsvResponse(csv = officialJapanCsv) {
  const bytes = new TextEncoder().encode(csv);
  return { ok: true, arrayBuffer: async () => bytes.buffer };
}

test('uses the Cabinet Office CSV for sandwich holidays and official substitute labels', async () => {
  const { calendar, calls } = createCalendar({ fetchImpl: async () => makeCsvResponse() });

  const result = await calendar.loadJapanHolidaysYear(2026);

  assert.equal(result.status, 'available');
  assert.equal(calls.length, 1);
  assert.ok(calls[0][0].includes('syukujitsu.csv'));
  assert.equal(calendar.getDayInfo(new Date(2026, 8, 22), { calShowJpHolidays: true }).primaryTag, '休日');
  assert.equal(calendar.getDayInfo(new Date(2026, 4, 6), { calShowJpHolidays: true }).primaryTag, '休日');
  assert.equal(calendar.getDayInfo(new Date(2026, 8, 20), { calShowJpHolidays: true }).primaryTag, '');
});

test('loads Japanese public holiday entries as declared for 2027', async () => {
  const { calendar } = createCalendar({ fetchImpl: async () => makeCsvResponse() });

  await calendar.loadJapanHolidaysYear(2027);

  assert.equal(calendar.getDayInfo(new Date(2027, 2, 22), { calShowJpHolidays: true }).primaryTag, '休日');
  assert.equal(calendar.getDayInfo(new Date(2027, 2, 21), { calShowJpHolidays: true }).primaryTag, '春分の日');
});

test('reuses cached Japanese holiday CSV data without refetching', async () => {
  const key = 'aura_jp_holiday_cache_v1';
  const stored = {
    [key]: {
      fetchedAt: Date.now(),
      years: {
        2026: { '2026-09-22': '休日' },
      },
    },
  };
  const { calendar, calls } = createCalendar({ stored, fetchImpl: async () => makeCsvResponse() });

  const result = await calendar.loadJapanHolidaysYear(2026);

  assert.equal(result.status, 'cached');
  assert.equal(calls.length, 0);
  assert.equal(calendar.getDayInfo(new Date(2026, 8, 22), { calShowJpHolidays: true }).primaryTag, '休日');
});

test('keeps stale Japanese public holidays when the Cabinet Office CSV is unavailable', async () => {
  const key = 'aura_jp_holiday_cache_v1';
  const stored = {
    [key]: {
      fetchedAt: 1,
      years: {
        2026: { '2026-09-22': '休日' },
      },
    },
  };
  const { calendar } = createCalendar({ stored, fetchImpl: async () => { throw new Error('offline'); } });

  const result = await calendar.loadJapanHolidaysYear(2026);

  assert.equal(result.status, 'cached');
  assert.equal(calendar.getDayInfo(new Date(2026, 8, 22), { calShowJpHolidays: true }).primaryTag, '休日');
});

test('leaves years absent from the official CSV unmarked', async () => {
  const { calendar } = createCalendar({ fetchImpl: async () => makeCsvResponse() });

  const result = await calendar.loadJapanHolidaysYear(2040);

  assert.equal(result.status, 'unavailable');
  assert.equal(calendar.getDayInfo(new Date(2040, 8, 22), { calShowJpHolidays: true }).primaryTag, '');
});
