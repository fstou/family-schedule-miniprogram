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
    hasFamily: false,
    checkingFamily: false,
    redirecting: false
  },

  async onLoad() {
    this.initDateDisplay();
    // 延迟启动动画，确保 DOM 已渲染
    setTimeout(() => {
      this.setData({ animationStarted: true });
    }, 100);

    await this.checkFamilyStatus({ refresh: false, delay: 2800 });
  },

  async onShow() {
    if (!this.data.initDone || this.data.hasFamily || this.data.redirecting) {
      return;
    }
    await this.checkFamilyStatus({ refresh: true });
  },

  async checkFamilyStatus({ refresh = false, delay = 0 } = {}) {
    if (this.data.checkingFamily) return;
    this.setData({ checkingFamily: true });

    try {
      if (refresh) {
        await app.refreshUserState();
      } else {
        await app.waitForInit();
      }

      const hasFamily = !!app.globalData.familyId;
      this.setData({
        initDone: true,
        hasFamily
      });

      if (hasFamily) {
        this.goHome(delay);
      }
    } catch (err) {
      console.error('检查家庭状态失败:', err);
      this.setData({ initDone: true });
    } finally {
      this.setData({ checkingFamily: false });
    }
  },

  goHome(delay = 0) {
    if (this.data.redirecting) return;
    this.setData({ redirecting: true });

    const jump = () => {
      wx.switchTab({ url: '/pages/index/index' });
    };

    if (delay > 0) {
      setTimeout(jump, delay);
    } else {
      jump();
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
