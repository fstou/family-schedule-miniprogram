// pages/child-bind/child-bind.js
const app = getApp();
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    code: '',
    preview: null,
    avatarUrl: '',
    loading: false,
    binding: false,
    errorMsg: ''
  },

  async onLoad(options) {
    await app.waitForInit();
    const code = this.normalizeCode(options.code || options.scene || '');
    if (code) {
      this.setData({ code });
      this.loadPreview();
    }
  },

  normalizeCode(value = '') {
    return decodeURIComponent(value).replace(/\s/g, '').toUpperCase();
  },

  onInputCode(e) {
    this.setData({
      code: this.normalizeCode(e.detail.value),
      errorMsg: ''
    });
  },

  async loadPreview() {
    const code = this.data.code.trim();
    if (!code) {
      wx.showToast({ title: '请输入绑定码', icon: 'none' });
      return;
    }

    this.setData({ loading: true, errorMsg: '', preview: null, avatarUrl: '' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'bindChildWechat',
        data: {
          action: 'preview',
          code
        }
      });

      if (res.result.code !== 0) {
        this.setData({ errorMsg: res.result.msg || '绑定邀请无效' });
        return;
      }

      const preview = res.result.data || {};
      let avatarUrl = '';
      if (preview.childAvatar) {
        const resolved = await avatarUtil.resolveAvatarUrls([{ avatar: preview.childAvatar }]);
        avatarUrl = resolved[0]?.avatarUrl || '';
      }
      this.setData({ preview, avatarUrl });
    } catch (err) {
      console.error('加载绑定邀请失败:', err);
      this.setData({ errorMsg: '加载失败，请稍后重试' });
    } finally {
      this.setData({ loading: false });
    }
  },

  onBindWechat() {
    if (!this.data.preview) {
      this.loadPreview();
      return;
    }

    wx.showModal({
      title: '确认绑定',
      content: `将当前微信绑定为“${this.data.preview.childName}”，之后可用这个微信登录日程帮。`,
      confirmText: '确认绑定',
      confirmColor: '#FF7A5C',
      success: async (modalRes) => {
        if (!modalRes.confirm) return;
        await this.confirmBind();
      }
    });
  },

  async confirmBind() {
    if (this.data.binding) return;
    this.setData({ binding: true });
    wx.showLoading({ title: '绑定中...' });

    try {
      const res = await wx.cloud.callFunction({
        name: 'bindChildWechat',
        data: {
          action: 'bind',
          code: this.data.code.trim()
        }
      });
      wx.hideLoading();

      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg || '绑定失败', icon: 'none' });
        this.setData({ binding: false });
        return;
      }

      await app.refreshUserState();
      wx.showToast({ title: '绑定成功', icon: 'success' });
      setTimeout(() => {
        wx.switchTab({ url: '/pages/index/index' });
      }, 800);
    } catch (err) {
      wx.hideLoading();
      console.error('绑定失败:', err);
      wx.showToast({ title: '绑定失败', icon: 'none' });
      this.setData({ binding: false });
    }
  }
});
