// app.js
App({
  onLaunch() {
    // 初始化云开发
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        traceUser: true,
      });
    }

    // 获取用户信息
    this.globalData.initPromise = this.initUser();
  },

  // 初始化用户
  async initUser() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'initFamily',
        data: {}
      });
      if (res.result.code === 0) {
        const data = res.result.data;
        this.globalData.userInfo = data.user;
        this.globalData.familyId = data.familyId;
        this.globalData.familyToken = data.familyToken || '';
        this.globalData.isNewUser = data.isNewUser || !data.familyId;
        // 缓存 openId
        if (data.openId) {
          this.globalData.openId = data.openId;
        }

        // 新用户且无家庭，跳转到欢迎页
        if (data.isNewUser && !data.familyId) {
          wx.redirectTo({
            url: '/pages/welcome/welcome'
          });
        } else if (data.familyId) {
          // 已有家庭，后台自动归档过期活动（不阻塞初始化流程）
          this.archiveExpiredActivities();
        }
      } else {
        this.globalData.userInfo = null;
        this.globalData.familyId = null;
        this.globalData.familyToken = '';
        this.globalData.isNewUser = true;
      }
    } catch (err) {
      console.error('初始化用户失败:', err);
      this.globalData.userInfo = null;
      this.globalData.familyId = null;
      this.globalData.familyToken = '';
      this.globalData.isNewUser = true;
    }
  },

  // 后台自动归档过期活动
  async archiveExpiredActivities() {
    try {
      await wx.cloud.callFunction({
        name: 'archiveActivity',
        data: {
          familyId: this.globalData.familyId,
          familyToken: this.globalData.familyToken
        }
      });
    } catch (err) {
      console.error('自动归档失败（可忽略）:', err);
    }
  },

  // 引导完成后刷新用户数据
  async refreshAfterOnboarding() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'initFamily',
        data: {}
      });
      if (res.result.code === 0) {
        const data = res.result.data;
        this.globalData.userInfo = data.user;
        this.globalData.familyId = data.familyId;
        this.globalData.familyToken = data.familyToken || '';
        this.globalData.isNewUser = false;
        if (data.openId) {
          this.globalData.openId = data.openId;
        }
        // 刷新完成后自动归档过期活动
        this.archiveExpiredActivities();
      }
    } catch (err) {
      console.error('刷新用户数据失败:', err);
    }
  },

  // 等待启动初始化完成，避免页面过早发起云函数请求
  async waitForInit() {
    if (this.globalData.initPromise) {
      await this.globalData.initPromise;
    }
  },

  // 获取用户OpenID
  async getOpenId() {
    if (this.globalData.openId) {
      return this.globalData.openId;
    }
    // 如果 openId 尚未缓存，重新调用 initFamily 获取
    try {
      const res = await wx.cloud.callFunction({
        name: 'initFamily',
        data: {}
      });
      if (res.result.code === 0 && res.result.data.openId) {
        this.globalData.openId = res.result.data.openId;
        return this.globalData.openId;
      }
    } catch (err) {
      console.error('获取OpenID失败:', err);
    }
    return null;
  },

  globalData: {
    userInfo: null,
    familyId: null,
    familyToken: '',
    openId: null,
    isNewUser: true,
    initPromise: null
  }
});
