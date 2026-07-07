// pages/detail/detail.js
const app = getApp();
const colorUtil = require('../../utils/colorUtil');
const repeatUtil = require('../../utils/repeatUtil');
const constants = require('../../utils/constants');
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    activityId: '',
    activity: null,
    children: [],
    assignees: [],
    typeName: '',
    typeIcon: '',
    typeColor: '',
    typeBg: '',
    typeFg: '',
    repeatText: '',
    loading: true,
    // 进度统计
    progress: null,
    // 历史记录
    historyList: [],
    // 当前查看日期
    currentDate: '',
    canManageActivity: true
  },

  async onLoad(options) {
    await app.waitForInit();
    if (options.id) {
      this.setData({
        activityId: options.id,
        currentDate: options.date || ''
      });
      this.loadActivity(options.id);
    }
  },

  async onShow() {
    await app.waitForInit();
    if (this.data.activityId) {
      this.loadActivity(this.data.activityId);
    }
  },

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
        const typeName = activity.typeName || constants.TYPE_NAME_MAP[activity.type] || '其他';
        const typeIcon = constants.TYPE_ICON_MAP[activity.type] || '📌';
        const typeBg = constants.TYPE_BG_MAP[activity.type] || '#E8DEF7';
        const typeFg = constants.TYPE_FG_MAP[activity.type] || '#6B4BA8';
        const repeatText = repeatUtil.getRepeatText(activity.repeatType, activity.repeatDays);

        let allChildren = [];
        let familyMembers = [];
        try {
          const familyRes = await wx.cloud.callFunction({
            name: 'getFamilyMembers',
            data: {
              familyId: app.globalData.familyId,
              familyToken: app.globalData.familyToken
            }
          });
          if (familyRes.result.code === 0) {
            allChildren = await avatarUtil.resolveAvatarUrls(
              (familyRes.result.data.children || []).map(child => ({
                ...child,
                shortName: this.getShortName(child.name)
              }))
            );
            familyMembers = await avatarUtil.resolveAvatarUrls(
              (familyRes.result.data.members || []).filter(member => member.role !== 'child').map(member => ({
                ...member,
                shortName: this.getShortName(member.name)
              }))
            );
          }
        } catch (e) {
          console.error('获取家庭成员失败:', e);
        }

        // 关联孩子
        let childIds = activity.childIds || [];
        if (childIds.length === 0 && activity.childId) {
          childIds = [activity.childId];
        }
        const childMap = {};
        allChildren.forEach(c => { childMap[c._id] = c; });
        const children = childIds.map(cid => childMap[cid]).filter(Boolean);

        // 接送人信息
        const assignees = this.formatAssignees(activity, familyMembers);

        // 进度统计
        const progress = this.buildProgress(activity);

        this.setData({
          activity,
          children,
          assignees,
          typeName,
          typeIcon,
          typeColor,
          typeBg,
          typeFg,
          repeatText,
          progress,
          loading: false,
          canManageActivity: app.globalData.userInfo?.role !== 'child'
        });

        wx.setNavigationBarTitle({ title: activity.title });

        // 加载历史记录
        this.loadAttendanceHistory(activity);
      }
    } catch (err) {
      console.error('加载活动详情失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  // 加载上课历史
  async loadAttendanceHistory(activity) {
    try {
      const res = await wx.cloud.callFunction({
        name: 'getActivityHistory',
        data: {
          activityId: this.data.activityId,
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          mode: 'instances'
        }
      });
      if (res.result.code === 0) {
        const list = (res.result.data || []).map(item => ({
          ...item,
          statusInfo: constants.ATTENDANCE_STATUS[item.status] || constants.ATTENDANCE_STATUS.pending,
          dayNum: new Date(item.date).getDate(),
          monthStr: `${new Date(item.date).getMonth() + 1}月`,
          sessionLabel: item.sessionNo ? `第 ${item.sessionNo} 节` : ''
        }));
        this.setData({ historyList: list });
      }
    } catch (err) {
      console.error('加载历史失败:', err);
    }
  },

  // 构建进度统计
  buildProgress(activity) {
    if (!activity.totalSessions) return null;
    const done = activity.completedSessions || 0;
    const leave = activity.leaveSessions || 0;
    const total = activity.totalSessions;
    const left = Math.max(0, total - done);
    const percent = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, leave, left, percent };
  },

  formatAssignees(activity, familyMembers = []) {
    const memberMap = familyMembers.reduce((map, member) => {
      map[member._id] = member;
      return map;
    }, {});
    const buildAssignee = (memberId, label) => {
      const member = memberMap[memberId];
      if (!member) return null;
      return {
        memberId,
        name: member.name || '',
        label,
        avatarUrl: member.avatarUrl || '',
        color: member.color || '#999',
        shortName: member.shortName || this.getShortName(member.name)
      };
    };

    if (activity.dropoffMemberId || activity.pickupMemberId || activity.unifiedMemberId) {
      if (activity.sameDropoffPickup !== false) {
        return [buildAssignee(activity.unifiedMemberId || activity.dropoffMemberId || activity.pickupMemberId, '接送')].filter(Boolean);
      }
      return [
        buildAssignee(activity.dropoffMemberId, '送'),
        buildAssignee(activity.pickupMemberId, '接')
      ].filter(Boolean);
    }

    if (activity.dropoffAssignee || activity.pickupAssignee) {
      const same = activity.sameDropoffPickup;
      if (same) {
        const member = memberMap[activity.dropoffAssignee?.memberId || activity.pickupAssignee?.memberId] || {};
        return [{
          name: activity.dropoffAssignee?.name || activity.pickupAssignee?.name,
          label: '接送',
          avatarUrl: member.avatarUrl || '',
          color: member.color || '#999',
          shortName: member.shortName || this.getShortName(activity.dropoffAssignee?.name || activity.pickupAssignee?.name || '')
        }];
      }
      return [
        buildAssignee(activity.dropoffAssignee?.memberId, '送') || { name: activity.dropoffAssignee?.name, label: '送', shortName: this.getShortName(activity.dropoffAssignee?.name || '') },
        buildAssignee(activity.pickupAssignee?.memberId, '接') || { name: activity.pickupAssignee?.name, label: '接', shortName: this.getShortName(activity.pickupAssignee?.name || '') }
      ].filter(a => a.name);
    }

    if (activity.assigneeRoles && activity.assigneeRoles.length > 0) {
      return activity.assigneeRoles.map(ar => {
        const assignee = buildAssignee(ar.memberId, constants.ROLE_LABEL_MAP[ar.role] || ar.role || '') || {};
        return {
          ...assignee,
          name: ar.name || assignee.name || '',
          label: constants.ROLE_LABEL_MAP[ar.role] || ar.role || '',
          shortName: assignee.shortName || this.getShortName(ar.name || '')
        };
      });
    }

    if (activity.assigneeIds && activity.assigneeIds.length > 0) {
      const assignees = activity.assigneeIds.map(id => buildAssignee(id, '接送')).filter(Boolean);
      return assignees.length > 0 ? assignees : [{ name: '', label: '已安排' }];
    }

    return [];
  },

  onLocationTap() {
    const hasMapPoint = this.hasMapPoint();
    const itemList = hasMapPoint ? ['打开地图导航', '复制地址'] : ['复制地址'];
    wx.showActionSheet({
      itemList,
      success: (res) => {
        if (hasMapPoint && res.tapIndex === 0) {
          this.confirmOpenLocation();
          return;
        }
        this.copyLocationText();
      },
      fail: (err) => {
        if (err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
        console.error('地点操作失败:', err);
      }
    });
  },

  hasMapPoint() {
    const activity = this.data.activity || {};
    const latitude = Number(activity.latitude);
    const longitude = Number(activity.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude);
  },

  getLocationInfo() {
    const activity = this.data.activity || {};
    const name = (activity.locationName || activity.institution || activity.address || '活动地点').trim();
    const address = (activity.address || activity.institution || name).trim();
    return {
      name,
      address,
      latitude: Number(activity.latitude),
      longitude: Number(activity.longitude)
    };
  },

  confirmOpenLocation() {
    const location = this.getLocationInfo();
    wx.showModal({
      title: '打开地图导航',
      content: `是否用地图打开“${location.name}”？`,
      confirmText: '打开',
      cancelText: '取消',
      confirmColor: '#FF7A5C',
      success: (modalRes) => {
        if (modalRes.confirm) {
          this.openSelectedLocation();
        }
      }
    });
  },

  openSelectedLocation() {
    if (!this.hasMapPoint()) {
      wx.showToast({ title: '暂无地图位置', icon: 'none' });
      return;
    }
    const location = this.getLocationInfo();
    wx.openLocation({
      latitude: location.latitude,
      longitude: location.longitude,
      name: location.name,
      address: location.address,
      scale: 16,
      fail: (err) => {
        console.error('打开地图失败:', err);
        wx.showToast({ title: '打开地图失败', icon: 'none' });
      }
    });
  },

  copyLocationText() {
    const location = this.getLocationInfo();
    const data = [location.name, location.address]
      .filter(Boolean)
      .filter((item, index, arr) => arr.indexOf(item) === index)
      .join('\n');
    wx.setClipboardData({
      data,
      success: () => {
        if (!this.hasMapPoint()) return;
        wx.showModal({
          title: '地址已复制',
          content: '是否继续用地图打开该地点？',
          confirmText: '打开地图',
          cancelText: '不用',
          confirmColor: '#FF7A5C',
          success: (modalRes) => {
            if (modalRes.confirm) {
              this.openSelectedLocation();
            }
          }
        });
      },
      fail: (err) => {
        console.error('复制地址失败:', err);
        wx.showToast({ title: '复制失败', icon: 'none' });
      }
    });
  },

  onEdit() {
    if (!this.data.canManageActivity) {
      wx.showToast({ title: '孩子账号暂不支持编辑活动', icon: 'none' });
      return;
    }
    const { activity, currentDate } = this.data;
    // 测试项5：非重复活动直接编辑
    if (!activity.repeatType || activity.repeatType === 'none') {
      wx.navigateTo({ url: `/pages/edit/edit?id=${this.data.activityId}&date=${currentDate}&mode=all` });
      return;
    }
    // 重复活动：选择修改范围
    wx.showActionSheet({
      itemList: ['仅修改当次活动', '修改后续活动', '修改所有活动'],
      success: (res) => {
        const modes = ['single', 'future', 'all'];
        const mode = modes[res.tapIndex];
        wx.navigateTo({ url: `/pages/edit/edit?id=${this.data.activityId}&date=${currentDate}&mode=${mode}` });
      }
    });
  },

  onBack() {
    wx.navigateBack();
  },

  onDelete() {
    if (!this.data.canManageActivity) {
      wx.showToast({ title: '孩子账号暂不支持删除活动', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这个活动吗？',
      confirmColor: '#E8587C',
      success: async (modalRes) => {
        if (modalRes.confirm) {
          try {
            const delRes = await wx.cloud.callFunction({
              name: 'deleteActivity',
              data: {
                id: this.data.activityId,
                mode: 'all',
                familyId: app.globalData.familyId,
                familyToken: app.globalData.familyToken
              }
            });
            if (delRes.result.code === 0) {
              wx.showToast({ title: '删除成功', icon: 'success' });
              setTimeout(() => wx.navigateBack(), 1500);
            }
          } catch (err) {
            console.error('删除失败:', err);
            wx.showToast({ title: '删除失败', icon: 'none' });
          }
        }
      }
    });
  },

  // 修改某次上课状态
  onChangeStatus(e) {
    if (!this.data.canManageActivity) {
      wx.showToast({ title: '孩子账号暂不支持修改状态', icon: 'none' });
      return;
    }
    const instanceId = e.currentTarget.dataset.id;
    const status = e.currentTarget.dataset.status;
    const self = this;

    wx.showActionSheet({
      itemList: ['正常上课', '请假', '已补课', '待上课'],
      success: async (res) => {
        const statusMap = ['done', 'leave', 'makeup', 'pending'];
        const newStatus = statusMap[res.tapIndex];
        try {
          const r = await wx.cloud.callFunction({
            name: 'updateAttendanceStatus',
            data: {
              instanceId,
              activityId: self.data.activityId,
              status: newStatus,
              familyId: app.globalData.familyId,
              familyToken: app.globalData.familyToken
            }
          });
          if (r.result.code === 0) {
            wx.showToast({ title: '已更新', icon: 'success' });
            self.loadActivity(self.data.activityId);
          } else {
            wx.showToast({ title: r.result.msg || '更新失败', icon: 'none' });
          }
        } catch (err) {
          console.error('更新状态失败:', err);
          wx.showToast({ title: '更新失败', icon: 'none' });
        }
      }
    });
  },

  getShortName(name = '') {
    const chars = Array.from(name || '');
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  },

  // ===== v1.4.0 新增：状态按钮事件处理 =====

  /**
   * 完成状态回调
   */
  onStatusComplete(e) {
    const { activityId, date, newStatus } = e.detail;
    console.log('活动完成:', activityId, date);

    // 更新本地数据
    const activity = this.data.activity;
    activity.status = 'completed';
    this.setData({ activity });

    // 刷新页面以同步最新状态
    setTimeout(() => {
      this.loadActivity(this.data.activityId);
    }, 1500);
  },

  /**
   * 取消/改期回调
   */
  onStatusCancel(e) {
    const { activityId, scope, action, message } = e.detail;
    console.log('活动取消/改期:', activityId, action, message);

    // 刷新页面
    wx.showToast({ title: message || '已处理', icon: 'none', duration: 1500 });
    setTimeout(() => {
      this.loadActivity(this.data.activityId);
    }, 1000);
  },

  /**
   * 删除活动回调（来自 status-button 的删除选项）
   */
  onStatusDelete(e) {
    const { activityId } = e.detail;
    // 调用原有的 onDelete 方法
    this.onDelete();
  }
});
