// pages/profile/profile.js
const app = getApp();
const dateUtil = require('../../utils/dateUtil');
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    userInfo: null,
    familyName: '',
    roleLabel: '',
    isAdmin: false,
    stats: {
      monthActivity: 0,
      pickupCount: 0,
      totalActivity: 0
    },
    darkMode: false
  },

  async onLoad() {
    await app.waitForInit();
    await this.loadProfile();
  },

  async onShow() {
    await app.waitForInit();
    await this.loadProfile();
  },

  async loadProfile() {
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
      if (res.result.code === 0 && res.result.data.user) {
        const user = (await avatarUtil.resolveAvatarUrls([{
          ...res.result.data.user,
          shortName: this.getShortName(res.result.data.user.name)
        }]))[0] || res.result.data.user;
        const roleMap = {
          'father': '爸爸', 'mother': '妈妈',
          'grandfather_p': '爷爷', 'grandmother_p': '奶奶',
          'grandfather_m': '姥爷', 'grandmother_m': '姥姥',
          'aunt': '阿姨', 'child': '孩子', 'other': '其他'
        };
        this.setData({
          userInfo: user,
          familyName: res.result.data.family?.name || '',
          roleLabel: roleMap[user.role] || user.role || '',
          isAdmin: user.role === 'father' || user.role === 'mother' || user.isAdmin === true
        });
        await this.loadStats(user._id);
      }
    } catch (err) {
      console.error('加载个人资料失败:', err);
    }
  },

  onEditProfile() {
    if (this.data.userInfo) {
      // 测试项7：进入查看态
      wx.navigateTo({ url: `/pages/member-edit/member-edit?id=${this.data.userInfo._id}&mode=view` });
    }
  },

  onSystemSettings() {
    wx.navigateTo({ url: '/pages/system-settings/system-settings' });
  },

  onDarkModeChange(e) {
    this.setData({ darkMode: e.detail.value });
    wx.showToast({ title: '深色模式稍后开放', icon: 'none' });
  },

  onFamilyInfo() {
    wx.switchTab({ url: '/pages/family/family' });
  },

  onActivityHistory() {
    wx.navigateTo({ url: '/pages/activity-history/activity-history' });
  },

  onArchive() {
    wx.navigateTo({ url: '/pages/archive/archive' });
  },

  onExportData() {
    wx.showToast({ title: '导出功能开发中', icon: 'none' });
  },

  onHelp() {
    wx.showToast({ title: '帮助中心建设中', icon: 'none' });
  },

  onAbout() {
    wx.showModal({
      title: '日程帮',
      content: '版本 v1.2.0\n\n日程帮 · 家庭日程协同管理\n让全家人一起管理孩子的日程',
      showCancel: false
    });
  },

  async loadStats(memberId) {
    try {
      const monthRange = dateUtil.getMonthRange(dateUtil.getToday());
      const monthRes = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          startDate: monthRange.start,
          endDate: monthRange.end
        }
      });
      const allRes = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      const monthActivities = monthRes.result.code === 0 ? (monthRes.result.data || []) : [];
      const allActivities = allRes.result.code === 0 ? (allRes.result.data || []) : [];
      const pickupCount = monthActivities.filter(activity => {
        const assigneeIds = activity.assigneeIds || [];
        const roles = activity.assigneeRoles || [];
        return assigneeIds.includes(memberId) ||
          activity.unifiedMemberId === memberId ||
          activity.dropoffMemberId === memberId ||
          activity.pickupMemberId === memberId ||
          activity.dropoffAssigneeId === memberId ||
          activity.pickupAssigneeId === memberId ||
          roles.some(role => role.memberId === memberId);
      }).length;

      this.setData({
        stats: {
          monthActivity: monthActivities.length,
          pickupCount,
          totalActivity: allActivities.length
        }
      });
    } catch (err) {
      console.error('加载个人统计失败:', err);
    }
  },

  getShortName(name = '') {
    const chars = Array.from(name || '');
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  }
});
