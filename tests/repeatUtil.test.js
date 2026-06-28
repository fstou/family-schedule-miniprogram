// tests/repeatUtil.test.js
// 重点覆盖：每月重复日期漂移修复（1/31 不应漂移成 3/3）
const { test } = require('node:test');
const assert = require('node:assert');
const repeatUtil = require('../utils/repeatUtil');

function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('daysInMonth 返回各月天数', () => {
  assert.strictEqual(repeatUtil.daysInMonth(2026, 0), 31); // 1月
  assert.strictEqual(repeatUtil.daysInMonth(2026, 1), 28); // 2026年2月（平年）
  assert.strictEqual(repeatUtil.daysInMonth(2024, 1), 29); // 2024年2月（闰年）
  assert.strictEqual(repeatUtil.daysInMonth(2026, 3), 30); // 4月
});

test('advanceDate monthly：1/31 跳过没有31号的2月，落到 3/31', () => {
  const next = repeatUtil.advanceDate(new Date(2026, 0, 31), 'monthly', [], 31);
  assert.strictEqual(ymd(next), '2026-03-31');
});

test('advanceDate monthly：3/31 跳过4月(30天)，落到 5/31', () => {
  const next = repeatUtil.advanceDate(new Date(2026, 2, 31), 'monthly', [], 31);
  assert.strictEqual(ymd(next), '2026-05-31');
});

test('advanceDate monthly：普通15号正常逐月推进', () => {
  const next = repeatUtil.advanceDate(new Date(2026, 0, 15), 'monthly', [], 15);
  assert.strictEqual(ymd(next), '2026-02-15');
});

test('advanceDate monthly：12月跨年到次年1月', () => {
  const next = repeatUtil.advanceDate(new Date(2026, 11, 10), 'monthly', [], 10);
  assert.strictEqual(ymd(next), '2027-01-10');
});

test('advanceDate daily：加一天', () => {
  const next = repeatUtil.advanceDate(new Date(2026, 4, 31), 'daily', []);
  assert.strictEqual(ymd(next), '2026-06-01');
});

test('advanceDate weekly：找到下一个命中的星期几', () => {
  // 2026-05-04 是周一(getDay=1)，repeatDays=[1,3,5] → 下一个是周三 2026-05-06
  const next = repeatUtil.advanceDate(new Date(2026, 4, 4), 'weekly', [1, 3, 5]);
  assert.strictEqual(ymd(next), '2026-05-06');
});

test('expandRepeatingActivity monthly：Jan-Apr 内只展开 1/31 和 3/31（2月、4月无31号被跳过）', () => {
  const activity = { repeatType: 'monthly', startDate: '2026-01-31', endDate: null };
  const instances = repeatUtil.expandRepeatingActivity(activity, '2026-01-01', '2026-04-30');
  assert.deepStrictEqual(instances.map(i => i.instanceDate), ['2026-01-31', '2026-03-31']);
});

test('expandRepeatingActivity weekly：在一周窗口内按 repeatDays 展开', () => {
  // 周一三五，窗口 2026-05-04(周一) ~ 2026-05-10(周日)
  const activity = { repeatType: 'weekly', startDate: '2026-05-04', endDate: null, repeatDays: [1, 3, 5] };
  const instances = repeatUtil.expandRepeatingActivity(activity, '2026-05-04', '2026-05-10');
  assert.deepStrictEqual(instances.map(i => i.instanceDate), ['2026-05-04', '2026-05-06', '2026-05-08']);
});

test('expandRepeatingActivity custom：只展开所选日期窗口内的日期', () => {
  const activity = {
    repeatType: 'custom',
    startDate: '2026-05-04',
    selectedDates: ['2026-05-04', '2026-05-11', '2026-05-18']
  };
  const instances = repeatUtil.expandRepeatingActivity(activity, '2026-05-05', '2026-05-18');
  assert.deepStrictEqual(instances.map(i => i.instanceDate), ['2026-05-11', '2026-05-18']);
});

test('expandRepeatingActivity none：单次活动落在窗口内才返回', () => {
  const inRange = repeatUtil.expandRepeatingActivity(
    { repeatType: 'none', startDate: '2026-05-05' }, '2026-05-01', '2026-05-10');
  assert.strictEqual(inRange.length, 1);
  const outRange = repeatUtil.expandRepeatingActivity(
    { repeatType: 'none', startDate: '2026-06-05' }, '2026-05-01', '2026-05-10');
  assert.strictEqual(outRange.length, 0);
});

test('expandRepeatingActivity：尊重活动自身 endDate（重复截止）', () => {
  const activity = { repeatType: 'daily', startDate: '2026-05-01', endDate: '2026-05-03' };
  const instances = repeatUtil.expandRepeatingActivity(activity, '2026-05-01', '2026-05-10');
  assert.deepStrictEqual(instances.map(i => i.instanceDate), ['2026-05-01', '2026-05-02', '2026-05-03']);
});

test('getRepeatText：各类型文案', () => {
  assert.strictEqual(repeatUtil.getRepeatText('none'), '不重复');
  assert.strictEqual(repeatUtil.getRepeatText('daily'), '每天');
  assert.strictEqual(repeatUtil.getRepeatText('monthly'), '每月同日');
  assert.strictEqual(repeatUtil.getRepeatText('weekly', [1, 3, 5]), '每周 周一、周三、周五');
  assert.strictEqual(repeatUtil.getRepeatText('weekly', []), '每周');
});

test('matchesRepeatRule：weekly 命中/未命中', () => {
  const activity = { repeatType: 'weekly', startDate: '2026-05-01', endDate: '2026-12-31', repeatDays: [3] };
  assert.strictEqual(repeatUtil.matchesRepeatRule('2026-05-06', activity), true);  // 周三
  assert.strictEqual(repeatUtil.matchesRepeatRule('2026-05-07', activity), false); // 周四
});

test('matchesRepeatRule：custom 命中/未命中', () => {
  const activity = { repeatType: 'custom', startDate: '2026-05-01', selectedDates: ['2026-05-02', '2026-05-09'] };
  assert.strictEqual(repeatUtil.matchesRepeatRule('2026-05-02', activity), true);
  assert.strictEqual(repeatUtil.matchesRepeatRule('2026-05-03', activity), false);
});
