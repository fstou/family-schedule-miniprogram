// pages/activity-history/activity-history.js
const app = getApp();
const constants = require('../../utils/constants');

Page({
  data: {
    overview: null,
    inProgressList: [],
    completedList: [],
    filterType: '',
    loading: true
  },

  async onLoad() {
    await app.waitForInit();
    await this.loadData();
  },

  async onShow() {
    await app.waitForInit();
    await this.loadData();
  },

  async loadData() {
    if (!app.globalData.familyId) return;
    this.setData({ loading: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'getActivityHistory',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          mode: 'overview'
        }
      });

      if (res.result.code === 0) {
        const data = res.result.data;
        const decorate = (item) => ({
          ...item,
          typeIcon: constants.TYPE_ICON_MAP[item.type] || '📌',
          percent: item.totalSessions > 0
            ? Math.round((item.completedSessions / item.totalSessions) * 100)
            : 0,
          leftSessions: Math.max(0, (item.totalSessions || 0) - (item.completedSessions || 0))
        });

        this.setData({
          overview: data.overview,
          inProgressList: (data.inProgress || []).map(decorate),
          completedList: (data.completed || []).map(decorate),
          loading: false
        });
      }
    } catch (err) {
      console.error('加载活动历史失败:', err);
      this.setData({ loading: false });
    }
  },

  onFilterType(e) {
    this.setData({ filterType: e.currentTarget.dataset.type });
  },

  onActivityTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  }
});
