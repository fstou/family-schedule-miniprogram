// utils/notifyUtil.js - 通知工具

const dateUtil = require('./dateUtil');

/**
 * 请求订阅消息授权
 * @param {Array} tmplIds - 模板ID列表
 * @returns {Promise}
 */
function requestSubscribeMessage(tmplIds) {
  return new Promise((resolve, reject) => {
    wx.requestSubscribeMessage({
      tmplIds: tmplIds,
      success: (res) => {
        console.log('订阅消息授权结果:', res);
        resolve(res);
      },
      fail: (err) => {
        console.error('订阅消息授权失败:', err);
        reject(err);
      }
    });
  });
}

/**
 * 发送订阅消息（前端触发）
 * 注意：实际发送需要在云函数中调用微信API
 * 这里只做授权和记录
 */
async function setupNotification(activity, notifyMinutes) {
  // notifyMinutes: 提前多少分钟提醒 (15, 30, 60, 1440)
  const notifyTime = calculateNotifyTime(activity.instanceDate || activity.startDate, activity.startTime, notifyMinutes);
  
  // 存储提醒记录到本地（实际应由云函数定时触发）
  const reminders = wx.getStorageSync('reminders') || [];
  reminders.push({
    activityId: activity._id,
    activityTitle: activity.title,
    notifyTime: notifyTime,
    notified: false
  });
  wx.setStorageSync('reminders', reminders);

  return true;
}

/**
 * 计算提醒时间
 * @param {string} startDate - 活动日期 YYYY-MM-DD（缺省回退到今天，仅兼容旧调用）
 * @param {string} startTime - 活动开始时间 HH:mm
 * @param {number} notifyMinutes - 提前多少分钟
 * @returns {number} 提醒时刻的时间戳
 */
function calculateNotifyTime(startDate, startTime, notifyMinutes) {
  const [hours, minutes] = startTime.split(':').map(Number);
  // 以活动当天为基准，而不是“今天”，否则跨天活动会在错误的日期提醒
  const notifyDate = startDate ? new Date(`${startDate}T00:00:00`) : new Date();
  notifyDate.setHours(hours, minutes - notifyMinutes, 0, 0);
  return notifyDate.getTime();
}

/**
 * 获取提醒时间选项
 */
function getNotifyOptions() {
  return [
    { value: 0, label: '不提醒' },
    { value: 15, label: '提前15分钟' },
    { value: 30, label: '提前30分钟' },
    { value: 60, label: '提前1小时' },
    { value: 1440, label: '提前1天' }
  ];
}

/**
 * 格式化提醒时间文本
 */
function formatNotifyText(minutes) {
  const option = getNotifyOptions().find(o => o.value === minutes);
  return option ? option.label : '不提醒';
}

module.exports = {
  requestSubscribeMessage,
  setupNotification,
  calculateNotifyTime,
  getNotifyOptions,
  formatNotifyText
};
