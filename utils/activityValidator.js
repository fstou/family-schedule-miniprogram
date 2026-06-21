// utils/activityValidator.js - 活动表单校验（前端与云函数共用同一套规则）
//
// 注意：微信云函数各自独立部署、无法 require 本目录外文件，
// 所以 createActivity 云函数内内联了完全相同的判定逻辑，二者改动需同步。

/**
 * 校验活动表单。
 * @param {Object} form - { childIds, title, startDate, endDate, startTime, endTime, repeatType, repeatDays }
 * @returns {string} 校验不通过返回错误文案；通过返回空字符串
 */
function validateActivity(form) {
  const {
    childIds, title, startDate, endDate, startTime, endTime, repeatType, repeatDays
  } = form || {};

  if (!childIds || childIds.length === 0) {
    return '请至少选择一个关联的小孩';
  }
  if (!title || !title.trim()) {
    return '请输入活动名称';
  }
  if (!startDate) {
    return '请选择开始日期';
  }
  if (!startTime || !endTime) {
    return '请选择开始时间和结束时间';
  }
  if (endDate && endDate < startDate) {
    return '结束日期不能早于开始日期';
  }

  // 时间顺序校验：
  // 只有“单次的多日活动”（不重复且结束日期晚于开始日期）才允许 endTime <= startTime，
  // 因为那时开始/结束分属不同天。其余情况（同一天、或重复活动——其单次时段都在一天内）
  // 都要求结束时间晚于开始时间。
  const isMultiDaySingle = (!repeatType || repeatType === 'none')
    && !!endDate && endDate > startDate;
  if (!isMultiDaySingle && startTime >= endTime) {
    return '结束时间必须晚于开始时间';
  }

  if (repeatType === 'weekly' && (!repeatDays || repeatDays.length === 0)) {
    return '每周重复请至少选择一天';
  }

  return '';
}

module.exports = {
  validateActivity
};
