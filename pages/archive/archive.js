// pages/archive/archive.js
const app = getApp();
const colorUtil = require('../../utils/colorUtil');

Page({
  data: {
    activities: [],
    groupedActivities: [],
    children: [],
    childOptions: ['全部'],
    childIndex: 0,
    loading: true
  },

  async onLoad() {
    await app.waitForInit();
    await this.loadChildren();
    this.loadArchivedActivities();
  },

  async onShow() {
    await app.waitForInit();
    this.loadArchivedActivities();
  },

  // 加载小孩列表
  async loadChildren() {
    if (!app.globalData.familyId || !app.globalData.familyToken) return;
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
        const names = ['全部', ...res.result.data.map(c => c.name)];
        this.setData({
          children: res.result.data,
          childOptions: names
        });
      }
    } catch (err) {
      console.error('加载小孩列表失败:', err);
    }
  },

  // 加载归档活动
  async loadArchivedActivities() {
    if (!app.globalData.familyId || !app.globalData.familyToken) {
      this.setData({ loading: false, activities: [], groupedActivities: [] });
      return;
    }
    this.setData({ loading: true });
    try {
      const childIndex = Number(this.data.childIndex) || 0;
      const selectedChild = childIndex === 0 ? null : this.data.children[childIndex - 1];
      const childId = selectedChild ? selectedChild._id : null;

      const res = await wx.cloud.callFunction({
        name: 'getArchivedActivities',
        data: {
          childId,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      if (res.result.code === 0) {
        const activities = res.result.data.map(a => ({
          ...a,
          childColor: this.getChildColor(a.childId || (a.childIds && a.childIds[0]) || ''),
          typeColor: colorUtil.getTypeColor(a.type),
          typeName: a.typeName || this.getTypeName(a.type)
        }));

        // 按月份分组
        const grouped = this.groupByMonth(activities);
        this.setData({
          activities,
          groupedActivities: grouped,
          loading: false
        });
      }
    } catch (err) {
      console.error('加载归档活动失败:', err);
      this.setData({ loading: false });
    }
  },

  // 小孩筛选变化
  onChildFilterChange(e) {
    this.setData({ childIndex: Number(e.detail.value) || 0 });
    this.loadArchivedActivities();
  },

  // 点击活动
  onActivityTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}`
    });
  },

  // 按月份分组
  groupByMonth(activities) {
    const groups = {};
    activities.forEach(activity => {
      const month = activity.startDate.substring(0, 7); // YYYY-MM
      if (!groups[month]) {
        groups[month] = {
          month,
          activities: []
        };
      }
      groups[month].activities.push(activity);
    });

    return Object.values(groups).sort((a, b) => b.month.localeCompare(a.month));
  },

  // 获取小孩颜色
  getChildColor(childId) {
    const child = this.data.children.find(c => c._id === childId);
    return child ? child.color : '#999999';
  },

  // 获取类型名称
  getTypeName(type) {
    const typeMap = {
      'school': '上学/放学',
      'class': '辅导课',
      'interest': '兴趣班',
      'family': '家庭活动',
      'other': '其他'
    };
    return typeMap[type] || '其他';
  }
});
