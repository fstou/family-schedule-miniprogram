// tests/notifyUtil.test.js
// 重点覆盖：calculateNotifyTime 以活动当天为基准（而非“今天”）
const { test } = require('node:test');
const assert = require('node:assert');
const notifyUtil = require('../utils/notifyUtil');

test('calculateNotifyTime：基于活动日期 + 提前分钟', () => {
  // 活动 2026-05-01 14:30，提前 30 分钟 → 2026-05-01 14:00（本地时区，脚本固定 Asia/Shanghai）
  const got = notifyUtil.calculateNotifyTime('2026-05-01', '14:30', 30);
  const expected = new Date(2026, 4, 1, 14, 0, 0, 0).getTime();
  assert.strictEqual(got, expected);
});

test('calculateNotifyTime：跨天活动不会算到今天', () => {
  // 未来日期，提前 60 分钟
  const got = notifyUtil.calculateNotifyTime('2026-12-25', '09:00', 60);
  const expected = new Date(2026, 11, 25, 8, 0, 0, 0).getTime();
  assert.strictEqual(got, expected);
});

test('calculateNotifyTime：提前分钟跨小时借位', () => {
  // 08:10 提前 15 分钟 → 07:55
  const got = notifyUtil.calculateNotifyTime('2026-05-01', '08:10', 15);
  const expected = new Date(2026, 4, 1, 7, 55, 0, 0).getTime();
  assert.strictEqual(got, expected);
});

test('getNotifyOptions：包含不提醒与4档', () => {
  const opts = notifyUtil.getNotifyOptions();
  assert.deepStrictEqual(opts.map(o => o.value), [0, 15, 30, 60, 1440]);
});

test('formatNotifyText：匹配文案', () => {
  assert.strictEqual(notifyUtil.formatNotifyText(0), '不提醒');
  assert.strictEqual(notifyUtil.formatNotifyText(30), '提前30分钟');
  assert.strictEqual(notifyUtil.formatNotifyText(1440), '提前1天');
  assert.strictEqual(notifyUtil.formatNotifyText(999), '不提醒'); // 未知值兜底
});
