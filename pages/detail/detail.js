// pages/detail/detail.js
const app = getApp();
const colorUtil = require('../../utils/colorUtil');
const repeatUtil = require('../../utils/repeatUtil');

// 系统预置角色
const ROLE_LABEL_MAP = {
  'father': '爸爸',
  'mother': '妈妈',
  'grandfather_p': '爷爷',
  'grandmother_p': '奶奶',
  'grandfather_m': '姥爷',
  'grandmother_m': '姥姥',
  'aunt': '阿姨',
  'other': '其他'
};

Page({
  data: {
    activityId: '',
    activity: null,
    children: [],          // 关联的小孩列表
    assignees: [],         // 接送人信息
    typeName: '',
    typeColor: '',
    repeatText: '',
    loading: true
  },

  async onLoad(options) {
    await app.waitForInit();
    if (options.id) {
      this.setData({ activityId: options.id });
      this.loadActivity(options.id);
    }
  },

  async onShow() {
    await app.waitForInit();
    if (this.data.activityId) {
      this.loadActivity(this.data.activityId);
    }
  },

  // 加载活动详情
  async loadActivity(id) {
    if (!app.globalData.familyId || !app.globalData.familyToken) return;
    this.setData({ loading: true });
    try {
      const res = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          activityId: id,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });

      if (res.result.code === 0 && res.result.data.length > 0) {
        const activity = res.result.data[0];
        const typeColor = colorUtil.getTypeColor(activity.type);
        const typeName = activity.typeName || this.getTypeName(activity.type);
        const repeatText = repeatUtil.getRepeatText(activity.repeatType, activity.repeatDays);

        // 获取关联的小孩列表（支持 childIds 数组和旧 childId）
        let childIds = activity.childIds || [];
        if (childIds.length === 0 && activity.childId) {
          childIds = [activity.childId];
        }

        const children = [];
        for (let i = 0; i < childIds.length; i++) {
          try {
            const childRes = await wx.cloud.callFunction({
              name: 'getFamilyMembers',
              data: {
                type: 'child',
                childId: childIds[i],
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });
            if (childRes.result.code === 0 && childRes.result.data) {
              children.push(childRes.result.data);
            }
          } catch (e) {
            console.error('获取小孩信息失败:', e);
          }
        }

        // 获取接送人信息（新格式：assigneeRoles）
        let assignees = [];
        if (activity.assigneeRoles && activity.assigneeRoles.length > 0) {
          assignees = activity.assigneeRoles.map(ar => ({
            name: ar.name || '',
            role: ar.role || '',
            roleLabel: ROLE_LABEL_MAP[ar.role] || ar.role || '其他'
          }));
        } else if (activity.assigneeIds && activity.assigneeIds.length > 0) {
          // 旧数据兼容
          try {
            const memberRes = await wx.cloud.callFunction({
              name: 'getFamilyMembers',
              data: {
                memberIds: activity.assigneeIds,
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });
            if (memberRes.result.code === 0) {
              assignees = memberRes.result.data.map(m => ({
                name: m.name || '',
                role: m.role || '',
                roleLabel: ROLE_LABEL_MAP[m.role] || m.role || '其他'
              }));
            }
          } catch (e) {
            console.error('获取接送人信息失败:', e);
          }
        }

        this.setData({
          activity,
          children,
          assignees,
          typeName,
          typeColor,
          repeatText,
          loading: false
        });

        wx.setNavigationBarTitle({ title: activity.title });
      }
    } catch (err) {
      console.error('加载活动详情失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  // 编辑活动
  onEdit() {
    wx.navigateTo({
      url: `/pages/edit/edit?id=${this.data.activityId}`
    });
  },

  // 删除活动
  onDelete() {
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个活动吗？',
      confirmColor: '#F44336',
      success: async (modalRes) => {
        if (modalRes.confirm) {
          try {
            const delRes = await wx.cloud.callFunction({
              name: 'deleteActivity',
              data: {
                id: this.data.activityId,
                mode: 'all',
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken,
                memberId: app.globalData.userInfo ? app.globalData.userInfo._id : ''
              }
            });
            if (delRes.result.code === 0) {
              wx.showToast({ title: '删除成功', icon: 'success' });
              setTimeout(() => { wx.navigateBack(); }, 1500);
            }
          } catch (err) {
            console.error('删除失败:', err);
            wx.showToast({ title: '删除失败', icon: 'none' });
          }
        }
      }
    });
  },

  // 获取活动类型中文名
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
