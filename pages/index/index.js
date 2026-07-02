// pages/index/index.js
const app = getApp();
const dateUtil = require('../../utils/dateUtil');
const repeatUtil = require('../../utils/repeatUtil');
const colorUtil = require('../../utils/colorUtil');
const constants = require('../../utils/constants');
const avatarUtil = require('../../utils/avatarUtil');

Page({
  data: {
    currentView: 'day',         // day/week/month
    today: dateUtil.getToday(),
    currentDate: '',
    dateTitle: '',
    familyName: '日程帮家庭',
    memberCount: 0,
    children: [],
    activities: [],
    weekDays: [],
    monthDays: [],
    loading: false,
    // 过滤
    showFilter: false,
    filter: {
      childIds: [],             // 选中的孩子ID，空数组=全部
      assigneeId: '',           // 接送人ID，空=全部
      type: '',                 // 活动类型，空=全部
      timeRange: 'week'         // today/week/month/custom
    },
    familyMembers: [],          // 用于过滤面板的成员列表
    todayStats: null,           // 日视图今日概览
    canManageSchedule: true,
    emptyStateText: '今天没有安排，享受阳光吧～',
    // 测试项2：周起始日设置（false=周一开始，true=周日开始）
    weekStartsOnSunday: false,
    // 测试项3：全局展开状态
    allExpanded: false
  },

  async onLoad() {
    await app.waitForInit();
    const today = dateUtil.getToday();
    // 测试项2：读取周起始日设置
    const settings = wx.getStorageSync('scheduleSettings') || {};
    this.setData({
      today,
      currentDate: today,
      emptyStateText: this.getEmptyStateText(),
      weekStartsOnSunday: !!settings.weekStartsOnSunday
    });
    if (!app.globalData.familyId) {
      wx.redirectTo({ url: '/pages/welcome/welcome' });
      return;
    }
    await this.loadChildren();
    await this.loadFamilyMembers();
    this.loadActivities();
  },

  async onShow() {
    await app.waitForInit();
    if (!app.globalData.familyId) {
      wx.redirectTo({ url: '/pages/welcome/welcome' });
      return;
    }
    // 测试项2：从存储同步周起始日设置（设置页修改后回到首页能立即生效）
    const settings = wx.getStorageSync('scheduleSettings') || {};
    const newWeekStartsOnSunday = !!settings.weekStartsOnSunday;
    if (newWeekStartsOnSunday !== this.data.weekStartsOnSunday) {
      this.setData({ weekStartsOnSunday: newWeekStartsOnSunday });
    }
    await this.loadChildren();
    await this.loadFamilyMembers();
    this.loadActivities();
  },

  onPullDownRefresh() {
    this.loadChildren().then(() => this.loadActivities()).then(() => {
      wx.stopPullDownRefresh();
    }).catch(() => wx.stopPullDownRefresh());
  },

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
        const children = await avatarUtil.resolveAvatarUrls(
          (res.result.data || []).map(child => ({
            ...child,
            shortName: this.getShortName(child.name),
            isFilterSelected: this.data.filter.childIds.includes(child._id)
          }))
        );
        this.setData({ children });
      }
    } catch (err) {
      console.error('加载小孩列表失败:', err);
    }
  },

  async loadFamilyMembers() {
    if (!app.globalData.familyId || !app.globalData.familyToken) return;
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0 && res.result.data.members) {
        const { family, members = [] } = res.result.data;
        const visibleMembers = members.filter(member => member.role !== 'child');
        const displayMembers = await avatarUtil.resolveAvatarUrls(
          visibleMembers.map(member => ({
            ...member,
            shortName: this.getShortName(member.name)
          }))
        );
        const currentRole = app.globalData.userInfo?.role || '';
        this.setData({
          familyMembers: displayMembers,
          familyName: family?.name || '日程帮家庭',
          memberCount: displayMembers.filter(member => member.status !== 'pending').length,
          canManageSchedule: currentRole !== 'child'
        });
      }
    } catch (err) {
      console.error('加载成员失败:', err);
    }
  },

  async loadActivities() {
    if (!app.globalData.familyId || !app.globalData.familyToken) {
      this.setData({ loading: false, activities: [] });
      return;
    }
    this.setData({ loading: true });
    try {
      const { currentDate, currentView, filter } = this.data;
      let startDate, endDate;

      if (currentView === 'day') {
        startDate = currentDate;
        endDate = currentDate;
        this.setData({ dateTitle: this.formatDayTitle(currentDate) });
      } else if (currentView === 'week') {
        const weekRange = dateUtil.getWeekRange(currentDate);
        startDate = weekRange.start;
        endDate = weekRange.end;
        this.setData({ dateTitle: this.formatWeekTitle(currentDate) });
        this.buildWeekDays(startDate, endDate);
      } else if (currentView === 'month') {
        const monthRange = dateUtil.getMonthRange(currentDate);
        startDate = monthRange.start;
        endDate = monthRange.end;
        this.setData({ dateTitle: this.formatMonthTitle(currentDate) });
        this.buildMonthDays(currentDate);
      }

      const res = await wx.cloud.callFunction({
        name: 'getActivities',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken,
          startDate,
          endDate
        }
      });

      if (res.result.code === 0) {
        let activities = res.result.data;

        // 展开重复活动
        const expanded = [];
        activities.forEach(activity => {
          if (activity.repeatType === 'none' || !activity.repeatType) {
            expanded.push(activity);
          } else {
            const instances = repeatUtil.expandRepeatingActivity(activity, startDate, endDate);
            instances.forEach(instance => expanded.push(instance));
          }
        });

        // 应用过滤
        let filtered = expanded;
        if (filter.childIds.length > 0) {
          filtered = filtered.filter(a => {
            const ids = a.childIds || (a.childId ? [a.childId] : []);
            return ids.some(id => filter.childIds.includes(id));
          });
        }
        if (filter.type) {
          filtered = filtered.filter(a => a.type === filter.type);
        }
        if (filter.assigneeId) {
          filtered = filtered.filter(a => {
            const ids = a.assigneeIds || [];
            const roles = a.assigneeRoles || [];
            const dropoffId = a.dropoffMemberId || a.dropoffAssigneeId;
            const pickupId = a.pickupMemberId || a.pickupAssigneeId;
            const unifiedId = a.unifiedMemberId;
            return ids.includes(filter.assigneeId) ||
              roles.some(r => r.memberId === filter.assigneeId) ||
              unifiedId === filter.assigneeId ||
              dropoffId === filter.assigneeId ||
              pickupId === filter.assigneeId;
          });
        }

        // 添加显示属性
        const childMap = this.data.children.reduce((map, child) => {
          map[child._id] = child;
          return map;
        }, {});
        const withDisplay = filtered.map(activity => {
          const endTime = activity.endTime || this.calcEndTime(activity.startTime, activity.durationMin);
          const childIds = activity.childIds || (activity.childId ? [activity.childId] : []);
          const childNames = childIds.map(id => childMap[id]?.name).filter(Boolean).join(' · ');
          const assignees = this.formatAssignees(activity);
          const assigneesText = assignees.map(a => `${a.name || ''}${a.label ? ` ${a.label}` : ''}`.trim()).filter(Boolean).join(' → ');
          // 测试项2：按孩子颜色着色
          const displayColor = colorUtil.getActivityDisplayColor(activity, this.data.children);
          const childColors = colorUtil.getActivityChildColors(activity, this.data.children);
          return {
            ...activity,
            instanceDate: activity.instanceDate || activity.startDate,
            typeColor: displayColor,
            displayColor,
            childColors,
            isMultiChild: childIds.length > 1,
            typeName: activity.typeName || constants.TYPE_NAME_MAP[activity.type] || '其他',
            typeIcon: constants.TYPE_ICON_MAP[activity.type] || '📌',
            typeBg: colorUtil.getLightColor(displayColor),
            typeFg: displayColor,
            endTime,
            durationText: this.formatDuration(activity.startTime, endTime),
            assignees,
            assigneesText,
            childNames
          };
        });

        // 日视图按时间排序
        if (currentView === 'day') {
          withDisplay.sort((a, b) => a.startTime.localeCompare(b.startTime));
          this.setData({ todayStats: this.buildTodayStats(withDisplay) });
        }

        this.setData({ activities: withDisplay });

        if (currentView === 'week') {
          this.updateWeekViewEvents(withDisplay);
        } else if (currentView === 'month') {
          this.updateMonthViewEvents(withDisplay);
        }
      }
    } catch (err) {
      console.error('加载活动失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  // 计算结束时间（兼容旧数据没有 endTime）
  calcEndTime(startTime, durationMin) {
    if (!startTime) return '';
    const [h, m] = startTime.split(':').map(Number);
    const total = h * 60 + m + (durationMin || 60);
    const eh = String(Math.floor(total / 60) % 24).padStart(2, '0');
    const em = String(total % 60).padStart(2, '0');
    return `${eh}:${em}`;
  },

  // 格式化时长
  formatDuration(start, end) {
    if (!start || !end) return '';
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins < 60) return `${mins}分`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}时${m}分` : `${h}时`;
  },

  // 日视图今日概览
  buildTodayStats(activities) {
    const childIds = new Set();
    const assigneeIds = new Set();
    activities.forEach(a => {
      (a.childIds || (a.childId ? [a.childId] : [])).forEach(id => childIds.add(id));
      (a.assigneeIds || []).forEach(id => assigneeIds.add(id));
      if (a.unifiedMemberId) assigneeIds.add(a.unifiedMemberId);
      if (a.dropoffMemberId) assigneeIds.add(a.dropoffMemberId);
      if (a.pickupMemberId) assigneeIds.add(a.pickupMemberId);
      if (a.dropoffAssigneeId) assigneeIds.add(a.dropoffAssigneeId);
      if (a.pickupAssigneeId) assigneeIds.add(a.pickupAssigneeId);
    });
    return {
      total: activities.length,
      childCount: childIds.size,
      assigneeCount: assigneeIds.size,
      childIds: Array.from(childIds)
    };
  },

  // 切换视图
  onSwitchView(e) {
    const view = e.currentTarget.dataset.view;
    this.setData({ currentView: view });
    this.loadActivities();
  },

  shiftMonth(date, delta) {
    const source = new Date(date);
    const targetMonthFirstDay = new Date(source.getFullYear(), source.getMonth() + delta, 1);
    const lastDay = new Date(
      targetMonthFirstDay.getFullYear(),
      targetMonthFirstDay.getMonth() + 1,
      0
    ).getDate();
    targetMonthFirstDay.setDate(Math.min(source.getDate(), lastDay));
    return dateUtil.formatDate(targetMonthFirstDay);
  },

  // 上一天/周/月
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
      newDate = this.shiftMonth(currentDate, -1);
    }
    this.setData({ currentDate: newDate });
    this.loadActivities();
  },

  // 下一天/周/月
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
      newDate = this.shiftMonth(currentDate, 1);
    }
    this.setData({ currentDate: newDate });
    this.loadActivities();
  },

  onToday() {
    this.setData({ currentDate: dateUtil.getToday() });
    this.loadActivities();
  },

  onActivityTap(e) {
    const id = e.currentTarget.dataset.id;
    const date = e.currentTarget.dataset.date;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}&date=${date || ''}` });
  },

  onAddActivity() {
    if (!this.data.canManageSchedule) {
      wx.showToast({ title: '孩子账号暂不支持新建活动', icon: 'none' });
      return;
    }
    wx.navigateTo({ url: '/pages/edit/edit' });
  },

  onDayTap(e) {
    const date = e.currentTarget.dataset.date;
    // 测试项3：点击日期不跳转到日视图，仅更新当前选中日期
    this.setData({ currentDate: date });
    this.loadActivities();
  },

  // 测试项3：点击"查看日详情"才进入日视图
  onViewDayDetail() {
    this.setData({ currentView: 'day' });
    this.loadActivities();
  },

  // 测试项4：展开/收起某天的活动列表（已废弃，保留以兼容旧引用）
  onToggleExpand(e) {
    // 全局展开模式下不再使用单日切换
    return;
  },

  // 测试项3：全局展开/收起所有日期的活动
  onToggleAllExpand() {
    const newExpanded = !this.data.allExpanded;
    this.setData({ allExpanded: newExpanded });
    // 重新渲染当前视图
    const { currentView } = this.data;
    if (currentView === 'week') {
      this.updateWeekViewEvents(this.data.activities);
    } else if (currentView === 'month') {
      this.updateMonthViewEvents(this.data.activities);
    }
  },

  // ============ 过滤面板 ============
  onShowFilter() {
    this.setData({ showFilter: true });
  },

  onHideFilter() {
    this.setData({ showFilter: false });
  },

  onFilterToggleChild(e) {
    const childId = e.currentTarget.dataset.id;
    const childIds = [...this.data.filter.childIds];
    const idx = childIds.indexOf(childId);
    if (idx >= 0) {
      childIds.splice(idx, 1);
    } else {
      childIds.push(childId);
    }
    this.setData({
      'filter.childIds': childIds,
      children: this.withFilterChildState(this.data.children, childIds)
    });
  },

  onFilterClearChildren() {
    this.setData({
      'filter.childIds': [],
      children: this.withFilterChildState(this.data.children, [])
    });
  },

  onFilterAssignee(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ 'filter.assigneeId': this.data.filter.assigneeId === id ? '' : id });
  },

  onFilterType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ 'filter.type': this.data.filter.type === type ? '' : type });
  },

  onFilterTimeRange(e) {
    this.setData({ 'filter.timeRange': e.currentTarget.dataset.range });
  },

  onFilterReset() {
    this.setData({
      filter: {
        childIds: [],
        assigneeId: '',
        type: '',
        timeRange: 'week'
      },
      children: this.withFilterChildState(this.data.children, [])
    });
  },

  onFilterApply() {
    this.setData({ showFilter: false });
    this.loadActivities();
  },

  // ============ 视图构建 ============
  buildWeekDays(startDate, endDate) {
    const days = [];
    const start = new Date(startDate);
    const today = dateUtil.getToday();
    // 测试项2：根据周起始日设置动态计算列名
    const weekStartsOnSunday = this.data.weekStartsOnSunday;
    const weekNames = weekStartsOnSunday
      ? ['日', '一', '二', '三', '四', '五', '六']
      : ['一', '二', '三', '四', '五', '六', '日'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = dateUtil.formatDate(d);
      const wd = weekStartsOnSunday ? d.getDay() : (d.getDay() === 0 ? 6 : d.getDay() - 1);
      days.push({
        date: dateStr,
        dayName: dateStr === today ? '今' : weekNames[wd],
        dayNum: d.getDate(),
        isToday: dateStr === today,
        isSelected: dateStr === this.data.currentDate,
        events: []
        // 测试项3：不再使用单日 expanded
      });
    }
    this.setData({ weekDays: days });
  },

  buildMonthDays(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = d.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const today = dateUtil.getToday();
    const weekStartsOnSunday = this.data.weekStartsOnSunday;

    // 测试项1+2：修复月份错位 + 支持周起始日设置
    // 周一开头：距离周一列 = (getDay() + 6) % 7  （JS getDay: 0=周日, 1=周一, ..., 6=周六）
    // 周日开头：距离周日列 = getDay() % 7 （JS getDay: 0=周日, 1=周一, ..., 6=周六）
    const getDay = firstDay.getDay();
    const startDay = weekStartsOnSunday ? getDay : (getDay + 6) % 7;

    const days = [];
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startDay - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      const pd = new Date(year, month - 1, day);
      const dateStr = dateUtil.formatDate(pd);
      days.push({
        date: dateStr,
        dayNum: day,
        isToday: false,
        isOtherMonth: true,
        isSelected: dateStr === this.data.currentDate,
        events: []
        // 测试项3：不再使用单日 expanded
      });
    }

    for (let i = 1; i <= lastDay.getDate(); i++) {
      const td = new Date(year, month, i);
      const dateStr = dateUtil.formatDate(td);
      days.push({
        date: dateStr,
        dayNum: i,
        isToday: dateStr === today,
        isOtherMonth: false,
        isSelected: dateStr === this.data.currentDate,
        events: []
      });
    }

    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let i = 1; i <= remaining; i++) {
        const nd = new Date(year, month + 1, i);
        const dateStr = dateUtil.formatDate(nd);
        days.push({
          date: dateStr,
          dayNum: i,
          isToday: false,
          isOtherMonth: true,
          isSelected: dateStr === this.data.currentDate,
          events: []
        });
      }
    }
    this.setData({ monthDays: days });
  },

  updateWeekViewEvents(activities) {
    const allExpanded = !!this.data.allExpanded;
    const weekDays = this.data.weekDays.map(day => {
      const dayEvents = activities
        .filter(a => a.instanceDate === day.date)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
      // 测试项3：根据全局 allExpanded 决定每格显示数量（收起2条，展开全部）
      const visibleCount = allExpanded ? dayEvents.length : Math.min(2, dayEvents.length);
      const visibleEvents = dayEvents.slice(0, visibleCount).map(a => ({
        id: a._id,
        date: a.instanceDate,
        time: a.startTime,
        title: a.title,
        color: a.typeColor
      }));
      const totalCount = dayEvents.length;
      const moreCount = totalCount - visibleCount;
      return { ...day, events: visibleEvents, allEvents: dayEvents, moreCount, totalCount };
    });
    this.setData({ weekDays });
  },

  updateMonthViewEvents(activities) {
    const allExpanded = !!this.data.allExpanded;
    const monthDays = this.data.monthDays.map(day => {
      if (day.isOtherMonth) return day;
      const dayEvents = activities.filter(a => a.instanceDate === day.date);
      // 测试项3：根据全局 allExpanded 决定每格显示条数（收起3条，展开全部）
      const visibleCount = allExpanded ? dayEvents.length : Math.min(3, dayEvents.length);
      const eventBars = dayEvents.slice(0, visibleCount).map(a => ({ color: a.typeColor }));
      return {
        ...day,
        events: dayEvents,
        eventBars,
        eventCount: dayEvents.length
      };
    });
    this.setData({ monthDays });
  },

  // ============ 工具方法 ============
  formatDayTitle(date) {
    const d = new Date(date);
    const today = dateUtil.getToday();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const prefix = date === today ? '今天 · ' : '';
    return `${prefix}${d.getMonth() + 1}月${d.getDate()}日 星期${weekdays[d.getDay()]}`;
  },

  formatWeekTitle(date) {
    const d = new Date(date);
    const month = d.getMonth() + 1;
    const day = Math.ceil(d.getDate() / 7);
    return `${month}月 第${day}周`;
  },

  formatMonthTitle(date) {
    const d = new Date(date);
    return `${d.getFullYear()}年 ${d.getMonth() + 1}月`;
  },

  formatAssignees(activity) {
    const memberMap = this.data.familyMembers.reduce((map, member) => {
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
      const same = activity.dropoffSamePerson;
      if (same || (activity.dropoffAssignee && activity.pickupAssignee &&
        activity.dropoffAssignee.memberId === activity.pickupAssignee.memberId)) {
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

    // 兼容旧数据 assigneeRoles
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

    // 兼容旧数据 assigneeIds
    if (activity.assigneeIds && activity.assigneeIds.length > 0) {
      const assignees = activity.assigneeIds.map(id => buildAssignee(id, '接送')).filter(Boolean);
      return assignees.length > 0 ? assignees : [{ name: '', label: '已安排' }];
    }

    return [];
  },

  getShortName(name = '') {
    const chars = Array.from(name);
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  },

  withFilterChildState(children, selectedChildIds = this.data.filter.childIds) {
    return (children || []).map(child => ({
      ...child,
      isFilterSelected: selectedChildIds.includes(child._id)
    }));
  },

  // 测试项11：根据时间段生成空状态文案
  getEmptyStateText() {
    const hour = new Date().getHours();
    if (hour < 12) return '今天没有安排，享受阳光吧～';
    if (hour < 18) return '下午悠闲，没有活动安排～';
    return '今晚没有安排，好好休息吧～';
  }
});
