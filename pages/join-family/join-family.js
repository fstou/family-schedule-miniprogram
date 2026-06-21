// pages/join-family/join-family.js
const app = getApp();

Page({
  data: {
    inviteCode: '',
    name: '',
    role: 'father',
    roleOptions: [
      { value: 'father', label: '爸爸' },
      { value: 'mother', label: '妈妈' },
      { value: 'grandfather_p', label: '爷爷' },
      { value: 'grandmother_p', label: '奶奶' },
      { value: 'grandfather_m', label: '姥爷' },
      { value: 'grandmother_m', label: '姥姥' },
      { value: 'other', label: '其他' }
    ],
    isJoining: false
  },

  onLoad(options) {
    // 从二维码扫码进入，scene 参数包含邀请码
    if (options.scene) {
      const scene = decodeURIComponent(options.scene);
      this.setData({ inviteCode: scene.toUpperCase() });
    }
    // 从其他页面直接传参
    if (options.inviteCode) {
      this.setData({ inviteCode: options.inviteCode.toUpperCase() });
    }
  },

  // 输入邀请码
  onInputCode(e) {
    this.setData({ inviteCode: e.detail.value.toUpperCase() });
  },

  // 输入姓名
  onInputName(e) {
    this.setData({ name: e.detail.value });
  },

  // 选择角色
  onSelectRole(e) {
    const role = e.currentTarget.dataset.role;
    this.setData({ role });
  },

  // 加入家庭
  async onJoin() {
    if (!this.data.inviteCode || this.data.inviteCode.length !== 6) {
      wx.showToast({ title: '请输入6位邀请码', icon: 'none' });
      return;
    }
    if (!this.data.name.trim()) {
      wx.showToast({ title: '请输入您的姓名', icon: 'none' });
      return;
    }

    if (this.data.isJoining) return;
    this.setData({ isJoining: true });

    try {
      const res = await wx.cloud.callFunction({
        name: 'joinFamily',
        data: {
          inviteCode: this.data.inviteCode,
          name: this.data.name.trim(),
          role: this.data.role
        }
      });

      if (res.result.code === 0) {
        // 立即存储 joinFamily 返回的 familyToken
        const data = res.result.data;
        if (data.familyId) app.globalData.familyId = data.familyId;
        if (data.familyToken) app.globalData.familyToken = data.familyToken;
        // 刷新全局数据（会从 initFamily 获取完整信息）
        await app.refreshAfterOnboarding();
        wx.showToast({ title: '加入成功', icon: 'success' });
        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' });
        }, 1500);
      } else {
        wx.showToast({ title: res.result.msg || '加入失败', icon: 'none' });
        this.setData({ isJoining: false });
      }
    } catch (err) {
      console.error('加入家庭失败:', err);
      wx.showToast({ title: '加入失败', icon: 'none' });
      this.setData({ isJoining: false });
    }
  }
});
