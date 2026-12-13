/**
 * Calendar Holidays & Solar Terms Provider
 * Supports:
 * 1. 24 Solar Terms (二十四节气)
 * 2. Mainland China Festivals (中国大陆节日，含公历与农历)
 * 3. Mainland China Official Holidays & Compensatory Workdays (放假与调休)
 * 4. Japanese National Holidays (国民の祝日 + 振替休日)
 */

const AuraCalendarData = (() => {
  // Solar-term date data source: Koyomi Days (CC BY 4.0),
  // https://koyomidays.com/en/open-data/ and https://koyomidays.com/data/solar-terms-<year>.json
  const SOLAR_TERM_NAMES = Object.freeze({
    xiaohan: '小寒', dahan: '大寒', lichun: '立春', yushui: '雨水',
    jingzhe: '惊蛰', chunfen: '春分', qingming: '清明', guyu: '谷雨',
    lixia: '立夏', xiaoman: '小满', mangzhong: '芒种', xiazhi: '夏至',
    xiaoshu: '小暑', dashu: '大暑', liqiu: '立秋', chushu: '处暑',
    bailu: '白露', qiufen: '秋分', hanlu: '寒露', shuangjiang: '霜降',
    lidong: '立冬', xiaoxue: '小雪', daxue: '大雪', dongzhi: '冬至',
  });
  const SOLAR_TERM_DATA_START_YEAR = 2020;
  const SOLAR_TERM_DATA_END_YEAR = 2035;
  const SOLAR_TERM_DATA_URL = 'https://koyomidays.com/data/solar-terms-';
  const SOLAR_TERM_CACHE_KEY = 'aura_solar_terms_cache_v1';
  const SOLAR_TERM_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
  const SOLAR_TERM_EMPTY_TTL = 6 * 60 * 60 * 1000;
  const SOLAR_TERM_TIMEOUT = 8000;
  const solarTermYears = new Map();
  const solarTermInflight = new Map();
  const solarTermRetryAfter = new Map();
  const solarTermHydratedFromStorage = new Set();
  let solarTermCachePromise = null;
  let solarTermPersistQueue = Promise.resolve();

  function normalizeSolarTermResponse(year, data) {
    if (
      !data || data.year !== year ||
      data.meta?.generator !== 'koyomidays.com' ||
      data.meta?.license !== 'CC BY 4.0' ||
      !Array.isArray(data.items) || data.items.length !== 24
    ) return null;

    const days = {};
    const seenTerms = new Set();
    for (const item of data.items) {
      const name = SOLAR_TERM_NAMES[item?.term_slug];
      if (!name || seenTerms.has(item.term_slug) || typeof item.cst_iso !== 'string') return null;
      const match = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?\+08:00$/.exec(item.cst_iso);
      if (!match || Number(match[1]) !== year || !Number.isFinite(Date.parse(item.cst_iso))) return null;
      const month = Number(match[2]);
      const day = Number(match[3]);
      const civilDate = new Date(Date.UTC(year, month - 1, day));
      if (civilDate.getUTCMonth() !== month - 1 || civilDate.getUTCDate() !== day) return null;
      const dateKey = `${year}-${match[2]}-${match[3]}`;
      if (days[dateKey]) return null;
      days[dateKey] = name;
      seenTerms.add(item.term_slug);
    }

    return seenTerms.size === 24 ? days : null;
  }

  function loadSolarTermCache() {
    if (solarTermCachePromise) return solarTermCachePromise;
    solarTermCachePromise = (async () => {
      const cached = await storageGet(SOLAR_TERM_CACHE_KEY);
      if (!cached || typeof cached !== 'object') return;
      for (const [yearText, entry] of Object.entries(cached)) {
        const year = Number(yearText);
        if (
          !Number.isInteger(year) || year < SOLAR_TERM_DATA_START_YEAR || year > SOLAR_TERM_DATA_END_YEAR ||
          !entry || !entry.days || typeof entry.days !== 'object'
        ) continue;
        const validDays = {};
        for (const [date, name] of Object.entries(entry.days)) {
          if (
            new RegExp(`^${year}-\\d{2}-\\d{2}$`).test(date) &&
            Object.values(SOLAR_TERM_NAMES).includes(name)
          ) validDays[date] = name;
        }
        if (Object.keys(validDays).length === 24 || entry.status === 'unavailable') {
          solarTermYears.set(year, {
            fetchedAt: Number(entry.fetchedAt) || 0,
            days: validDays,
            status: entry.status || 'available',
          });
          solarTermHydratedFromStorage.add(year);
        }
      }
    })().catch(() => {});
    return solarTermCachePromise;
  }

  function persistSolarTermCache() {
    const snapshot = {};
    for (const [year, entry] of solarTermYears) snapshot[year] = entry;
    solarTermPersistQueue = solarTermPersistQueue.then(() => storageSet(SOLAR_TERM_CACHE_KEY, snapshot));
    return solarTermPersistQueue;
  }

  function getSolarTerm(year, month, day) {
    const entry = solarTermYears.get(year);
    if (!entry) return null;
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return entry.days[date] || null;
  }

  async function loadSolarTermsYear(year, { force = false } = {}) {
    const numericYear = Number(year);
    if (
      !Number.isInteger(numericYear) ||
      numericYear < SOLAR_TERM_DATA_START_YEAR ||
      numericYear > SOLAR_TERM_DATA_END_YEAR
    ) return { status: 'unavailable', year: numericYear, updated: false };

    await loadSolarTermCache();
    const cached = solarTermYears.get(numericYear);
    const hydrated = solarTermHydratedFromStorage.delete(numericYear);
    const ttl = cached?.status === 'unavailable' ? SOLAR_TERM_EMPTY_TTL : SOLAR_TERM_CACHE_TTL;
    if (!force && cached && Date.now() - cached.fetchedAt < ttl) {
      return { status: cached.status === 'unavailable' ? 'unavailable' : 'cached', year: numericYear, updated: hydrated };
    }
    if (solarTermInflight.has(numericYear)) return solarTermInflight.get(numericYear);
    if (!force && Date.now() < (solarTermRetryAfter.get(numericYear) || 0)) {
      return { status: cached ? 'cached' : 'unavailable', year: numericYear, updated: hydrated };
    }

    const request = (async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), SOLAR_TERM_TIMEOUT) : null;
      try {
        const response = await fetch(`${SOLAR_TERM_DATA_URL}${numericYear}.json`, controller ? { signal: controller.signal } : {});
        if (!response.ok) throw new Error(`Solar-term dataset HTTP ${response.status}`);
        const data = await response.json();
        const days = normalizeSolarTermResponse(numericYear, data);
        if (!days) throw new Error('Invalid Koyomi solar-term dataset');
        solarTermYears.set(numericYear, { fetchedAt: Date.now(), days, status: 'available' });
        await persistSolarTermCache();
        solarTermRetryAfter.delete(numericYear);
        return { status: 'available', year: numericYear, updated: true };
      } catch {
        solarTermRetryAfter.set(numericYear, Date.now() + 5 * 60 * 1000);
        if (cached) return { status: 'cached', year: numericYear, updated: hydrated };
        return { status: 'unavailable', year: numericYear, updated: hydrated };
      } finally {
        if (timeout !== null) clearTimeout(timeout);
        solarTermInflight.delete(numericYear);
      }
    })();
    solarTermInflight.set(numericYear, request);
    return request;
  }

  // Lunar helper using Chrome's built-in ICU Chinese Calendar
  const lunarFmt = new Intl.DateTimeFormat('en-US-u-ca-chinese', {
    month: 'numeric',
    day: 'numeric',
  });

  function getLunarMD(date) {
    try {
      const parts = lunarFmt.formatToParts(date);
      const mPart = parts.find((p) => p.type === 'month')?.value || '';
      const dPart = parts.find((p) => p.type === 'day')?.value || '';
      const isLeap = mPart.includes('bis');
      const m = parseInt(mPart, 10);
      const d = parseInt(dPart, 10);
      return { m, d, isLeap };
    } catch {
      return { m: 0, d: 0, isLeap: false };
    }
  }

  const CN_GREGORIAN = {
    '1-1': '元旦',
    '2-14': '情人节',
    '3-8': '妇女节',
    '3-12': '植树节',
    '5-1': '劳动节',
    '5-4': '青年节',
    '6-1': '儿童节',
    '7-1': '建党节',
    '8-1': '建军节',
    '9-10': '教师节',
    '10-1': '国庆节',
  };

  const CN_LUNAR = {
    '1-1': '春节',
    '1-15': '元宵节',
    '5-5': '端午节',
    '7-7': '七夕节',
    '7-15': '中元节',
    '8-15': '中秋节',
    '9-9': '重阳节',
    '12-8': '腊八节',
  };

  function getCnFestival(date) {
    const m = date.getMonth() + 1;
    const d = date.getDate();
    const gKey = `${m}-${d}`;
    if (CN_GREGORIAN[gKey]) return CN_GREGORIAN[gKey];

    const lunar = getLunarMD(date);
    if (!lunar.isLeap) {
      const lKey = `${lunar.m}-${lunar.d}`;
      if (CN_LUNAR[lKey]) return CN_LUNAR[lKey];
      // Check Chuxi (day before Lunar 1-1)
      const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
      const tLunar = getLunarMD(tomorrow);
      if (!tLunar.isLeap && tLunar.m === 1 && tLunar.d === 1) return '除夕';
    }
    return null;
  }

  const CN_HOLIDAY_API = 'https://timor.tech/api/holiday/year/';
  const CN_HOLIDAY_CACHE_KEY = 'aura_cn_holiday_cache_v1';
  const CN_HOLIDAY_CACHE_TTL = 24 * 60 * 60 * 1000;
  const CN_HOLIDAY_EMPTY_TTL = 6 * 60 * 60 * 1000;
  const CN_HOLIDAY_TIMEOUT = 8000;
  const cnHolidayYears = new Map();
  const cnHolidayInflight = new Map();
  const cnHolidayRetryAfter = new Map();
  const cnHolidayHydratedFromStorage = new Set();
  let cnHolidayCachePromise = null;
  let cnHolidayPersistQueue = Promise.resolve();

  function normalizeHolidayResponse(year, data) {
    if (!data || data.code !== 0 || !data.holiday || typeof data.holiday !== 'object' || Array.isArray(data.holiday)) {
      return null;
    }

    const days = {};
    for (const [monthDay, item] of Object.entries(data.holiday)) {
      const match = /^(\d{2})-(\d{2})$/.exec(monthDay);
      if (!match || !item || typeof item.holiday !== 'boolean') continue;
      const month = Number(match[1]);
      const day = Number(match[2]);
      const date = new Date(year, month - 1, day);
      if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) continue;
      days[`${year}-${monthDay}`] = item.holiday ? 'rest' : 'work';
    }
    return Object.keys(days).length ? days : {};
  }

  function storageGet(key) {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (result) => {
          if (chrome.runtime?.lastError) resolve(null);
          else resolve(result?.[key] || null);
        });
      });
    }
    try {
      return Promise.resolve(JSON.parse(localStorage.getItem(key) || 'null'));
    } catch {
      return Promise.resolve(null);
    }
  }

  function storageSet(key, value) {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => resolve(!chrome.runtime?.lastError));
      });
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  function loadCnHolidayCache() {
    if (cnHolidayCachePromise) return cnHolidayCachePromise;
    cnHolidayCachePromise = (async () => {
      const cached = await storageGet(CN_HOLIDAY_CACHE_KEY);
      if (!cached || typeof cached !== 'object') return;
      for (const [yearText, entry] of Object.entries(cached)) {
        const year = Number(yearText);
        if (!Number.isInteger(year) || !entry || !entry.days || typeof entry.days !== 'object') continue;
        const validDays = {};
        for (const [date, status] of Object.entries(entry.days)) {
          if (new RegExp(`^${year}-\\d{2}-\\d{2}$`).test(date) && (status === 'rest' || status === 'work')) {
            validDays[date] = status;
          }
        }
        if (Object.keys(validDays).length || entry.status === 'unavailable') {
          cnHolidayYears.set(year, { fetchedAt: Number(entry.fetchedAt) || 0, days: validDays, status: entry.status || 'available' });
          cnHolidayHydratedFromStorage.add(year);
        }
      }
    })().catch(() => {});
    return cnHolidayCachePromise;
  }

  function persistCnHolidayCache() {
    const snapshot = {};
    for (const [year, entry] of cnHolidayYears) snapshot[year] = entry;
    cnHolidayPersistQueue = cnHolidayPersistQueue.then(() => storageSet(CN_HOLIDAY_CACHE_KEY, snapshot));
    return cnHolidayPersistQueue;
  }

  function getCnHolidayStatus(year, month, day) {
    const entry = cnHolidayYears.get(year);
    if (!entry) return null;
    const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return entry.days[key] || null;
  }

  async function loadYear(year, { force = false } = {}) {
    const numericYear = Number(year);
    if (!Number.isInteger(numericYear) || numericYear < 1900 || numericYear > 2200) {
      return { status: 'unavailable', year: numericYear };
    }

    await loadCnHolidayCache();
    const cached = cnHolidayYears.get(numericYear);
    const hydrated = cnHolidayHydratedFromStorage.delete(numericYear);
    const ttl = cached?.status === 'unavailable' ? CN_HOLIDAY_EMPTY_TTL : CN_HOLIDAY_CACHE_TTL;
    if (!force && cached && Date.now() - cached.fetchedAt < ttl) {
      return { status: cached.status === 'unavailable' ? 'unavailable' : 'cached', year: numericYear, updated: hydrated };
    }
    if (cnHolidayInflight.has(numericYear)) return cnHolidayInflight.get(numericYear);
    if (!force && Date.now() < (cnHolidayRetryAfter.get(numericYear) || 0)) {
      return { status: cached ? 'cached' : 'unavailable', year: numericYear, updated: hydrated };
    }

    const request = (async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), CN_HOLIDAY_TIMEOUT) : null;
      try {
        const response = await fetch(`${CN_HOLIDAY_API}${numericYear}/`, controller ? { signal: controller.signal } : {});
        if (!response.ok) throw new Error(`Holiday API HTTP ${response.status}`);
        const data = await response.json();
        const days = normalizeHolidayResponse(numericYear, data);
        if (days === null) throw new Error('Invalid holiday API response');
        const existing = cnHolidayYears.get(numericYear);
        if (!Object.keys(days).length && existing?.status === 'available' && Object.keys(existing.days).length > 0) {
          cnHolidayRetryAfter.set(numericYear, Date.now() + CN_HOLIDAY_EMPTY_TTL);
          return { status: 'cached', year: numericYear, updated: hydrated };
        }
        const status = Object.keys(days).length ? 'available' : 'unavailable';
        cnHolidayYears.set(numericYear, { fetchedAt: Date.now(), days, status });
        await persistCnHolidayCache();
        cnHolidayRetryAfter.delete(numericYear);
        return { status, year: numericYear, updated: true };
      } catch {
        cnHolidayRetryAfter.set(numericYear, Date.now() + 5 * 60 * 1000);
        if (cached) {
          return { status: 'cached', year: numericYear, updated: hydrated };
        }
        return { status: 'unavailable', year: numericYear, updated: hydrated };
      } finally {
        if (timeout !== null) clearTimeout(timeout);
        cnHolidayInflight.delete(numericYear);
      }
    })();
    cnHolidayInflight.set(numericYear, request);
    return request;
  }

  // Japan's official public-holiday calendar is published by the Cabinet Office as Shift_JIS CSV.
  // Source: https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv
  const JP_HOLIDAY_CSV_URL = 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv';
  const JP_HOLIDAY_CACHE_KEY = 'aura_jp_holiday_cache_v1';
  const JP_HOLIDAY_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
  const JP_HOLIDAY_TIMEOUT = 10000;
  const jpHolidayYears = new Map();
  let jpHolidayCachePromise = null;
  let jpHolidaySourceFetchedAt = 0;
  let jpHolidayHydratedFromStorage = false;
  let jpHolidayCsvInflight = null;
  let jpHolidayPersistQueue = Promise.resolve();

  function parseCsvRow(line) {
    const fields = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === ',' && !quoted) {
        fields.push(field);
        field = '';
      } else {
        field += ch;
      }
    }
    fields.push(field);
    return fields;
  }

  function normalizeJapanHolidayCsv(text) {
    if (typeof text !== 'string') return null;
    const normalizedText = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
    const lines = normalizedText.split(String.fromCharCode(10))
      .map((line) => line.endsWith(String.fromCharCode(13)) ? line.slice(0, -1) : line)
      .filter((line) => line.trim());
    if (lines.length < 10) return null;
    const header = parseCsvRow(lines[0]);
    if (!header[0]?.includes('国民の祝日・休日') || !header[1]?.includes('名称')) return null;

    const years = {};
    let validRows = 0;
    for (const line of lines.slice(1)) {
      const [rawDate, rawName] = parseCsvRow(line);
      const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(rawDate || '');
      const name = (rawName || '').trim();
      if (!match || !name) continue;
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const check = new Date(Date.UTC(year, month - 1, day));
      if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) continue;
      const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (years[year]?.[dateKey]) continue;
      years[year] ||= {};
      years[year][dateKey] = name;
      validRows++;
    }
    return validRows >= 10 ? years : null;
  }

  function loadJapanHolidayCache() {
    if (jpHolidayCachePromise) return jpHolidayCachePromise;
    jpHolidayCachePromise = (async () => {
      const cached = await storageGet(JP_HOLIDAY_CACHE_KEY);
      if (!cached || typeof cached !== 'object' || !cached.years || typeof cached.years !== 'object') return;
      jpHolidaySourceFetchedAt = Number(cached.fetchedAt) || 0;
      jpHolidayHydratedFromStorage = true;
      for (const [yearText, days] of Object.entries(cached.years)) {
        const year = Number(yearText);
        if (!Number.isInteger(year) || !days || typeof days !== 'object') continue;
        const validDays = {};
        for (const [date, name] of Object.entries(days)) {
          if (new RegExp(`^${year}-\\d{2}-\\d{2}$`).test(date) && typeof name === 'string' && name) {
            validDays[date] = name;
          }
        }
        if (Object.keys(validDays).length) jpHolidayYears.set(year, validDays);
      }
    })().catch(() => {});
    return jpHolidayCachePromise;
  }

  function persistJapanHolidayCache() {
    const years = {};
    for (const [year, days] of jpHolidayYears) years[year] = days;
    jpHolidayPersistQueue = jpHolidayPersistQueue.then(() => storageSet(JP_HOLIDAY_CACHE_KEY, {
      fetchedAt: jpHolidaySourceFetchedAt,
      years,
    }));
    return jpHolidayPersistQueue;
  }

  async function fetchJapanHolidayCalendar(force = false) {
    if (!force && jpHolidaySourceFetchedAt && Date.now() - jpHolidaySourceFetchedAt < JP_HOLIDAY_CACHE_TTL) return true;
    if (jpHolidayCsvInflight) return jpHolidayCsvInflight;

    jpHolidayCsvInflight = (async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeout = controller ? setTimeout(() => controller.abort(), JP_HOLIDAY_TIMEOUT) : null;
      try {
        const response = await fetch(JP_HOLIDAY_CSV_URL, controller ? { signal: controller.signal } : {});
        if (!response.ok) throw new Error(`Cabinet Office CSV HTTP ${response.status}`);
        const bytes = await response.arrayBuffer();
        const text = new TextDecoder('shift_jis').decode(bytes);
        const years = normalizeJapanHolidayCsv(text);
        if (!years) throw new Error('Invalid Cabinet Office CSV');
        jpHolidayYears.clear();
        for (const [year, days] of Object.entries(years)) jpHolidayYears.set(Number(year), days);
        jpHolidaySourceFetchedAt = Date.now();
        await persistJapanHolidayCache();
        return true;
      } catch {
        return false;
      } finally {
        if (timeout !== null) clearTimeout(timeout);
        jpHolidayCsvInflight = null;
      }
    })();
    return jpHolidayCsvInflight;
  }

  async function loadJapanHolidaysYear(year, { force = false } = {}) {
    const numericYear = Number(year);
    if (!Number.isInteger(numericYear) || numericYear < 1900 || numericYear > 2200) {
      return { status: 'unavailable', year: numericYear, updated: false };
    }

    await loadJapanHolidayCache();
    const cached = jpHolidayYears.get(numericYear);
    const hydrated = jpHolidayHydratedFromStorage;
    if (!force && jpHolidaySourceFetchedAt && Date.now() - jpHolidaySourceFetchedAt < JP_HOLIDAY_CACHE_TTL) {
      jpHolidayHydratedFromStorage = false;
      return { status: cached ? 'cached' : 'unavailable', year: numericYear, updated: hydrated };
    }

    const fetched = await fetchJapanHolidayCalendar(force);
    const days = jpHolidayYears.get(numericYear);
    if (fetched && days) return { status: 'available', year: numericYear, updated: true };
    if (days) return { status: 'cached', year: numericYear, updated: hydrated };
    return { status: 'unavailable', year: numericYear, updated: hydrated };
  }

  function getJpHoliday(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return jpHolidayYears.get(year)?.[`${year}-${month}-${day}`] || null;
  }

  function getDayInfo(date, opts = {}) {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();

    const tags = [];
    let holidayStatus = null;

    if (opts.calShowCnHolidays) {
      holidayStatus = getCnHolidayStatus(y, m, d);
    }
    if (opts.calShowCnFestivals) {
      const f = getCnFestival(date);
      if (f) tags.push(f);
    }
    if (opts.calShowSolarTerms) {
      const st = getSolarTerm(y, m, d);
      if (st) tags.push(st);
    }
    if (opts.calShowJpHolidays) {
      const jp = getJpHoliday(date);
      if (jp) tags.push(jp);
    }

    return {
      tags,
      primaryTag: tags[0] || '',
      holidayStatus, // 'rest' | 'work' | null
    };
  }

  return { getDayInfo, loadYear, loadSolarTermsYear, loadJapanHolidaysYear };
})();
