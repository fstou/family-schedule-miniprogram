// pages/family/family.js
const app = getApp();

// 角色中文映射（与 edit.js / detail.js / index.js 保持一致）
const ROLE_MAP = {
  'parent': '家长',
  'father': '爸爸',
  'mother': '妈妈',
  'grandparent': '长辈',
  'grandfather_p': '爷爷',
  'grandmother_p': '奶奶',
  'grandfather_m': '姥爷',
  'grandmother_m': '姥姥',
  'other': '其他'
};

Page({
  data: {
    familyName: '',
    inviteCode: '',
    creatorId: '',
    hasFamily: true,
    children: [],
    parents: [],
    grandparents: []
  },

  async onLoad() {
    await app.waitForInit();
    this.loadFamilyInfo();
  },

  async onShow() {
    await app.waitForInit();
    this.loadFamilyInfo();
  },

  // 加载家庭信息
  async loadFamilyInfo() {
    if (!app.globalData.familyId || !app.globalData.familyToken) {
      this.setData({ hasFamily: false });
      return;
    }
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          type: 'all',
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      if (res.result.code === 0) {
        const { family, members, children: familyChildren } = res.result.data;

        // 分类成员（兼容新旧角色）
        const children = familyChildren || [];
        const parents = members.filter(m =>
          m.role === 'parent' || m.role === 'father' || m.role === 'mother'
        ).map(m => ({
          ...m,
          roleLabel: ROLE_MAP[m.role] || m.role
        }));
        const grandparents = members.filter(m =>
          m.role === 'grandparent' ||
          m.role === 'grandfather_p' || m.role === 'grandmother_p' ||
          m.role === 'grandfather_m' || m.role === 'grandmother_m' ||
          m.role === 'other'
        ).map(m => ({
          ...m,
          roleLabel: ROLE_MAP[m.role] || m.role
        }));

        this.setData({
          familyName: family ? family.name : '',
          inviteCode: family ? family.inviteCode : '',
          creatorId: family ? family.createdBy : '',
          hasFamily: !!family,
          children,
          parents,
          grandparents
        });
      }
    } catch (err) {
      console.error('加载家庭信息失败:', err);
      this.setData({ hasFamily: false });
    }
  },

  // 添加小孩
  onAddChild() {
    if (!this.data.hasFamily) {
      wx.showToast({ title: '请先创建或加入家庭', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/child-edit/child-edit'
    });
  },

  // 编辑小孩
  onEditChild(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/child-edit/child-edit?id=${id}`
    });
  },

  // 创建家庭 - 导航到创建家庭向导
  onCreateFamily() {
    wx.navigateTo({
      url: '/pages/create-family/create-family'
    });
  },

  // 加入家庭 - 导航到加入家庭页
  onJoinFamily() {
    wx.navigateTo({
      url: '/pages/join-family/join-family'
    });
  },

  // 复制邀请码
  onCopyCode() {
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => {
        wx.showToast({ title: '已复制', icon: 'success' });
      }
    });
  }
});
