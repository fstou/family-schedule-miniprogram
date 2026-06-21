// tests/activityValidator.test.js
// 重点覆盖：跨天/多日活动时间校验修复
const { test } = require('node:test');
const assert = require('node:assert');
const { validateActivity } = require('../utils/activityValidator');

const base = {
  childIds: ['c1'],
  title: '钢琴课',
  startDate: '2026-05-01',
  endDate: '',
  startTime: '14:00',
  endTime: '15:30',
  repeatType: 'none',
  repeatDays: []
};

test('合法的同一天活动：通过', () => {
  assert.strictEqual(validateActivity(base), '');
});

test('缺少小孩：报错', () => {
  assert.strictEqual(validateActivity({ ...base, childIds: [] }), '请至少选择一个关联的小孩');
});

test('缺少标题：报错', () => {
  assert.strictEqual(validateActivity({ ...base, title: '   ' }), '请输入活动名称');
});

test('缺少开始日期：报错', () => {
  assert.strictEqual(validateActivity({ ...base, startDate: '' }), '请选择开始日期');
});

test('缺少时间：报错', () => {
  assert.strictEqual(validateActivity({ ...base, endTime: '' }), '请选择开始时间和结束时间');
});

test('结束日期早于开始日期：报错', () => {
  assert.strictEqual(
    validateActivity({ ...base, endDate: '2026-04-30' }),
    '结束日期不能早于开始日期'
  );
});

test('同一天内结束时间不晚于开始时间：报错', () => {
  assert.strictEqual(
    validateActivity({ ...base, startTime: '15:00', endTime: '14:00' }),
    '结束时间必须晚于开始时间'
  );
});

test('★多日单次活动允许结束时间早于开始时间（修复点）', () => {
  // 5/1 08:00 → 5/3 06:00，跨多天，旧逻辑会误报“结束时间必须晚于开始时间”
  assert.strictEqual(
    validateActivity({
      ...base, startDate: '2026-05-01', endDate: '2026-05-03',
      startTime: '08:00', endTime: '06:00'
    }),
    ''
  );
});

test('★重复活动即使带截止日期，单次时段仍须时间有序', () => {
  // 重复活动的 endDate 是“重复截止”，单次时段在一天内，因此仍要求 end>start
  assert.strictEqual(
    validateActivity({
      ...base, repeatType: 'weekly', repeatDays: [1],
      endDate: '2026-12-31', startTime: '15:00', endTime: '14:00'
    }),
    '结束时间必须晚于开始时间'
  );
});

test('每周重复未选星期：报错', () => {
  assert.strictEqual(
    validateActivity({ ...base, repeatType: 'weekly', repeatDays: [] }),
    '每周重复请至少选择一天'
  );
});

test('每周重复已选星期：通过', () => {
  assert.strictEqual(
    validateActivity({ ...base, repeatType: 'weekly', repeatDays: [1, 3] }),
    ''
  );
});
