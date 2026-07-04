// pages/system-settings/system-settings.js
const app = getApp();

const STORAGE_KEY = 'scheduleSettings';

const DEFAULT_SETTINGS = {
  weekStartsOnSunday: false  // false=周一开始（默认），true=周日开始
};

Page({
  data: {
    settings: { ...DEFAULT_SETTINGS }
  },

  onLoad() {
    this.loadSettings();
  },

  onShow() {
    // 从其他页面返回时也刷新一次
    this.loadSettings();
  },

  loadSettings() {
    const stored = wx.getStorageSync(STORAGE_KEY) || {};
    this.setData({
      settings: { ...DEFAULT_SETTINGS, ...stored }
    });
  },

  saveSettings(next) {
    this.setData({ settings: next });
    wx.setStorageSync(STORAGE_KEY, next);
  },

  // 测试项2：周起始日切换
  onWeekStartChange(e) {
    const weekStartsOnSunday = e.currentTarget.dataset.value === 'sunday';
    const next = { ...this.data.settings, weekStartsOnSunday };
    this.saveSettings(next);
    wx.showToast({
      title: weekStartsOnSunday ? '已设为周日开始' : '已设为周一开始',
      icon: 'success',
      duration: 1500
    });
  },

  onResetDefaults() {
    wx.showModal({
      title: '重置设置',
      content: '确定要恢复默认设置吗？',
      success: (res) => {
        if (res.confirm) {
          this.saveSettings({ ...DEFAULT_SETTINGS });
          wx.showToast({ title: '已重置', icon: 'success' });
        }
      }
    });
  }
});
