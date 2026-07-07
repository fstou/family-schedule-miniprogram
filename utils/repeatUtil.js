// utils/repeatUtil.js - 重复规则处理（简单规则）

const dateUtil = require('./dateUtil');

/**
 * 推进日期（根据重复规则）
 * @param {Date} date - 当前日期
 * @param {string} repeatType - 重复类型: daily/weekly/monthly
 * @param {Array} repeatDays - 每周哪几天（repeatType=weekly时）
 * @returns {Date} 下一个日期
 */
function advanceDate(date, repeatType, repeatDays, anchorDom) {
  const d = new Date(date);
  switch (repeatType) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      break;
    case 'weekly':
      if (repeatDays && repeatDays.length > 0) {
        // 找到下一个符合 repeatDays 的日期
        let daysAdded = 1;
        let nextDate = new Date(d);
        nextDate.setDate(nextDate.getDate() + 1);
        while (!repeatDays.includes(nextDate.getDay() === 0 ? 7 : nextDate.getDay())) {
          nextDate.setDate(nextDate.getDate() + 1);
          daysAdded++;
          if (daysAdded > 7) break; // 防止死循环
        }
        return nextDate;
      }
      // repeatDays 为空时默认推进 7 天（上层应已拦截，此处为防御性兜底）
      d.setDate(d.getDate() + 7);
      break;
    case 'monthly': {
      // 锚定“几号”，跳到下一个真正存在该号的月份。
      // 直接 setMonth(+1) 会把 1/31 漂移成 3/3（2 月没有 31 号），
      // 这里跳过没有该号的月份（如 1/31 → 3/31），保证“每月同日”语义。
      const dom = (typeof anchorDom === 'number') ? anchorDom : d.getDate();
      let y = d.getFullYear();
      let m = d.getMonth();
      do {
        m += 1;
        if (m > 11) { m -= 12; y += 1; }
      } while (daysInMonth(y, m) < dom);
      return new Date(y, m, dom);
    }
    default:
      break;
  }
  return d;
}

/**
 * 获取某年某月的天数（month 为 0-11）
 */
function daysInMonth(year, month) {
  return new Date(year, month + 1, 0).getDate();
}

/**
 * 展开重复活动为具体日期实例
 * @param {Object} activity - 活动对象
 * @param {string} startDate - 查询开始日期 YYYY-MM-DD
 * @param {string} endDate - 查询结束日期 YYYY-MM-DD
 * @returns {Array} 活动实例列表
 */
function expandRepeatingActivity(activity, startDate, endDate) {
  const instances = [];
  
  if (activity.repeatType === 'none') {
    // 单次活动
    if (activity.startDate >= startDate && activity.startDate <= endDate) {
      instances.push({
        ...activity,
        instanceDate: activity.startDate,
        _instanceKey: activity._id  // 非重复活动用 _id 即可
      });
    }
    return instances;
  }

  if (activity.repeatType === 'custom') {
    (activity.selectedDates || [])
      .filter(date => date >= startDate && date <= endDate)
      .sort()
      .forEach(date => {
        instances.push({
          ...activity,
          instanceDate: date,
          _instanceKey: `${activity._id}_${date}`  // 日期唯一，作为组合键
        });
      });
    return instances;
  }

  // 重复活动
  let current = new Date(activity.startDate);
  const end = new Date(activity.endDate || '2099-12-31');
  const queryEnd = new Date(endDate);
  // 每月重复锚定首次活动的"几号"，避免逐月 setMonth 漂移
  const anchorDom = new Date(activity.startDate).getDate();

  while (current <= end && current <= queryEnd) {
    const currentStr = dateUtil.formatDate(current);
    if (currentStr >= startDate && currentStr <= endDate) {
      instances.push({
        ...activity,
        instanceDate: currentStr,
        _instanceKey: `${activity._id}_${currentStr}`  // 重复活动每个实例需要唯一键
      });
    }
    const next = advanceDate(current, activity.repeatType, activity.repeatDays, anchorDom);
    if (next <= current) break;
    current = next;
  }

  return instances;
}

/**
 * 获取重复活动的显示文本
 */
function getRepeatText(repeatType, repeatDays) {
  switch (repeatType) {
    case 'none': return '不重复';
    case 'daily': return '每天';
    case 'weekly': {
      if (!repeatDays || repeatDays.length === 0) return '每周';
      const dayNames = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const days = repeatDays.map(d => dayNames[d]).join('、');
      return `每周 ${days}`;
    }
    case 'monthly': return '每月同日';
    default: return '不重复';
  }
}

/**
 * 检查日期是否符合重复规则
 */
function matchesRepeatRule(date, activity) {
  if (activity.repeatType === 'none') {
    return date === activity.startDate;
  }

  const d = new Date(date);
  const start = new Date(activity.startDate);
  const end = new Date(activity.endDate || '2099-12-31');

  if (d < start || d > end) return false;

  switch (activity.repeatType) {
    case 'daily':
      return true;
    case 'weekly':
      const day = d.getDay() === 0 ? 7 : d.getDay();
      return activity.repeatDays && activity.repeatDays.includes(day);
    case 'custom':
      return activity.selectedDates && activity.selectedDates.includes(date);
    case 'monthly':
      return d.getDate() === start.getDate();
    default:
      return false;
  }
}

module.exports = {
  advanceDate,
  daysInMonth,
  expandRepeatingActivity,
  getRepeatText,
  matchesRepeatRule
};
