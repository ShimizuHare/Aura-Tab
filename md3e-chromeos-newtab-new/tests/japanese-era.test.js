const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'japanese-era.js'), 'utf8');
const context = vm.createContext({ Date, Intl, String, Number, Object, Array });
vm.runInContext(source, context, { filename: 'japanese-era.js' });
const JapaneseEra = vm.runInContext('AuraJapaneseEra', context);

function localDate(year, month, day) {
  return new Date(year, month - 1, day, 12);
}

test('formats the month title in Japanese era only when Japanese language and setting are both enabled', () => {
  const date = localDate(2019, 5, 1);
  assert.equal(JapaneseEra.formatCalendarMonthTitle(date, 'ja', true), '令和元年5月');
  assert.equal(JapaneseEra.formatCalendarMonthTitle(date, 'ja', false), null);
  assert.equal(JapaneseEra.formatCalendarMonthTitle(date, 'zh-CN', true), null);
});

test('formats Japanese era by exact date across the Heisei-to-Reiwa boundary', () => {
  assert.equal(JapaneseEra.formatFullDate(localDate(2019, 4, 30), false), '平成31年4月30日');
  assert.equal(JapaneseEra.formatFullDate(localDate(2019, 5, 1), false), '令和元年5月1日');
});

test('formats era month headings from the supplied day, including a month spanning eras', () => {
  assert.equal(JapaneseEra.formatYearMonth(localDate(1989, 1, 7)), '昭和64年1月');
  assert.equal(JapaneseEra.formatYearMonth(localDate(1989, 1, 8)), '平成元年1月');
});

test('formats Japanese era dates with weekday and numeric style', () => {
  assert.equal(JapaneseEra.formatFullDate(localDate(2026, 12, 13), true), '令和8年12月13日 日曜日');
  assert.equal(JapaneseEra.formatNumericDate(localDate(2019, 5, 1)), '令和元/05/01');
});
