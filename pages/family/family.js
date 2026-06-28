// pages/family/family.js
const app = getApp();
const dateUtil = require('../../utils/dateUtil');
const colorUtil = require('../../utils/colorUtil');
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    family: null,
    members: [],
    children: [],
    pendingApprovals: [],
    stats: {
      memberCount: 0,
      childCount: 0,
      weekActivityCount: 0
    },
    colorOptions: colorUtil.CHILD_COLORS,
    newChild: {
      name: '',
      school: '',
      grade: '',
      color: colorUtil.CHILD_COLORS[0]
    },
    isSavingChild: false,
    showChildForm: false,
    loading: true
  },

  async onLoad() {
    await app.waitForInit();
    await this.loadData();
  },

  async onShow() {
    await app.waitForInit();
    await this.loadData();
  },

  async loadData() {
    if (!app.globalData.familyId || !app.globalData.familyToken) return;
    this.setData({ loading: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      if (res.result.code === 0) {
        const { family, members, children } = res.result.data;
        const parents = await avatarUtil.resolveAvatarUrls(members
          .filter(m => m.role !== 'child')
          .map(member => ({ ...member, shortName: this.getShortName(member.name) })));
        const kids = await avatarUtil.resolveAvatarUrls(
          (children || []).map(child => ({ ...child, shortName: this.getShortName(child.name) }))
        );
        const pending = members.filter(m => m.status === 'pending');

        const weekActivityCount = await this.loadWeekActivityCount();
        const hasChildDraft = !!(
          this.data.newChild.name.trim() ||
          this.data.newChild.school.trim() ||
          this.data.newChild.grade.trim()
        );
        const nextData = {
          family,
          members: parents,
          children: kids,
          pendingApprovals: pending,
          stats: {
            memberCount: parents.length,
            childCount: kids.length,
            weekActivityCount
          },
          loading: false
        };
        if (!hasChildDraft) {
          nextData.newChild = this.createEmptyChild(kids);
        }
        this.setData(nextData);
      }
    } catch (err) {
      console.error('加载家庭信息失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  onInvite() {
    wx.navigateTo({ url: '/pages/join-family/join-family?mode=invite' });
  },

  onMemberTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/member-edit/member-edit?id=${id}` });
  },

  onChildTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/child-edit/child-edit?id=${id}` });
  },

  onInputChildName(e) {
    this.setData({ 'newChild.name': e.detail.value });
  },

  onInputChildSchool(e) {
    this.setData({ 'newChild.school': e.detail.value });
  },

  onInputChildGrade(e) {
    this.setData({ 'newChild.grade': e.detail.value });
  },

  onSelectChildColor(e) {
    this.setData({ 'newChild.color': e.currentTarget.dataset.color });
  },

  onToggleChildForm() {
    this.setData({ showChildForm: !this.data.showChildForm });
  },

  async onAddChild() {
    if (this.data.isSavingChild) return;
    const child = this.data.newChild;
    const name = child.name.trim();
    if (!name) {
      wx.showToast({ title: '请输入孩子姓名', icon: 'none' });
      return;
    }
    if (!app.globalData.familyId || !app.globalData.familyToken) {
      wx.showToast({ title: '请先创建或加入家庭', icon: 'none' });
      return;
    }

    this.setData({ isSavingChild: true });
    wx.showLoading({ title: '添加中...' });
    try {
      const payload = {
        familyId: app.globalData.familyId,
        familyToken: app.globalData.familyToken,
        name,
        school: child.school.trim(),
        grade: child.grade.trim(),
        color: child.color
      };
      const res = await wx.cloud.callFunction({
        name: 'addChild',
        data: payload
      });
      wx.hideLoading();

      if (res.result.code !== 0) {
        wx.showToast({ title: res.result.msg || '添加失败', icon: 'none' });
        this.setData({ isSavingChild: false });
        return;
      }

      const savedChild = {
        ...payload,
        _id: res.result.data && res.result.data._id,
        shortName: this.getShortName(name)
      };
      const children = await avatarUtil.resolveAvatarUrls([...this.data.children, savedChild]);
      this.setData({
        children,
        'stats.childCount': children.length,
        newChild: this.createEmptyChild(children),
        showChildForm: false,
        isSavingChild: false
      });
      wx.showToast({ title: '已添加', icon: 'success' });
    } catch (err) {
      wx.hideLoading();
      console.error('添加孩子失败:', err);
      wx.showToast({ title: '添加失败', icon: 'none' });
      this.setData({ isSavingChild: false });
    }
  },

  onApproval() {
    wx.navigateTo({ url: '/pages/member-approval/member-approval' });
  },

  onCopyCode() {
    wx.setClipboardData({
      data: this.data.family.inviteCode,
      success: () => wx.showToast({ title: '已复制', icon: 'success' })
    });
  },

  async loadWeekActivityCount() {
    try {
      const today = dateUtil.getToday();
      const range = dateUtil.getWeekRange(today);
      const res = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          startDate: range.start,
          endDate: range.end
        }
      });
      return res.result.code === 0 ? (res.result.data || []).length : 0;
    } catch (err) {
      console.error('加载本周活动统计失败:', err);
      return 0;
    }
  },

  getShortName(name = '') {
    const chars = Array.from(name);
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  },

  getNextChildColor(children = this.data.children) {
    return colorUtil.generateChildColor((children || []).map(child => child.color).filter(Boolean));
  },

  createEmptyChild(children = this.data.children) {
    return {
      name: '',
      school: '',
      grade: '',
      color: this.getNextChildColor(children)
    };
  }
});
