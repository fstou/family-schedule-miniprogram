// pages/profile/profile.js
const app = getApp();

Page({
  data: {
    userInfo: null,
    familyName: '',
    inviteCode: '',
    memberCount: 0,
    roleText: '未知'
  },

  async onLoad() {
    await app.waitForInit();
    this.loadUserInfo();
  },

  async onShow() {
    await app.waitForInit();
    this.loadUserInfo();
  },

  // 加载用户信息
  async loadUserInfo() {
    if (!app.globalData.familyId || !app.globalData.familyToken) return;
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          type: 'current',
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      if (res.result.code === 0) {
        const { user, family, memberCount } = res.result.data;
        const roleText = this.getRoleText(user && user.role);
        
        this.setData({
          userInfo: user,
          familyName: family ? family.name : '',
          inviteCode: family ? family.inviteCode : '',
          memberCount,
          roleText
        });
      }
    } catch (err) {
      console.error('加载用户信息失败:', err);
    }
  },

  // 编辑个人资料
  onEditProfile() {
    // 可以跳转到编辑页面或弹出编辑框
    wx.showToast({ title: '功能开发中', icon: 'none' });
  },

  // 跳转到历史归档
  onGoArchive() {
    wx.navigateTo({
      url: '/pages/archive/archive'
    });
  },

  // 跳转到家庭管理
  onGoFamily() {
    wx.switchTab({
      url: '/pages/family/family'
    });
  },

  // 通知设置
  onNotifySetting() {
    wx.showToast({ title: '功能开发中', icon: 'none' });
  },

  // 关于
  onAbout() {
    wx.showModal({
      title: '关于',
      content: '家庭日程管理小程序 v1.0.0\n\n为家庭提供小孩日程管理服务',
      showCancel: false
    });
  },

  // 反馈建议
  onFeedback() {
    wx.showToast({ title: '功能开发中', icon: 'none' });
  },

  // 退出家庭
  onLogout() {
    wx.showModal({
      title: '退出家庭',
      content: '退出后将不再接收该家庭的日程安排，确定退出吗？',
      confirmColor: '#F44336',
      success: async (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中...', mask: true });
        try {
          // 真正删除服务端成员记录，否则按 openId 会被重新查回原家庭
          // （旧实现只清本地缓存 + initUser，等于没退出）
          await wx.cloud.callFunction({ name: 'leaveFamily', data: {} });
        } catch (err) {
          console.error('退出家庭失败:', err);
          wx.hideLoading();
          wx.showToast({ title: '退出失败，请重试', icon: 'none' });
          return;
        }
        // 清空全局状态与本地缓存
        app.globalData.userInfo = null;
        app.globalData.familyId = null;
        app.globalData.familyToken = '';
        app.globalData.isNewUser = true;
        wx.clearStorageSync();
        wx.hideLoading();
        // 回到欢迎页重新走创建/加入家庭流程
        wx.reLaunch({ url: '/pages/welcome/welcome' });
      }
    });
  },

  // 获取角色文本（与 family.js / detail.js / edit.js 保持一致）
  getRoleText(role) {
    const roleMap = {
      'parent': '家长',
      'child': '小孩',
      'grandparent': '长辈',
      'father': '爸爸',
      'mother': '妈妈',
      'grandfather_p': '爷爷',
      'grandmother_p': '奶奶',
      'grandfather_m': '姥爷',
      'grandmother_m': '姥姥',
      'aunt': '阿姨',
      'other': '其他'
    };
    return roleMap[role] || role || '未知';
  }
});
