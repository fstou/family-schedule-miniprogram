// pages/member-approval/member-approval.js
const app = getApp();
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    pendingList: [],
    historyList: [],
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
        name: 'getFamilyMembers',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0) {
        const allMembers = await avatarUtil.resolveAvatarUrls(
          (res.result.data.members || []).map(member => ({
            ...member,
            shortName: this.getShortName(member.name)
          }))
        );
        this.setData({
          pendingList: allMembers.filter(m => m.status === 'pending'),
          historyList: allMembers.filter(m => m.status !== 'pending'),
          loading: false
        });
      }
    } catch (err) {
      console.error('加载审核列表失败:', err);
      this.setData({ loading: false });
    }
  },

  async onApprove(e) {
    const id = e.currentTarget.dataset.id;
    wx.showLoading({ title: '处理中...' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'approveMember',
        data: {
          memberId: id,
          action: 'approve',
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      wx.hideLoading();
      if (res.result.code === 0) {
        wx.showToast({ title: '已通过', icon: 'success' });
        this.loadData();
      } else {
        wx.showToast({ title: res.result.msg || '操作失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('审核失败:', err);
      wx.showToast({ title: '操作失败', icon: 'none' });
    }
  },

  async onReject(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '拒绝申请',
      content: '确定拒绝该成员的加入申请吗？',
      success: async (r) => {
        if (r.confirm) {
          wx.showLoading({ title: '处理中...' });
          try {
            const res = await wx.cloud.callFunction({
              name: 'approveMember',
              data: {
                memberId: id,
                action: 'reject',
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });
            wx.hideLoading();
            if (res.result.code === 0) {
              wx.showToast({ title: '已拒绝', icon: 'success' });
              this.loadData();
            } else {
              wx.showToast({ title: res.result.msg || '操作失败', icon: 'none' });
            }
          } catch (err) {
            wx.hideLoading();
            console.error('拒绝失败:', err);
          }
        }
      }
    });
  },

  getShortName(name = '') {
    const chars = Array.from(name);
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  }
});
