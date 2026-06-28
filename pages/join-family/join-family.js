// pages/join-family/join-family.js
const app = getApp();
const constants = require('../../utils/constants');

Page({
  data: {
    mode: 'join',                // join=加入家庭 / invite=邀请家人
    familyInfo: null,
    inviteCode: '',
    qrCodeUrl: '',
    name: '',
    role: 'father',
    roleOptions: constants.ROLE_OPTIONS,
    message: '',
    isJoining: false
  },

  async onLoad(options) {
    await app.waitForInit();
    const mode = options.mode === 'invite' ? 'invite' : 'join';
    this.setData({ mode });

    if (mode === 'invite') {
      // 邀请模式：展示家庭邀请码与二维码
      await this.loadInviteInfo();
    } else {
      await app.refreshUserState();
      if (app.globalData.familyId) {
        wx.switchTab({ url: '/pages/index/index' });
        return;
      }
      // 加入模式
      if (options.scene) {
        const scene = decodeURIComponent(options.scene);
        this.setData({ inviteCode: scene.toUpperCase() });
      }
      if (options.inviteCode) {
        this.setData({ inviteCode: options.inviteCode.toUpperCase() });
      }
    }
  },

  async loadInviteInfo() {
    if (!app.globalData.familyId) return;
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
        const family = res.result.data.family;
        this.setData({
          familyInfo: family,
          inviteCode: family.inviteCode
        });
        // 尝试获取二维码
        try {
          const qrRes = await wx.cloud.callFunction({
            name: 'getInviteQRCode',
            data: { inviteCode: family.inviteCode }
          });
          if (qrRes.result.code === 0) {
            const tempUrlRes = await wx.cloud.getTempFileURL({
              fileList: [qrRes.result.data.fileID]
            });
            if (tempUrlRes.fileList && tempUrlRes.fileList.length > 0) {
              this.setData({ qrCodeUrl: tempUrlRes.fileList[0].tempFileURL });
            }
          }
        } catch (e) {
          console.warn('二维码生成失败:', e);
        }
      }
    } catch (err) {
      console.error('加载家庭信息失败:', err);
    }
  },

  onInputCode(e) { this.setData({ inviteCode: e.detail.value.toUpperCase() }); },
  onInputName(e) { this.setData({ name: e.detail.value }); },
  onInputMessage(e) { this.setData({ message: e.detail.value }); },

  onSelectRole(e) {
    this.setData({ role: e.currentTarget.dataset.role });
  },

  async onJoin() {
    const { inviteCode, name, role, message } = this.data;
    if (!inviteCode.trim()) {
      wx.showToast({ title: '请输入邀请码', icon: 'none' });
      return;
    }
    if (!name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    this.setData({ isJoining: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'joinFamily',
        data: {
          inviteCode: inviteCode.trim(),
          name: name.trim(),
          role,
          message: message.trim()
        }
      });
      this.setData({ isJoining: false });
      if (res.result.code === 0) {
        if (res.result.data?.status === 'active') {
          await app.refreshUserState();
          wx.switchTab({ url: '/pages/index/index' });
          return;
        }
        wx.showModal({
          title: '申请已提交',
          content: '请等待家庭管理员审核通过后即可加入',
          showCancel: false,
          success: () => wx.navigateBack()
        });
      } else {
        wx.showToast({ title: res.result.msg || '加入失败', icon: 'none' });
      }
    } catch (err) {
      this.setData({ isJoining: false });
      console.error('加入失败:', err);
      wx.showToast({ title: '加入失败', icon: 'none' });
    }
  },

  onCopyCode() {
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  onSaveImage() {
    if (!this.data.qrCodeUrl) {
      wx.showToast({ title: '二维码未生成', icon: 'none' });
      return;
    }
    wx.downloadFile({
      url: this.data.qrCodeUrl,
      success: (res) => {
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success: () => wx.showToast({ title: '已保存', icon: 'success' }),
          fail: () => wx.showToast({ title: '保存失败', icon: 'none' })
        });
      }
    });
  },

  onShare() {
    // 通过 onShareAppMessage 触发
  },

  onShareAppMessage() {
    return {
      title: `加入我们的家庭：${this.data.familyInfo?.name || '日程帮'}`,
      path: `/pages/join-family/join-family?inviteCode=${this.data.inviteCode}`
    };
  }
});
