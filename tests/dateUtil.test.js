// tests/dateUtil.test.js
// 重点覆盖：toBeijingDateString 修复归档时区 off-by-one
const { test } = require('node:test');
const assert = require('node:assert');
const dateUtil = require('../utils/dateUtil');

test('toBeijingDateString：UTC 23:30 已是北京次日', () => {
  // 2026-05-04T23:30:00Z → 北京 2026-05-05 07:30 → 日期应为 05-05
  const d = new Date('2026-05-04T23:30:00Z');
  assert.strictEqual(dateUtil.toBeijingDateString(d), '2026-05-05');
});

test('toBeijingDateString：UTC 当天 16:00 仍属北京当天', () => {
  // 2026-05-05T16:00:00Z → 北京 2026-05-06 00:00 → 05-06（边界）
  const d = new Date('2026-05-05T16:00:00Z');
  assert.strictEqual(dateUtil.toBeijingDateString(d), '2026-05-06');
});

test('toBeijingDateString：旧实现会算错的边界（北京凌晨）', () => {
  // 北京 2026-05-05 02:00 == UTC 2026-05-04 18:00
  // 旧 new Date().toISOString() 会得到 05-04（错），新实现得到 05-05（对）
  const d = new Date('2026-05-04T18:00:00Z');
  assert.strictEqual(dateUtil.toBeijingDateString(d), '2026-05-05');
});

test('formatDate：补零格式', () => {
  assert.strictEqual(dateUtil.formatDate(new Date(2026, 0, 5)), '2026-01-05');
});

test('addDays：跨月加减', () => {
  assert.strictEqual(dateUtil.addDays('2026-05-31', 1), '2026-06-01');
  assert.strictEqual(dateUtil.addDays('2026-05-01', -1), '2026-04-30');
});

test('getWeekRange：周一为起点、周日为终点', () => {
  // 2026-05-06 是周三，本周一应为 05-04，周日 05-10
  const r = dateUtil.getWeekRange('2026-05-06');
  assert.deepStrictEqual(r, { start: '2026-05-04', end: '2026-05-10' });
});

test('getWeekRange：周日归入上一周（day=0 转 7）', () => {
  // 2026-05-10 是周日，本周一仍为 05-04
  const r = dateUtil.getWeekRange('2026-05-10');
  assert.deepStrictEqual(r, { start: '2026-05-04', end: '2026-05-10' });
});

test('getMonthRange：当月首尾', () => {
  const r = dateUtil.getMonthRange('2026-02-15');
  assert.deepStrictEqual(r, { start: '2026-02-01', end: '2026-02-28' });
});
