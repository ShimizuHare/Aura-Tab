/**
 * Japanese imperial-era display formatting.
 * Uses Intl's Japanese calendar for exact per-civil-date era boundaries.
 */
const AuraJapaneseEra = (() => {
  const formatter = new Intl.DateTimeFormat('ja-JP-u-ca-japanese', {
    calendar: 'japanese',
    era: 'long',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Tokyo',
  });

  function getParts(date) {
    // Rebuild from the caller's local civil date so era lookup does not depend on machine timezone.
    const civilDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
    const parts = Object.fromEntries(formatter.formatToParts(civilDate).map(({ type, value }) => [type, value]));
    return {
      era: parts.era || '',
      year: parts.year || '',
      month: Number(parts.month),
      day: Number(parts.day),
      weekday: parts.weekday || '',
    };
  }

  function eraYear(parts) {
    return parts.year === '1' ? '元' : parts.year;
  }

  function formatYearMonth(date) {
    const parts = getParts(date);
    return `${parts.era}${eraYear(parts)}年${parts.month}月`;
  }

  function formatFullDate(date, includeWeekday = false) {
    const parts = getParts(date);
    const base = `${parts.era}${eraYear(parts)}年${parts.month}月${parts.day}日`;
    return includeWeekday ? `${base} ${parts.weekday}` : base;
  }

  function formatNumericDate(date) {
    const parts = getParts(date);
    return `${parts.era}${eraYear(parts)}/${String(parts.month).padStart(2, '0')}/${String(parts.day).padStart(2, '0')}`;
  }

  function formatCalendarMonthTitle(date, lang, enabled) {
    if (enabled && ['ja', 'ja-kanji'].includes(lang)) return formatYearMonth(date);
    return null;
  }

  return { formatYearMonth, formatFullDate, formatNumericDate, formatCalendarMonthTitle };
})();
