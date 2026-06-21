// pages/index/index.js
const app = getApp();
const dateUtil = require('../../utils/dateUtil');
const repeatUtil = require('../../utils/repeatUtil');
const colorUtil = require('../../utils/colorUtil');

Page({
  data: {
    currentView: 'day',    // day/week/month
    currentDate: '',        // 当前日期 YYYY-MM-DD
    currentChildId: '',     // 当前筛选的小孩ID，空表示全部
    dateTitle: '',         // 日期标题（用于显示）
    children: [],          // 小孩列表
    activities: [],        // 当前视图的活动列表
    weekDays: [],         // 周视图的日期数据
    monthDays: [],        // 月视图的日期数据
    loading: false
  },

  async onLoad() {
    await app.waitForInit();
    this.setData({
      currentDate: dateUtil.getToday()
    });

    // 检查用户是否有家庭，无家庭则引导到欢迎页
    if (app.globalData.isNewUser && !app.globalData.familyId) {
      wx.redirectTo({ url: '/pages/welcome/welcome' });
      return;
    }

    await this.loadChildren();
    this.loadActivities();
  },

  async onShow() {
    await app.waitForInit();
    // 检查用户是否有家庭，无家庭则引导到欢迎页
    if (app.globalData.isNewUser && !app.globalData.familyId) {
      wx.redirectTo({ url: '/pages/welcome/welcome' });
      return;
    }
    // 每次显示页面时刷新数据
    await this.loadChildren();
    this.loadActivities();
  },

  onPullDownRefresh() {
    this.loadChildren().then(() => this.loadActivities()).then(() => {
      wx.stopPullDownRefresh();
    }).catch(() => {
      wx.stopPullDownRefresh();
    });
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
        this.setData({ children: res.result.data });
      } else {
        console.warn('加载小孩列表返回异常:', res.result.msg);
        // 如果用户未注册，引导重新初始化
        if (res.result.msg === '用户未注册') {
          wx.showToast({ title: '用户信息异常，请重新进入', icon: 'none' });
        }
      }
    } catch (err) {
      console.error('加载小孩列表失败:', err);
      wx.showToast({ title: '加载小孩信息失败', icon: 'none' });
    }
  },

  // 加载活动列表
  async loadActivities() {
    if (!app.globalData.familyId || !app.globalData.familyToken) {
      this.setData({ loading: false, activities: [] });
      return;
    }
    this.setData({ loading: true });
    try {
      const { currentDate, currentChildId, currentView } = this.data;
      let startDate, endDate;

      // 根据视图类型计算日期范围
      if (currentView === 'day') {
        startDate = currentDate;
        endDate = currentDate;
        this.setData({ dateTitle: this.formatDayTitle(currentDate) });
      } else if (currentView === 'week') {
        const weekRange = dateUtil.getWeekRange(currentDate);
        startDate = weekRange.start;
        endDate = weekRange.end;
        this.setData({ dateTitle: `${startDate} ~ ${endDate}` });
        this.buildWeekDays(startDate, endDate);
      } else if (currentView === 'month') {
        const monthRange = dateUtil.getMonthRange(currentDate);
        startDate = monthRange.start;
        endDate = monthRange.end;
        this.setData({
          dateTitle: `${new Date(currentDate).getFullYear()}年${dateUtil.getMonthName(currentDate)}`
        });
        this.buildMonthDays(currentDate);
      }

      // 从云数据库获取活动
      const res = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          startDate,
          endDate,
          childId: currentChildId || null
        }
      });

      if (res.result.code === 0) {
        let activities = res.result.data;

        // 处理重复活动
        const expandedActivities = [];
        activities.forEach(activity => {
          if (activity.repeatType === 'none') {
            expandedActivities.push(activity);
          } else {
            const instances = repeatUtil.expandRepeatingActivity(activity, startDate, endDate);
            instances.forEach(instance => {
              expandedActivities.push(instance);
            });
          }
        });

        // 为活动添加显示属性（childId 为空时回退到 childIds[0]）
        const activitiesWithDisplay = expandedActivities.map(activity => ({
          ...activity,
          instanceDate: activity.instanceDate || activity.startDate,
          childColor: this.getChildColor(activity.childId || (activity.childIds && activity.childIds[0]) || ''),
          childName: this.getChildName(activity.childId || (activity.childIds && activity.childIds[0]) || ''),
          typeColor: colorUtil.getTypeColor(activity.type),
          typeName: activity.typeName || this.getTypeName(activity.type),
          assignees: this.formatAssignees(activity.assigneeIds, activity.assigneeRoles)
        }));

        // 日视图按时间排序
        if (currentView === 'day') {
          activitiesWithDisplay.sort((a, b) => a.startTime.localeCompare(b.startTime));
        }

        this.setData({ activities: activitiesWithDisplay });

        // 更新周视图和月视图的事件点
        if (currentView === 'week') {
          this.updateWeekViewEvents(activitiesWithDisplay);
        } else if (currentView === 'month') {
          this.updateMonthViewEvents(activitiesWithDisplay);
        }
      }
    } catch (err) {
      console.error('加载活动失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 切换视图
  onSwitchView(e) {
    const view = e.currentTarget.dataset.view;
    this.setData({ currentView: view });
    this.loadActivities();
  },

  // 选择小孩筛选
  onSelectChild(e) {
    const childId = e.currentTarget.dataset.childId;
    this.setData({ currentChildId: childId });
    this.loadActivities();
  },

  // 切换到上一天/周/月
  onPrevDate() {
    const { currentDate, currentView } = this.data;
    let newDate;

    if (currentView === 'day') {
      newDate = dateUtil.addDays(currentDate, -1);
    } else if (currentView === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() - 7);
      newDate = dateUtil.formatDate(d);
    } else if (currentView === 'month') {
      const d = new Date(currentDate);
      d.setMonth(d.getMonth() - 1);
      newDate = dateUtil.formatDate(d);
    }

    this.setData({ currentDate: newDate });
    this.loadActivities();
  },

  // 切换到下一天/周/月
  onNextDate() {
    const { currentDate, currentView } = this.data;
    let newDate;

    if (currentView === 'day') {
      newDate = dateUtil.addDays(currentDate, 1);
    } else if (currentView === 'week') {
      const d = new Date(currentDate);
      d.setDate(d.getDate() + 7);
      newDate = dateUtil.formatDate(d);
    } else if (currentView === 'month') {
      const d = new Date(currentDate);
      d.setMonth(d.getMonth() + 1);
      newDate = dateUtil.formatDate(d);
    }

    this.setData({ currentDate: newDate });
    this.loadActivities();
  },

  // 回到今天
  onToday() {
    this.setData({ currentDate: dateUtil.getToday() });
    this.loadActivities();
  },

  // 点击活动卡片
  onActivityTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}`
    });
  },

  // 添加活动 - 传递当前选中的小孩ID
  onAddActivity() {
    const { currentChildId } = this.data;
    let url = '/pages/edit/edit';
    if (currentChildId) {
      url += `?childId=${currentChildId}`;
    }
    wx.navigateTo({ url });
  },

  // 点击月视图的日期
  onDayTap(e) {
    const date = e.currentTarget.dataset.date;
    this.setData({
      currentDate: date,
      currentView: 'day'
    });
    this.loadActivities();
  },

  // 构建周视图数据
  buildWeekDays(startDate, endDate) {
    const days = [];
    const start = new Date(startDate);
    const today = dateUtil.getToday();

    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = dateUtil.formatDate(d);
      days.push({
        date: dateStr,
        dayName: dateUtil.getWeekDayName(d).substring(1),
        dayNum: d.getDate(),
        isToday: dateStr === today,
        events: []
      });
    }

    this.setData({ weekDays: days });
  },

  // 构建月视图数据
  buildMonthDays(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = d.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const today = dateUtil.getToday();

    let startDay = firstDay.getDay() || 7;
    startDay = startDay === 7 ? 0 : startDay;

    const days = [];

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startDay - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      const d = new Date(year, month - 1, day);
      days.push({
        date: dateUtil.formatDate(d),
        dayNum: day,
        isToday: false,
        isOtherMonth: true,
        events: []
      });
    }

    for (let i = 1; i <= lastDay.getDate(); i++) {
      const d = new Date(year, month, i);
      const dateStr = dateUtil.formatDate(d);
      days.push({
        date: dateStr,
        dayNum: i,
        isToday: dateStr === today,
        isOtherMonth: false,
        events: []
      });
    }

    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let i = 1; i <= remaining; i++) {
        const d = new Date(year, month + 1, i);
        days.push({
          date: dateUtil.formatDate(d),
          dayNum: i,
          isToday: false,
          isOtherMonth: true,
          events: []
        });
      }
    }

    this.setData({ monthDays: days });
  },

  // 更新周视图的事件点
  updateWeekViewEvents(activities) {
    const weekDays = this.data.weekDays.map(day => ({
      ...day,
      events: activities.filter(a => a.instanceDate === day.date)
    }));
    this.setData({ weekDays });
  },

  // 更新月视图的事件点
  updateMonthViewEvents(activities) {
    const monthDays = this.data.monthDays.map(day => ({
      ...day,
      events: activities.filter(a => a.instanceDate === day.date)
    }));
    this.setData({ monthDays });
  },

  // 格式化日期标题
  formatDayTitle(date) {
    const d = new Date(date);
    const today = dateUtil.getToday();
    const tomorrow = dateUtil.addDays(today, 1);
    const yesterday = dateUtil.addDays(today, -1);

    let prefix = '';
    if (date === today) prefix = '今天 ';
    else if (date === tomorrow) prefix = '明天 ';
    else if (date === yesterday) prefix = '昨天 ';

    return `${prefix}${dateUtil.getWeekDayName(d)} ${d.getMonth() + 1}月${d.getDate()}日`;
  },

  // 获取小孩标识颜色
  getChildColor(childId) {
    const child = this.data.children.find(c => c._id === childId);
    return child ? child.color : '#999999';
  },

  // 获取小孩名称
  getChildName(childId) {
    const child = this.data.children.find(c => c._id === childId);
    return child ? child.name : '';
  },

  // 格式化接送人信息
  formatAssignees(assigneeIds, assigneeRoles) {
    // 如果有 assigneeRoles（新的角色数据），直接使用
    if (assigneeRoles && assigneeRoles.length > 0) {
      return assigneeRoles.map(ar => ({
        name: ar.name || '',
        role: ar.role || '',
        roleLabel: this.getRoleLabel(ar.role)
      }));
    }

    if (!assigneeIds || assigneeIds.length === 0) return [];

    // 旧数据兼容：只有 assigneeIds 的情况
    return assigneeIds.map(id => ({
      name: '',
      role: '',
      roleLabel: '已安排'
    }));
  },

  // 获取角色中文标签
  getRoleLabel(role) {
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
    return ROLE_LABEL_MAP[role] || role || '';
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
