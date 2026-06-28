// pages/welcome/welcome.js
const app = getApp();

Page({
  data: {
    dateInfo: {
      year: '',
      md: '',
      weekday: ''
    },
    animationStarted: false,
    initDone: false,
    hasFamily: false
  },

  async onLoad() {
    this.initDateDisplay();
    // 延迟启动动画，确保 DOM 已渲染
    setTimeout(() => {
      this.setData({ animationStarted: true });
    }, 100);

    await app.waitForInit();
    this.setData({
      initDone: true,
      hasFamily: !!app.globalData.familyId
    });
    // 如果用户已有家庭，2.8 秒后跳转首页（让动画播放完）
    if (app.globalData.familyId) {
      setTimeout(() => {
        wx.switchTab({ url: '/pages/index/index' });
      }, 2800);
    }
  },

  // 初始化日期显示
  initDateDisplay() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const weekday = weekdays[now.getDay()];

    this.setData({
      dateInfo: {
        year: String(year),
        md: `${month} / ${day}`,
        weekday: `星 期 ${weekday}`
      }
    });
  },

  // 创建家庭
  onCreateFamily() {
    wx.navigateTo({ url: '/pages/create-family/create-family' });
  },

  // 加入已有家庭
  onJoinFamily() {
    wx.navigateTo({ url: '/pages/join-family/join-family' });
  }
});
