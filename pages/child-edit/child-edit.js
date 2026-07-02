// pages/child-edit/child-edit.js
const app = getApp();
const colorUtil = require('../../utils/colorUtil');

Page({
  data: {
    isEdit: false,
    mode: 'edit',               // 测试项10：查看/编辑模式
    isAdmin: false,             // 测试项10：当前用户是否管理员
    childId: '',
    colorOptions: colorUtil.CHILD_COLORS,
    usedColors: [],
    form: {
      name: '',
      school: '',
      grade: '',
      color: colorUtil.CHILD_COLORS[0],
      notes: ''
    },
    avatarUrl: '',
    avatarFileID: '',
    avatarChanged: false,
    isWechatBound: false,
    bindInvite: null,
    isCreatingBindInvite: false
  },

  async onLoad(options) {
    await app.waitForInit();
    // 测试项10：判断当前用户是否管理员
    const currentUser = app.globalData.userInfo || {};
    const isAdmin = currentUser.role === 'father' || currentUser.role === 'mother' || currentUser.isAdmin === true;
    if (options.id) {
      // 测试项10：从 family 页进入时传 mode=view
      const mode = options.mode || 'view';
      this.setData({
        isEdit: true,
        mode,
        isAdmin,
        childId: options.id
      });
      this.loadChild(options.id);
      wx.setNavigationBarTitle({ title: mode === 'view' ? '孩子信息' : '编辑小孩信息' });
    } else {
      this.setData({ isAdmin });
      wx.setNavigationBarTitle({ title: '添加小孩' });
    }

    this.loadUsedColors();
  },

  // 加载已使用的颜色
  async loadUsedColors() {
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
        const usedColors = res.result.data.map(c => c.color);
        this.setData({ usedColors });

        // 如果是新增模式，自动分配未使用的颜色
        if (!this.data.isEdit) {
          const availableColor = colorUtil.generateChildColor(usedColors);
          this.setData({ 'form.color': availableColor });
        }
      }
    } catch (err) {
      console.error('加载颜色失败:', err);
    }
  },

  // 加载小孩信息（编辑模式）
  async loadChild(id) {
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          type: 'child',
          childId: id,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0) {
        const child = res.result.data;
        this.setData({
          form: {
            name: child.name || '',
            school: child.school || '',
            grade: child.grade || '',
            color: child.color || colorUtil.CHILD_COLORS[0],
            notes: child.notes || ''
          },
          avatarFileID: child.avatar || '',
          avatarUrl: child.avatar || '',  // 如果有云存储头像，先设为fileID，后续转临时URL
          isWechatBound: child.wechatBindStatus === 'bound' && !!child.wechatOpenId,
          bindInvite: null
        });

        // 获取云存储头像的临时链接
        if (child.avatar && child.avatar.startsWith('cloud://')) {
          this.loadAvatarUrl(child.avatar);
        }
      }
    } catch (err) {
      console.error('加载小孩信息失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // 获取云存储头像临时链接
  async loadAvatarUrl(fileID) {
    try {
      const res = await wx.cloud.getTempFileURL({ fileList: [fileID] });
      if (res.fileList && res.fileList.length > 0) {
        this.setData({ avatarUrl: res.fileList[0].tempFileURL });
      }
    } catch (err) {
      console.error('获取头像链接失败:', err);
    }
  },

  // 测试项10：进入编辑态
  onEnterEdit() {
    this.setData({ mode: 'edit' });
    wx.setNavigationBarTitle({ title: '编辑小孩信息' });
  },

  // 测试项10：取消编辑，回到查看态
  onCancelEdit() {
    this.setData({ mode: 'view' });
    wx.setNavigationBarTitle({ title: '孩子信息' });
    this.loadChild(this.data.childId);
  },

  // 选择头像照片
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

  // 上传头像到云存储
  async uploadAvatar(tempFilePath) {
    const cloudPath = `avatars/child_${Date.now()}.png`;
    const uploadRes = await wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath
    });
    return uploadRes.fileID;
  },

  // 输入姓名
  onInputName(e) {
    this.setData({ 'form.name': e.detail.value });
  },

  // 输入学校
  onInputSchool(e) {
    this.setData({ 'form.school': e.detail.value });
  },

  // 输入年级
  onInputGrade(e) {
    this.setData({ 'form.grade': e.detail.value });
  },

  // 选择颜色
  onSelectColor(e) {
    const color = e.currentTarget.dataset.color;
    this.setData({ 'form.color': color });
  },

  // 输入备注
  onInputNotes(e) {
    this.setData({ 'form.notes': e.detail.value });
  },

  async onCreateBindInvite() {
    if (!this.data.isEdit || !this.data.childId) {
      wx.showToast({ title: '请先保存孩子信息', icon: 'none' });
      return;
    }
    if (this.data.isCreatingBindInvite) return;

    this.setData({ isCreatingBindInvite: true });
    wx.showLoading({ title: '生成中...' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'bindChildWechat',
        data: {
          action: 'createInvite',
          childId: this.data.childId,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      wx.hideLoading();

      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg || '生成失败', icon: 'none' });
        this.setData({ isCreatingBindInvite: false });
        return;
      }

      this.setData({
        bindInvite: res.result.data,
        isCreatingBindInvite: false
      });
      wx.showToast({ title: '已生成绑定邀请', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      console.error('生成绑定邀请失败:', err);
      wx.showToast({ title: '生成失败', icon: 'none' });
      this.setData({ isCreatingBindInvite: false });
    }
  },

  onCopyBindCode() {
    if (!this.data.bindInvite?.code) return;
    wx.setClipboardData({
      data: this.data.bindInvite.code,
      success: () => wx.showToast({ title: '已复制绑定码', icon: 'success' })
    });
  },

  onUnbindWechat() {
    wx.showModal({
      title: '解绑孩子微信',
      content: '解绑后，孩子将不能再用自己的微信登录日程帮。可以之后重新生成绑定邀请。',
      confirmText: '确认解绑',
      confirmColor: '#E8587C',
      success: async (modalRes) => {
        if (!modalRes.confirm) return;
        await this.confirmUnbindWechat();
      }
    });
  },

  async confirmUnbindWechat() {
    wx.showLoading({ title: '解绑中...' });
    try {
      const res = await wx.cloud.callFunction({
        name: 'bindChildWechat',
        data: {
          action: 'unbind',
          childId: this.data.childId,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      wx.hideLoading();

      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg || '解绑失败', icon: 'none' });
        return;
      }

      this.setData({
        isWechatBound: false,
        bindInvite: null
      });
      wx.showToast({ title: '已解绑', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      console.error('解绑失败:', err);
      wx.showToast({ title: '解绑失败', icon: 'none' });
    }
  },

  onShareAppMessage(e = {}) {
    if (e.from === 'button' && e.target?.dataset?.share === 'childBind' && this.data.bindInvite?.code) {
      return {
        title: `邀请${this.data.form.name || '孩子'}绑定日程帮`,
        path: `/pages/child-bind/child-bind?code=${this.data.bindInvite.code}`
      };
    }
    return {
      title: '日程帮',
      path: '/pages/welcome/welcome'
    };
  },

  // 保存
  async onSave() {
    if (!this.data.form.name) {
      wx.showToast({ title: '请输入小孩姓名或昵称', icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });

    try {
      // 如果头像有变更，先上传
      let avatarFileID = this.data.avatarFileID;
      if (this.data.avatarChanged && this.data.avatarUrl) {
        try {
          avatarFileID = await this.uploadAvatar(this.data.avatarUrl);
        } catch (err) {
          console.error('头像上传失败:', err);
          // 头像上传失败不阻塞保存
        }
      }

      const saveData = {
        ...this.data.form,
        avatar: avatarFileID,
        familyId: app.globalData.familyId,
        familyToken: app.globalData.familyToken
      };

      let res;
      if (this.data.isEdit) {
        res = await wx.cloud.callFunction({
          name: 'updateChild',
          data: {
            id: this.data.childId,
            ...saveData
          }
        });
      } else {
        res = await wx.cloud.callFunction({
          name: 'addChild',
          data: saveData
        });
      }

      wx.hideLoading();

      if (res.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        // 测试项10：编辑模式下保存后回到查看态
        if (this.data.isEdit) {
          this.setData({ mode: 'view' });
          wx.setNavigationBarTitle({ title: '孩子信息' });
          this.loadChild(this.data.childId);
        } else {
          setTimeout(() => wx.navigateBack(), 1500);
        }
      } else if (res.result.msg === '用户未注册') {
        wx.showModal({
          title: '提示',
          content: '您还未加入家庭，请先创建或加入一个家庭后再添加小孩。',
          confirmText: '去创建',
          success: (modalRes) => {
            if (modalRes.confirm) {
              wx.switchTab({ url: '/pages/family/family' });
            }
          }
        });
      } else {
        wx.showToast({ title: res.result.msg || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('保存失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  // 删除
  onDelete() {
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个小孩的信息吗？关联的活动不会被删除。',
      confirmColor: '#F44336',
      success: async (modalRes) => {
        if (modalRes.confirm) {
          try {
            const delRes = await wx.cloud.callFunction({
              name: 'deleteChild',
              data: {
                id: this.data.childId,
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });

            if (delRes.result.code === 0) {
              wx.showToast({ title: '删除成功', icon: 'success' });
              setTimeout(() => {
                wx.navigateBack();
              }, 1500);
            } else {
              wx.showToast({ title: delRes.result.msg || '删除失败', icon: 'none' });
            }
          } catch (err) {
            console.error('删除失败:', err);
            wx.showToast({ title: '删除失败', icon: 'none' });
          }
        }
      }
    });
  }
});
