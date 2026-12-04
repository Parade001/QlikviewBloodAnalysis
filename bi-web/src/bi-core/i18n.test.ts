import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEIJING_TIMEZONE,
  CHICAGO_TIMEZONE,
  formatDateTimeForLocale,
  formatLiveClockForLocale,
  formatScheduleLabelForLocale,
  getLocaleTimeZone,
  getLocaleTimeZoneMeta,
  getLocalizedRoleTitle,
  parseTimestampToDate,
  translateHanaMessage,
} from './i18n';

test('getLocaleTimeZone maps zh -> Asia/Shanghai and en -> America/Chicago', () => {
  assert.equal(getLocaleTimeZone('zh'), BEIJING_TIMEZONE);
  assert.equal(getLocaleTimeZone('en'), CHICAGO_TIMEZONE);
});

test('formatDateTimeForLocale renders exact Beijing time (UTC+8) in zh and Chicago CST (UTC-6) in winter en', () => {
  // 2026-12-03T06:00:00Z -> Beijing 2026-12-03 14:00:00 (UTC+8), Chicago 2026-12-03 00:00:00 CST (UTC-6)
  const winterUtc = '2026-12-03T06:00:00.000Z';
  assert.equal(
    formatDateTimeForLocale(winterUtc, 'zh'),
    '2026-12-03 14:00:00 北京时间 (UTC+8)',
  );
  assert.equal(
    formatDateTimeForLocale(winterUtc, 'en'),
    '2026-12-03 00:00:00 CST (Chicago)',
  );
});

test('formatDateTimeForLocale handles Chicago CDT (UTC-5, 13h offset from Beijing) in summer', () => {
  // 2026-07-03T06:00:00Z -> Beijing 2026-07-03 14:00:00 (UTC+8), Chicago 2026-07-03 01:00:00 CDT (UTC-5)
  const summerUtc = '2026-07-03T06:00:00.000Z';
  assert.equal(
    formatDateTimeForLocale(summerUtc, 'zh'),
    '2026-07-03 14:00:00 北京时间 (UTC+8)',
  );
  assert.equal(
    formatDateTimeForLocale(summerUtc, 'en'),
    '2026-07-03 01:00:00 CDT (Chicago)',
  );
});

test('formatDateTimeForLocale parses SQL/ETL UTC timestamps like "2026-12-02 02:14:08 UTC" and handles date rollover', () => {
  // 2026-12-02 02:14:08 UTC -> Beijing 2026-12-02 10:14:08, Chicago 2026-12-01 20:14:08 CST (previous calendar day)
  const etlStr = '2026-12-02 02:14:08 UTC';
  assert.equal(
    formatDateTimeForLocale(etlStr, 'zh'),
    '2026-12-02 10:14:08 北京时间 (UTC+8)',
  );
  assert.equal(
    formatDateTimeForLocale(etlStr, 'en'),
    '2026-12-01 20:14:08 CST (Chicago)',
  );
});

test('parseTimestampToDate handles null, empty, and invalid timestamps safely', () => {
  assert.equal(parseTimestampToDate(null), null);
  assert.equal(parseTimestampToDate(''), null);
  assert.equal(parseTimestampToDate('not-a-date'), null);
  assert.equal(formatDateTimeForLocale(null, 'zh'), '暂无');
  assert.equal(formatDateTimeForLocale(null, 'en'), 'N/A');
  assert.equal(formatDateTimeForLocale(null, 'en', { fallback: 'No snapshot yet' }), 'No snapshot yet');
});

test('formatLiveClockForLocale exposes timezone id and localized label', () => {
  const sample = new Date('2026-12-03T08:30:45.000Z');
  const zhClock = formatLiveClockForLocale(sample, 'zh');
  assert.equal(zhClock.timeZoneId, 'Asia/Shanghai');
  assert.equal(zhClock.dateTimeText, '2026-12-03 16:30:45');
  assert.equal(zhClock.timeZoneLabel, '北京时间 (UTC+8)');

  const enClock = formatLiveClockForLocale(sample, 'en');
  assert.equal(enClock.timeZoneId, 'America/Chicago');
  assert.equal(enClock.dateTimeText, '2026-12-03 02:30:45');
  assert.equal(enClock.timeZoneLabel, 'Chicago Time (CST)');
});

test('formatScheduleLabelForLocale converts overnight sync schedule between Beijing and Chicago timezones', () => {
  const winterRef = new Date('2026-12-03T12:00:00.000Z');
  const rawLabel = '每日 03:00 低峰单次拉取（近 3 年）';

  assert.equal(
    formatScheduleLabelForLocale('zh', null, rawLabel, winterRef),
    '每日 03:00 北京时间 (UTC+8) 低峰单次拉取（近 3 年）',
  );
  // 03:00 Asia/Shanghai in winter = 13:00 CST (America/Chicago)
  assert.equal(
    formatScheduleLabelForLocale('en', null, rawLabel, winterRef),
    'Daily 13:00 CST (Chicago) off-peak single pull (Last 3 yrs)',
  );

  // Explicit nextScheduledAt ISO timestamp takes precedence
  const nextIso = '2026-12-04T09:00:00.000Z';
  assert.equal(
    formatScheduleLabelForLocale('zh', nextIso, rawLabel, winterRef),
    '每日 17:00 北京时间 (UTC+8) 低峰单次拉取（近 3 年）',
  );
  assert.equal(
    formatScheduleLabelForLocale('en', nextIso, rawLabel, winterRef),
    'Daily 03:00 CST (Chicago) off-peak single pull (Last 3 yrs)',
  );
});

test('getLocaleTimeZoneMeta and role/message translators work for both locales', () => {
  const summer = new Date('2026-07-15T12:00:00.000Z');
  assert.equal(getLocaleTimeZoneMeta('en', summer).shortCode, 'CDT');
  assert.equal(getLocaleTimeZoneMeta('zh', summer).shortCode, 'UTC+8');

  assert.equal(
    getLocalizedRoleTitle({ username: 'exec.finance', roleTitle: '高管 / 财务总监' }, 'en'),
    'Executive / VP Finance',
  );
  assert.equal(
    getLocalizedRoleTitle({ username: 'exec.finance', roleTitle: '高管 / 财务总监' }, 'zh'),
    '高管 / 财务总监',
  );

  const enMsg = translateHanaMessage('HANA_HOST 未配置，当前为镜像预览模式', 'en');
  assert.ok(!/[\u4e00-\u9fff]/.test(enMsg));
});
