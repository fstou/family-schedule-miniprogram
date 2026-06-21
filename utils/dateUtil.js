// utils/dateUtil.js - 日期处理工具

/**
 * 格式化日期为 YYYY-MM-DD
 */
function formatDate(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 格式化时间为 HH:mm
 */
function formatTime(date) {
  const d = new Date(date);
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * 获取今天的日期 YYYY-MM-DD
 */
function getToday() {
  return formatDate(new Date());
}

/**
 * 将任意时刻换算成北京时间(UTC+8)的日期字符串 YYYY-MM-DD
 * 用于服务端（云函数运行在 UTC）做“今天”的日期边界判断，避免 toISOString() 直接用 UTC
 * 导致北京时间 0:00~8:00 落到前一天（off-by-one）。
 * @param {Date} date - 时间点，默认当前时刻
 */
function toBeijingDateString(date) {
  const t = date ? date.getTime() : Date.now();
  const beijing = new Date(t + 8 * 60 * 60 * 1000);
  return beijing.toISOString().split('T')[0];
}

/**
 * 获取本周的日期范围
 */
function getWeekRange(date) {
  const d = new Date(date);
  const day = d.getDay() || 7; // 将周日(0)转为7
  const start = new Date(d);
  start.setDate(d.getDate() - day + 1);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return {
    start: formatDate(start),
    end: formatDate(end)
  };
}

/**
 * 获取本月的日期范围
 */
function getMonthRange(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = d.getMonth();
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  return {
    start: formatDate(start),
    end: formatDate(end)
  };
}

/**
 * 获取星期几的中文名
 */
function getWeekDayName(date) {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return days[new Date(date).getDay()];
}

/**
 * 获取月份的中文名
 */
function getMonthName(date) {
  return `${new Date(date).getMonth() + 1}月`;
}

/**
 * 日期加N天
 */
function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return formatDate(d);
}

/**
 * 判断是否为同一天
 */
function isSameDay(date1, date2) {
  return formatDate(date1) === formatDate(date2);
}

/**
 * 获取两个日期之间的所有日期
 */
function getDatesBetween(startDate, endDate) {
  const dates = [];
  let current = new Date(startDate);
  const end = new Date(endDate);
  while (current <= end) {
    dates.push(formatDate(current));
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

module.exports = {
  formatDate,
  formatTime,
  getToday,
  toBeijingDateString,
  getWeekRange,
  getMonthRange,
  getWeekDayName,
  getMonthName,
  addDays,
  isSameDay,
  getDatesBetween
};
