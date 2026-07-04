// pages/member-edit/member-edit.js
const app = getApp();
const constants = require('../../utils/constants');
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    memberId: '',
    isEdit: false,
    mode: 'view',               // 测试项7/8：查看/编辑模式
    isSelf: false,              // 测试项7/8：是否编辑自己
    currentIsAdmin: false,      // 测试项8：当前用户是否管理员
    name: '',
    shortName: '',
    role: 'father',
    roleOptions: constants.ROLE_OPTIONS,
    phone: '',
    isAdmin: false,
    children: [],
    selectedChildIds: [],
    avatarColor: '#5B9BD5',
    avatarUrl: '',
    avatarFileID: '',
    avatarChanged: false,
    isChildAccount: false,
    roleLabel: ''
  },

  async onLoad(options) {
    await app.waitForInit();
    // 测试项7/8：接收模式参数，判断当前用户身份
    const currentUser = app.globalData.userInfo || {};
    const currentIsAdmin = currentUser.role === 'father' || currentUser.role === 'mother' || currentUser.isAdmin === true;
    if (options.id) {
      const isSelf = options.id === currentUser._id;
      this.setData({
        memberId: options.id,
        isEdit: true,
        mode: options.mode || 'view',
        isSelf,
        currentIsAdmin
      });
      await this.loadMember(options.id);
    }
    await this.loadChildren();
  },

  async loadMember(id) {
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          memberIds: [id],
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0 && res.result.data.length > 0) {
        const m = res.result.data[0];
        const memberWithAvatar = (await avatarUtil.resolveAvatarUrls([m]))[0] || m;
        const roleLabel = constants.ROLE_LABEL_MAP[m.role] || m.role || '';
        this.setData({
          name: m.name || '',
          shortName: this.getShortName(m.name || ''),
          role: m.role || 'other',
          roleLabel,
          phone: m.phone || '',
          isAdmin: m.isAdmin === true,
          avatarColor: m.color || '#5B9BD5',
          avatarFileID: m.avatar || '',
          avatarUrl: memberWithAvatar.avatarUrl || '',
          selectedChildIds: m.responsibleChildIds || [],
          isChildAccount: m.role === 'child'
        });
      }
    } catch (err) {
      console.error('加载成员失败:', err);
    }
  },

  async loadChildren() {
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          type: 'children',
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0) {
        const children = await avatarUtil.resolveAvatarUrls(
          (res.result.data || []).map(child => ({
            ...child,
            shortName: this.getShortName(child.name)
          }))
        );
        this.setData({ children });
      }
    } catch (err) {
      console.error('加载孩子失败:', err);
    }
  },

  onInputName(e) {
    this.setData({
      name: e.detail.value,
      shortName: this.getShortName(e.detail.value)
    });
  },
  onInputPhone(e) { this.setData({ phone: e.detail.value }); },

  onChooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        this.setData({
          avatarUrl: tempFilePath,
          avatarChanged: true
        });
      }
    });
  },

  async uploadAvatar(tempFilePath) {
    const cloudPath = `avatars/member_${this.data.memberId || Date.now()}_${Date.now()}.png`;
    const uploadRes = await wx.cloud.uploadFile({
      cloudPath,
      filePath: tempFilePath
    });
    return uploadRes.fileID;
  },

  onSelectRole(e) {
    this.setData({ role: e.currentTarget.dataset.role });
  },

  onSelectPerm(e) {
    const isAdmin = e.currentTarget.dataset.admin === 'true';
    this.setData({ isAdmin });
  },

  onToggleChild(e) {
    const id = e.currentTarget.dataset.id;
    const ids = [...this.data.selectedChildIds];
    const idx = ids.indexOf(id);
    if (idx >= 0) ids.splice(idx, 1);
    else ids.push(id);
    this.setData({ selectedChildIds: ids });
  },

  async onSave() {
    if (!this.data.name.trim()) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中...' });
    try {
      let avatarFileID = this.data.avatarFileID;
      if (this.data.avatarChanged && this.data.avatarUrl) {
        try {
          avatarFileID = await this.uploadAvatar(this.data.avatarUrl);
        } catch (err) {
          console.error('头像上传失败:', err);
        }
      }

      const res = await wx.cloud.callFunction({
        name: 'updateMember',
        data: {
          memberId: this.data.memberId,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          name: this.data.name.trim(),
          role: this.data.role,
          phone: this.data.phone,
          isAdmin: this.data.isAdmin,
          responsibleChildIds: this.data.selectedChildIds,
          avatar: avatarFileID
        }
      });
      wx.hideLoading();
      if (res.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        // 测试项7：保存后回到查看态
        this.setData({ mode: 'view' });
        await this.loadMember(this.data.memberId);
      } else {
        wx.showToast({ title: res.result.msg || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('保存失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  // 测试项7：进入编辑态
  onEnterEdit() {
    this.setData({ mode: 'edit' });
  },

  // 测试项7：取消编辑，回到查看态
  onCancelEdit() {
    this.setData({ mode: 'view' });
    this.loadMember(this.data.memberId);
  },

  // 测试项8：管理员移除成员
  onRemoveMember() {
    const memberName = this.data.name;
    wx.showModal({
      title: '移除成员',
      content: `确认要将 ${memberName} 从家庭中移除吗？移除后该成员将无法查看家庭日程。`,
      confirmColor: '#E8587C',
      confirmText: '确认移除',
      success: async (r) => {
        if (r.confirm) {
          wx.showLoading({ title: '移除中...' });
          try {
            const res = await wx.cloud.callFunction({
              name: 'removeMember',
              data: {
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken,
                memberId: this.data.memberId
              }
            });
            wx.hideLoading();
            if (res.result.code === 0) {
              wx.showToast({ title: '已移除', icon: 'success' });
              setTimeout(() => wx.navigateBack(), 1500);
            } else {
              wx.showToast({ title: res.result.msg, icon: 'none' });
            }
          } catch (err) {
            wx.hideLoading();
            console.error('移除成员失败:', err);
            wx.showToast({ title: '移除失败', icon: 'none' });
          }
        }
      }
    });
  },

  onLeaveFamily() {
    wx.showModal({
      title: '退出家庭',
      content: '确定要退出该家庭吗？退出后将无法查看家庭的活动日程。',
      confirmColor: '#E8587C',
      success: async (r) => {
        if (r.confirm) {
          wx.showLoading({ title: '处理中...' });
          try {
            const res = await wx.cloud.callFunction({
              name: 'leaveFamily',
              data: {
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });
            wx.hideLoading();
            if (res.result.code === 0) {
              wx.showToast({ title: '已退出', icon: 'success' });
              setTimeout(() => {
                wx.redirectTo({ url: '/pages/welcome/welcome' });
              }, 1500);
            }
          } catch (err) {
            wx.hideLoading();
            console.error('退出失败:', err);
          }
        }
      }
    });
  },

  onCancel() {
    wx.navigateBack();
  },

  getShortName(name = '') {
    const chars = Array.from(name);
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  }
});
