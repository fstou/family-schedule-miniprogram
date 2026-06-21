// pages/welcome/welcome.js
const app = getApp();

Page({
  async onLoad() {
    await app.waitForInit();
    // 如果用户已有家庭，直接跳转首页
    if (app.globalData.familyId) {
      wx.switchTab({ url: '/pages/index/index' });
    }
  },

  // 创建家庭
  onCreateFamily() {
    wx.navigateTo({
      url: '/pages/create-family/create-family'
    });
  },

  // 加入已有家庭
  onJoinFamily() {
    wx.navigateTo({
      url: '/pages/join-family/join-family'
    });
  }
});
