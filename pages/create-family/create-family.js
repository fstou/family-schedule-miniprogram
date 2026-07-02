// pages/create-family/create-family.js
const app = getApp();
const colorUtil = require('../../utils/colorUtil');
const constants = require('../../utils/constants');

Page({
  data: {
    currentStep: 1,       // 当前步骤 1/2/3
    familyName: '',       // 家庭名称
    creatorRole: 'father',
    roleOptions: constants.ROLE_OPTIONS.filter(role => role.value !== 'parent'),
    children: [],         // 已添加的小孩列表
    newChild: {           // 正在编辑的小孩信息
      name: '',
      avatar: '',
      avatarUrl: '',
      school: '',
      grade: '',
      color: colorUtil.CHILD_COLORS[0]
    },
    inviteCode: '',       // 邀请码
    qrCodeUrl: '/images/invite-qrcode.jpg',  // 测试项4：默认使用本地静态二维码
    colorOptions: colorUtil.CHILD_COLORS,
    isCreating: false,    // 是否正在创建家庭
    isSaving: false       // 是否正在保存小孩
  },

  // 步骤1：输入家庭名称
  onInputFamilyName(e) {
    this.setData({ familyName: e.detail.value });
  },

  onSelectCreatorRole(e) {
    this.setData({ creatorRole: e.currentTarget.dataset.role });
  },

  // 步骤1：下一步
  async onNextStep1() {
    if (!this.data.familyName.trim()) {
      wx.showToast({ title: '请输入家庭名称', icon: 'none' });
      return;
    }

    if (this.data.isCreating) return;
    this.setData({ isCreating: true });

    try {
      const res = await wx.cloud.callFunction({
        name: 'initFamily',
        data: {
          action: 'create',
          familyName: this.data.familyName.trim(),
          creatorRole: this.data.creatorRole
        }
      });

      console.log('[create-family] initFamily 返回:', JSON.stringify(res.result));

      if (res.result.code === 0) {
        const data = res.result.data;
        // 更新全局数据
        app.globalData.userInfo = data.user;
        app.globalData.familyId = data.familyId;
        app.globalData.familyToken = data.familyToken || '';
        app.globalData.isNewUser = false;

        this.setData({
          inviteCode: data.inviteCode,
          currentStep: 2,
          isCreating: false
        });
      } else {
        const errMsg = res.result.msg || '创建失败';
        console.error('[create-family] 创建失败, code:', res.result.code, 'msg:', errMsg, 'step:', res.result.step, 'detail:', res.result.detail);
        wx.showModal({
          title: '创建失败',
          content: errMsg + (res.result.detail ? '\n\n详情: ' + res.result.detail : '') + '\n\n请确认云函数 initFamily 已上传部署，且数据库集合已初始化',
          showCancel: false
        });
        this.setData({ isCreating: false });
      }
    } catch (err) {
      console.error('创建家庭失败:', err);
      // 区分不同类型的调用错误
      let errorMsg = '创建失败';
      if (err.errMsg) {
        if (err.errMsg.indexOf('FunctionName parameter could not be found') !== -1) {
          errorMsg = '云函数 initFamily 未部署，请在微信开发者工具中右键 cloudfunctions/initFamily → 上传并部署';
        } else if (err.errMsg.indexOf('cloud function execution error') !== -1) {
          errorMsg = '云函数执行异常: ' + (err.message || err.errMsg);
        } else {
          errorMsg = err.errMsg;
        }
      }
      wx.showModal({
        title: '调用失败',
        content: errorMsg + '\n\n常见原因:\n1. 云函数未部署\n2. 云开发环境未初始化\n3. 网络异常',
        showCancel: false
      });
      this.setData({ isCreating: false });
    }
  },

  // 步骤2：小孩姓名输入
  onInputChildName(e) {
    this.setData({ 'newChild.name': e.detail.value });
  },

  // 步骤2：学校输入
  onInputChildSchool(e) {
    this.setData({ 'newChild.school': e.detail.value });
  },

  // 步骤2：年级输入
  onInputChildGrade(e) {
    this.setData({ 'newChild.grade': e.detail.value });
  },

  // 步骤2：选择颜色
  onSelectColor(e) {
    const color = e.currentTarget.dataset.color;
    this.setData({ 'newChild.color': color });
  },

  // 步骤2：选择头像照片
  onChooseAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFiles[0].tempFilePath;
        this.setData({ 'newChild.avatarUrl': tempFilePath });
      }
    });
  },

  // 步骤2：添加小孩到列表
  async onAddChild() {
    const child = this.data.newChild;
    if (!child.name.trim()) {
      wx.showToast({ title: '请输入小孩姓名', icon: 'none' });
      return;
    }

    // 如果有头像需要先上传
    let avatarFileID = '';
    if (child.avatarUrl && !child.avatarUrl.startsWith('cloud://')) {
      try {
        const cloudPath = `avatars/child_${Date.now()}.png`;
        const uploadRes = await wx.cloud.uploadFile({
          cloudPath: cloudPath,
          filePath: child.avatarUrl
        });
        avatarFileID = uploadRes.fileID;
      } catch (err) {
        console.error('头像上传失败:', err);
        // 头像上传失败不阻塞流程
      }
    }

    const newChildData = {
      name: child.name.trim(),
      avatar: avatarFileID,
      avatarUrl: child.avatarUrl,
      school: child.school.trim(),
      grade: child.grade.trim(),
      color: child.color
    };

    this.setData({
      children: [...this.data.children, newChildData],
      newChild: {
        name: '',
        avatar: '',
        avatarUrl: '',
        school: '',
        grade: '',
        color: this.getNextColor()
      }
    });
  },

  // 获取下一个可用颜色
  getNextColor() {
    const usedColors = this.data.children.map(c => c.color);
    return colorUtil.generateChildColor(usedColors);
  },

  // 步骤2：删除已添加的小孩
  onRemoveChild(e) {
    const index = e.currentTarget.dataset.index;
    const children = [...this.data.children];
    children.splice(index, 1);
    this.setData({ children });
  },

  // 步骤2：下一步（保存所有小孩）
  async onNextStep2() {
    if (this.data.isSaving) return;

    // 如果有未保存的小孩信息，先添加
    if (this.data.newChild.name.trim()) {
      await this.onAddChild();
    }

    this.setData({ isSaving: true });

    try {
      // 批量保存小孩到数据库
      const saveErrors = [];
      for (const child of this.data.children) {
        if (!child._id) {
          const res = await wx.cloud.callFunction({
            name: 'addChild',
            data: {
              ...child,
              familyId: app.globalData.familyId,
              familyToken: app.globalData.familyToken
            }
          });
          if (res.result.code !== 0) {
            saveErrors.push(`${child.name}: ${res.result.msg || '未知错误'}`);
          } else {
            child._id = res.result.data && res.result.data._id;
          }
        }
      }

      this.setData({ children: this.data.children });

      // 如果有保存失败的小孩，停止流程并提示
      if (saveErrors.length > 0) {
        wx.showToast({ title: `保存失败: ${saveErrors[0]}`, icon: 'none', duration: 3000 });
        this.setData({ isSaving: false });
        return;
      }

      // 生成二维码
      let qrCodeUrl = '';
      try {
        const qrRes = await wx.cloud.callFunction({
          name: 'getInviteQRCode',
          data: { inviteCode: this.data.inviteCode }
        });
        if (qrRes.result.code === 0) {
          // 获取临时链接用于展示
          const tempUrlRes = await wx.cloud.getTempFileURL({
            fileList: [qrRes.result.data.fileID]
          });
          if (tempUrlRes.fileList && tempUrlRes.fileList.length > 0) {
            qrCodeUrl = tempUrlRes.fileList[0].tempFileURL;
          }
        }
      } catch (err) {
        console.error('二维码生成失败（开发阶段可忽略）:', err);
        // 二维码生成失败不阻塞流程
      }

      this.setData({
        currentStep: 3,
        qrCodeUrl: qrCodeUrl,
        isSaving: false
      });

    } catch (err) {
      console.error('保存小孩信息失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
      this.setData({ isSaving: false });
    }
  },

  // 步骤3：复制邀请码
  onCopyCode() {
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => {
        wx.showToast({ title: '已复制邀请码', icon: 'success' });
      }
    });
  },

  // 步骤3：完成创建
  async onComplete() {
    // 先刷新全局数据，确保 familyId / userInfo 同步后再跳转
    await app.refreshAfterOnboarding();
    wx.switchTab({ url: '/pages/index/index' });
  }
});
