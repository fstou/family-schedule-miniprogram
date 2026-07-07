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
    allExpanded: false,

    // ============ v1.4.0 新增：时间网格 + 多孩子分栏数据 ============
    // 时间网格视图（日视图）
    timeGridHeight: 0,          // 网格总高度
    timeStart: 6,               // 时间轴起始时间
    timeEnd: 22,                // 时间轴结束时间
    isTimeAxisExpanded: false,  // 是否扩展了默认范围
    timeLabels: [],             // 时间轴刻度标签
    gridEvents: [],             // 网格坐标化的活动卡片

    // 多孩子分栏模式
    childGridMode: 'single',    // 'single' | 'columns' | 'tabs'
    childColumns: [],           // 分栏数据（2-3个孩子）
    childTimeAxis: [],          // 统一时间轴（分栏模式）
    childTabs: [],              // 标签页数据（≥4个孩子）
    activeChildIndex: 0,        // 当前激活的标签页索引
    currentChildId: '',          // 当前显示的孩子ID
    canvasHeight: 1000,         // 分享Canvas高度（动态计算）
    // v2: 周/月视图"该日活动"详情
    dayDetailItems: [],
    dayDetailLeftItems: [],
    dayDetailRightItems: [],
    dayDetailIsTwoChildren: false,
    dayDetailNeedsSplit: false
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
    const settingsChanged = newWeekStartsOnSunday !== this.data.weekStartsOnSunday;
    this.setData({ weekStartsOnSunday: newWeekStartsOnSunday });

    // 只有在以下情况才重新加载：首次加载 / 设置变更 / 强制刷新标记
    if (this._firstLoadDone && !settingsChanged && !this._forceReload) {
      return;
    }
    this._forceReload = false;
    await this.loadChildren();
    await this.loadFamilyMembers();
    this.loadActivities();
    this._firstLoadDone = true;
  },

  onPullDownRefresh() {
    this._forceReload = true;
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
        this._childMap = null; // 清除缓存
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
        this._familyMemberMap = null; // 清除缓存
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
        // 缓存 childMap 到 this 上供下游方法（getChildInfoFromActivity 等）复用，避免每帧重建
        const childMap = (this._childMap = this.data.children.reduce((map, child) => {
          map[child._id] = child;
          return map;
        }, {}));
        // 缓存 familyMemberMap 供 formatAssignees 复用
        this._familyMemberMap = (this.data.familyMembers || []).reduce((map, member) => {
          map[member._id] = member;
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
            instanceKey: activity._instanceKey || activity._id, // 唯一键避免 wx:key 重复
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

        // 统一按 (instanceDate, startTime) 排序一次，下游不再重复 sort
        withDisplay.sort((a, b) => {
          const d = (a.instanceDate || '').localeCompare(b.instanceDate || '');
          return d !== 0 ? d : a.startTime.localeCompare(b.startTime);
        });
        this.setData({ activities: withDisplay });

        if (currentView === 'day') {
          this.setData({ todayStats: this.buildTodayStats(withDisplay) });
          const children = this.data.children || [];
          if (children.length > 1) {
            this.buildChildTimeGrids(withDisplay, children);
          } else {
            this.buildTimeGrid(withDisplay);
          }
        } else if (currentView === 'week') {
          this.updateWeekViewEvents(withDisplay);
          this.buildDayDetail(withDisplay);
        } else if (currentView === 'month') {
          this.updateMonthViewEvents(withDisplay);
          this.buildDayDetail(withDisplay);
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
    // 点击日期不跳转到日视图，仅更新当前选中日期 + 重建日详情（避免重复云函数调用）
    this.setData({ currentDate: date });
    if (this.data.currentView === 'week' || this.data.currentView === 'month') {
      this.buildDayDetail(this.data.activities);
    } else {
      this.loadActivities();
    }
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
      this.buildDayDetail(this.data.activities);
    } else if (currentView === 'month') {
      this.updateMonthViewEvents(this.data.activities);
      this.buildDayDetail(this.data.activities);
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
    const children = this.data.children || [];

    // activities 已按 (instanceDate, startTime) 排序，无需再 sort
    const weekDays = this.data.weekDays.map(day => {
      const dayEvents = [];
      for (const a of activities) {
        if (a.instanceDate === day.date) dayEvents.push(a);
        else if (a.instanceDate > day.date) break; // 已排序过，提前退出
      }

      // 收起时每格最多显示4个，展开时显示全部
      const maxPerCell = 4;
      const visibleCount = allExpanded ? dayEvents.length : Math.min(maxPerCell, dayEvents.length);
      const visibleEvents = dayEvents.slice(0, visibleCount).map(a => {
        const childInfo = this.getChildInfoFromActivity(a);
        // 药丸颜色优先用孩子主题色，回退到活动类型色
        const pillColor = (childInfo && childInfo.color) ? childInfo.color : (a.typeColor || '#FF7A5C');
        return {
          id: a.instanceKey || a._id,
          instanceKey: a.instanceKey || a._id,
          date: a.instanceDate,
          time: a.startTime,
          timeShort: a.startTime ? a.startTime.substring(0, 4) : '',  // "15:30" → "15:3" 截图风格
          endTime: a.endTime || '',
          title: a.title,
          color: a.typeColor,
          pillColor,           // 药丸背景色（孩子主题色）
          period: this.getPeriodLabel(a.startTime),
          periodName: this.getPeriodName(this.getPeriodLabel(a.startTime)),
          durationText: this.formatDuration(a.startTime, a.endTime),
          childIds: a.childIds || (a.childId ? [a.childId] : []),
          childInfo,
          childSide: ''       // 填充在 needsSplit 确定后
        };
      });

      // 判断该日是否需要分栏：可见活动涉及恰好 2 个不同孩子时才左右分栏
      // （UI 仅支持左右两列；3+孩子日保持单列更清晰）
      const uniqueChildIds = new Set();
      for (const e of visibleEvents) {
        if (e.childInfo) uniqueChildIds.add(e.childInfo.id);
      }
      const needsSplit = uniqueChildIds.size === 2;
      const childIdArray = needsSplit ? Array.from(uniqueChildIds) : [];

      // 动态分配 childSide（基于当天实际出现的两个孩子）
      if (needsSplit && childIdArray.length === 2) {
        for (const e of visibleEvents) {
          if (e.childInfo) {
            e.childSide = e.childInfo.id === childIdArray[0] ? 'left' : 'right';
          }
        }
      }

      // 按需分组
      const leftEvents = needsSplit
        ? visibleEvents.filter(e => e.childSide === 'left')
        : [];
      const rightEvents = needsSplit
        ? visibleEvents.filter(e => e.childSide === 'right')
        : [];

      const totalCount = dayEvents.length;
      const moreCount = totalCount - visibleCount;

      return {
        ...day,
        events: visibleEvents,
        allEvents: dayEvents,
        leftEvents,
        rightEvents,
        isTwoChildren: children.length === 2,
        needsSplit,     // 该日是否需要左右分栏
        moreCount,
        totalCount
      };
    });
    this.setData({ weekDays });
  },

  /**
   * 从活动中提取主要孩子的信息（用于周/月视图颜色指示器）
   */
  getChildInfoFromActivity(activity) {
    const childIds = activity.childIds || (activity.childId ? [activity.childId] : []);
    if (childIds.length === 0) return null;

    // 优先使用缓存的 childMap（避免重复 reduce）；缓存不存在时即时构建
    let childMap = this._childMap;
    if (!childMap) {
      const children = this.data.children || [];
      childMap = this._childMap = children.reduce((m, c) => { m[c._id] = c; return m; }, {});
    }
    const primaryChild = childMap[childIds[0]];
    if (!primaryChild) return null;

    return {
      id: primaryChild._id,
      shortName: primaryChild.shortName || this.getShortName(primaryChild.name),
      color: primaryChild.color || '#999',
      isMultiChild: childIds.length > 1
    };
  },

  updateMonthViewEvents(activities) {
    const allExpanded = !!this.data.allExpanded;
    const children = this.data.children || [];

    // activities 已按 (instanceDate, startTime) 排序
    const monthDays = this.data.monthDays.map(day => {
      if (day.isOtherMonth) return day;
      const dayEvents = [];
      for (const a of activities) {
        if (a.instanceDate === day.date) dayEvents.push(a);
        else if (a.instanceDate > day.date) break;
      }
      const visibleCount = allExpanded ? dayEvents.length : Math.min(4, dayEvents.length);
      const eventBars = dayEvents.slice(0, visibleCount).map(a => {
        const childInfo = this.getChildInfoFromActivity(a);
        // 短线颜色优先用孩子主题色（分栏时区分孩子），回退到活动类型色
        const barColor = (childInfo && childInfo.color) ? childInfo.color : (a.typeColor || '#FF7A5C');
        return {
          color: barColor,
          period: this.getPeriodLabel(a.startTime),
          childInfo,
          childSide: ''       // 填充在 needsSplit 确定后
        };
      });

      // 判断该日是否需要分栏：恰好 2 个不同孩子的活动 → 左右分栏
      const uniqueChildIds = new Set();
      for (const b of eventBars) {
        if (b.childInfo) uniqueChildIds.add(b.childInfo.id);
      }
      const needsSplit = uniqueChildIds.size === 2;
      const childIdArray = needsSplit ? Array.from(uniqueChildIds) : [];

      // 动态分配 childSide
      if (needsSplit && childIdArray.length === 2) {
        for (const b of eventBars) {
          if (b.childInfo) {
            b.childSide = b.childInfo.id === childIdArray[0] ? 'left' : 'right';
          }
        }
      }

      // 按需分组：仅当 needsSplit 时左右分列
      const leftBars = needsSplit ? eventBars.filter(b => b.childSide === 'left') : [];
      const rightBars = needsSplit ? eventBars.filter(b => b.childSide === 'right') : [];

      return {
        ...day,
        events: dayEvents,
        eventBars,
        leftBars,
        rightBars,
        isTwoChildren: children.length === 2,
        needsSplit,     // 该日是否需要左右分栏
        eventCount: dayEvents.length
      };
    });
    this.setData({ monthDays });
  },

  /**
   * v2: 构建周/月视图"该日活动"详情（参考截图设计）
   * 左侧时间块（大号时间+时长+结束时间） + 彩色竖线分隔 + 右侧大卡片
   * 智能分栏：单孩子通栏，多孩子冲突时左右分列
   * activities 已按 (instanceDate, startTime) 排序，用早停优化
   */
  buildDayDetail(activities) {
    const { currentDate, children } = this.data;
    // 二分定位：找到当前日期的活动区间
    const dayEvents = [];
    for (const a of activities || []) {
      if (a.instanceDate === currentDate) dayEvents.push(a);
      else if (a.instanceDate > currentDate) break;
    }

    if (dayEvents.length === 0) {
      this.setData({
        dayDetailItems: [],
        dayDetailLeftItems: [],
        dayDetailRightItems: [],
        dayDetailIsTwoChildren: false,
        dayDetailNeedsSplit: false
      });
      return;
    }

    const childMap = this._childMap || children.reduce((m, c) => { m[c._id] = c; return m; }, {});

    const items = dayEvents.map(a => {
      const childIds = a.childIds || (a.childId ? [a.childId] : []);
      const primaryChildId = childIds[0] || '';
      const primaryChild = childMap[primaryChildId] || {};
      const childInfo = this.getChildInfoFromActivity(a);

      return {
        instanceKey: a.instanceKey || a._id,
        id: a._id,
        title: a.title,
        startTime: a.startTime,
        endTime: a.endTime || '',
        durationText: this.formatDuration(a.startTime, a.endTime),
        typeIcon: a.typeIcon,
        typeName: a.typeName,
        typeColor: a.typeColor,
        typeBg: a.typeBg,
        typeFg: a.typeFg,
        // 孩子信息
        childId: primaryChildId,
        childName: primaryChild.name || '',
        childShortName: primaryChild.shortName || this.getShortName(primaryChild.name || ''),
        childColor: primaryChild.color || '#999',
        childInfo,
        childSide: '',       // 填充在 needsSplit 确定后
        // 地点
        location: a.institution || a.locationName || '',
        // 接送人
        assigneesText: a.assigneesText || ''
      };
    });

    // 智能分栏判断：恰好 2 个不同孩子 → 左右分栏（UI 仅支持两列）
    const uniqueChildIds = new Set();
    for (const item of items) {
      if (item.childInfo) uniqueChildIds.add(item.childInfo.id);
    }
    const needsSplit = uniqueChildIds.size === 2;
    const childIdArray = needsSplit ? Array.from(uniqueChildIds) : [];

    // 动态分配 childSide（基于当天实际出现的两个孩子）
    if (needsSplit && childIdArray.length === 2) {
      for (const item of items) {
        if (item.childInfo) {
          item.childSide = item.childInfo.id === childIdArray[0] ? 'left' : 'right';
        }
      }
    }

    // 按需分组
    const leftItems = needsSplit ? items.filter(i => i.childSide === 'left') : [];
    const rightItems = needsSplit ? items.filter(i => i.childSide === 'right') : [];

    this.setData({
      dayDetailItems: items,
      dayDetailLeftItems: leftItems,
      dayDetailRightItems: rightItems,
      dayDetailIsTwoChildren: children.length === 2,
      dayDetailNeedsSplit: needsSplit
    });
  },

  // ============ 工具方法 ============
  formatDayTitle(date) {
    const d = new Date(date);
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    return `${d.getMonth() + 1}月${d.getDate()}日 星期${weekdays[d.getDay()]}`;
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
    // 优先使用缓存的 memberMap（避免 N 次 reduce）；缓存不存在时即时构建
    let memberMap = this._familyMemberMap;
    if (!memberMap) {
      memberMap = this._familyMemberMap = (this.data.familyMembers || []).reduce((map, member) => {
        map[member._id] = member;
        return map;
      }, {});
    }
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

  // ============ v1.4.0 新增：时间网格视图（日视图重构） ============

  /**
   * 构建时间网格数据（动态时间轴 + 活动精确定位）
   * 默认范围：6:00-22:00，超出时自动扩展
   */
  buildTimeGrid(activities) {
    const DEFAULT_START = 8;    // 默认开始时间（用户确认）
    const DEFAULT_END = 22;     // 默认结束时间
    const MIN_TIME = 6;         // 最小允许起始时间
    const MAX_TIME = 24;        // 最大结束时间
    // v2: 44rpx/小时（14小时=616rpx），压缩密度提升一屏信息量
    const HOUR_HEIGHT = 44;

    // 找出实际活动的最早和最晚时间
    let earliestHour = DEFAULT_START;
    let latestHour = DEFAULT_END;

    if (activities && activities.length > 0) {
      activities.forEach(a => {
        if (!a.startTime) return;
        const startH = parseInt(a.startTime.split(':')[0]);
        let endH;
        if (a.endTime) {
          endH = parseInt(a.endTime.split(':')[0]);
        } else {
          endH = startH + 1;
        }
        if (!isNaN(startH) && startH < earliestHour) earliestHour = startH;
        if (!isNaN(endH) && endH > latestHour) latestHour = endH;
      });
    }

    // 智能裁剪：以活动范围为中心，前后各留缓冲（起始前留1h，结束后留1.5h），再 clamp 到默认范围
    const PAD_BEFORE = 1;   // 起始前缓冲小时
    const PAD_AFTER = 1.5;   // 结束后缓冲小时
    let TIME_START = Math.max(DEFAULT_START, Math.floor(earliestHour) - PAD_BEFORE);
    let TIME_END = Math.min(DEFAULT_END, Math.ceil(latestHour) + PAD_AFTER);
    TIME_START = Math.max(MIN_TIME, TIME_START);
    TIME_END = Math.min(MAX_TIME, TIME_END);
    // 确保至少显示 10 小时（避免极端情况网格太短）
    if (TIME_END - TIME_START < 10) {
      TIME_START = Math.max(MIN_TIME, TIME_END - 10);
    }

    const TOTAL_HOURS = TIME_END - TIME_START;
    const GRID_HEIGHT = TOTAL_HOURS * HOUR_HEIGHT;

    // 将活动转换为网格坐标
    const gridEvents = (activities || []).map(activity => {
      if (!activity.startTime || !activity.endTime) return null;

      const [startH, startM] = activity.startTime.split(':').map(Number);
      const [endH, endM] = activity.endTime.split(':').map(Number);
      if ([startH, startM, endH, endM].some(isNaN)) return null;

      const startOffset = ((startH - TIME_START) + startM / 60) * HOUR_HEIGHT;
      const duration = ((endH * 60 + endM) - (startH * 60 + startM)) * (HOUR_HEIGHT / 60);

      // 日视图时间块主视觉取「孩子主题色」，与周/月/该日活动保持一致的语言
      const childInfo = this.getChildInfoFromActivity(activity);
      const blockColor = (childInfo && childInfo.color) ? childInfo.color : (activity.typeColor || '#FF7A5C');

      return {
        ...activity,
        top: startOffset,
        height: Math.max(duration, 40),
        period: this.getPeriodLabel(startH),
        isOutOfRange: startH < DEFAULT_START || endH > DEFAULT_END,
        blockColor
      };
    }).filter(Boolean);

    // v2: 时间轴标签改为每2小时一个刻度（只显示偶数小时+起止边界）
    const timeLabels = [];
    for (let h = TIME_START; h <= TIME_END; h++) {
      const showLabel = (h % 2 === 0) || h === TIME_START || h === TIME_END;
      if (showLabel) {
        timeLabels.push({
          time: `${h}:00`,
          offset: (h - TIME_START) * HOUR_HEIGHT,
          isPeriodDivider: h === 12 || h === 18,
          isDefaultBoundary: h === DEFAULT_START || h === DEFAULT_END,
          isExpandedRange: h < DEFAULT_START || h > DEFAULT_END
        });
      }
    }

    // v1.4.1：时段分隔线偏移（上午=6-12 下午=12-18 晚上=18-22+）
    const morningEndOffset = Math.max(0, (12 - TIME_START) * HOUR_HEIGHT);
    const eveningStartOffset = Math.max(0, (18 - TIME_START) * HOUR_HEIGHT);
    // 默认区间内的活动数
    const inRangeCount = gridEvents.filter(e => !e.isOutOfRange).length;

    this.setData({
      childGridMode: 'single',
      timeGridHeight: GRID_HEIGHT,
      timeStart: TIME_START,
      timeEnd: TIME_END,
      isTimeAxisExpanded: TIME_START < DEFAULT_START || TIME_END > DEFAULT_END,
      timeLabels,
      gridEvents,
      morningEndOffset,
      eveningStartOffset,
      timeGridInRangeCount: inRangeCount
    });
  },

  /**
   * 获取时段标签（上午/下午/晚上）
   */
  getPeriodLabel(timeStrOrHour) {
    const hour = typeof timeStrOrHour === 'string'
      ? parseInt(timeStrOrHour.split(':')[0])
      : timeStrOrHour;
    if (hour < 12) return 'morning';
    if (hour < 18) return 'afternoon';
    return 'evening';
  },

  /**
   * 获取时段中文名称（用于显示）
   */
  getPeriodName(period) {
    const map = { morning: '上午', afternoon: '下午', evening: '晚上' };
    return map[period] || '';
  },

  /**
   * 格式化持续时间（如 "1小时30分" 或 "45分钟"）
   */
  formatDuration(startTime, endTime) {
    if (!startTime || !endTime) return '';
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if ([sh, sm, eh, em].some(isNaN)) return '';
    const totalMinutes = (eh * 60 + em) - (sh * 60 + sm);
    if (totalMinutes <= 0) return '';
    if (totalMinutes >= 60) {
      const h = Math.floor(totalMinutes / 60);
      const m = totalMinutes % 60;
      return m > 0 ? `${h}时${m}分` : `${h}小时`;
    }
    return `${totalMinutes}分钟`;
  },

  // ============ v1.4.0 新增：多孩子分栏逻辑 ============

  /**
   * 构建多孩子时间网格（与 buildTimeGrid 统一适配）
   */
  buildChildTimeGrids(activities, children) {
    if (!children || children.length === 0) {
      this.setData({ childGridMode: 'single' });
      this.buildTimeGrid(activities);
      return;
    }

    if (children.length === 1) {
      this.setData({
        childGridMode: 'single',
        childColumns: [{
          childId: children[0]._id,
          name: children[0].name,
          shortName: children[0].shortName || this.getShortName(children[0].name),
          color: children[0].color || '#999',
          avatarUrl: children[0].avatarUrl || '',
          eventCount: (activities || []).length
        }]
      });
      this.buildTimeGrid(activities);
      return;
    }

    // ≥4个孩子：标签页模式
    if (children.length >= 4) {
      this.setData({
        childGridMode: 'tabs',
        activeChildIndex: 0,
        childTabs: children.map(c => ({
          childId: c._id,
          name: c.name,
          shortName: c.shortName || this.getShortName(c.name),
          color: c.color || '#999',
          avatarUrl: c.avatarUrl || ''
        }))
      });

      const firstChild = children[0];
      const firstChildActivities = (activities || [])
        .filter(a => ((a.childIds || []).includes(firstChild._id)))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      this.buildTimeGrid(firstChildActivities);
      this.setData({ currentChildId: firstChild._id });
      return;
    }

    // 2-3个孩子：分栏模式（共享统一时间轴）
    const { TIME_START, TIME_END, HOUR_HEIGHT } = this.calcTimeAxisRange(activities);
    const columns = children.map(child => {
      const childActivities = (activities || [])
        .filter(a => ((a.childIds || []).includes(child._id)))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      const gridEvents = childActivities.map(activity => {
        if (!activity.startTime || !activity.endTime) return null;
        const [startH, startM] = activity.startTime.split(':').map(Number);
        const [endH, endM] = activity.endTime.split(':').map(Number);
        if ([startH, startM, endH, endM].some(isNaN)) return null;

        const startOffset = ((startH - TIME_START) + startM / 60) * HOUR_HEIGHT;
        const duration = ((endH * 60 + endM) - (startH * 60 + startM)) * (HOUR_HEIGHT / 60);

        return {
          ...activity,
          top: startOffset,
          height: Math.max(duration, 40),
          period: this.getPeriodLabel(startH),
          blockColor: child.color || '#999'
        };
      }).filter(Boolean);

      return {
        childId: child._id,
        name: child.name,
        shortName: child.shortName || this.getShortName(child.name),
        color: child.color || '#999',
        avatarUrl: child.avatarUrl || '',
        gridEvents,
        eventCount: childActivities.length
      };
    }).filter(col => col.eventCount > 0 || true);

    // 统一时间轴
    const timeAxis = this.buildTimeAxis(TIME_START, TIME_END, HOUR_HEIGHT);
    const GRID_HEIGHT = (TIME_END - TIME_START) * HOUR_HEIGHT;

    // v1.4.1：时段分隔线偏移
    const morningEndOffset = Math.max(0, (12 - TIME_START) * HOUR_HEIGHT);
    const eveningStartOffset = Math.max(0, (18 - TIME_START) * HOUR_HEIGHT);

    this.setData({
      childGridMode: 'columns',
      childColumns: columns,
      childTimeAxis: timeAxis,
      timeGridHeight: GRID_HEIGHT,
      timeStart: TIME_START,
      timeEnd: TIME_END,
      isTimeAxisExpanded: TIME_START < 6 || TIME_END > 22,
      morningEndOffset,
      eveningStartOffset
    });
  },

  /**
   * 计算时间轴范围（供 buildChildTimeGrids 复用）
   */
  calcTimeAxisRange(activities) {
    const DEFAULT_START = 8, DEFAULT_END = 22, MIN_TIME = 6, MAX_TIME = 24;
    let earliest = DEFAULT_START, latest = DEFAULT_END;

    if (activities && activities.length > 0) {
      activities.forEach(a => {
        if (!a.startTime) return;
        const sH = parseInt(a.startTime.split(':')[0]);
        let eH = a.endTime ? parseInt(a.endTime.split(':')[0]) : sH + 1;
        if (!isNaN(sH) && sH < earliest) earliest = sH;
        if (!isNaN(eH) && eH > latest) latest = eH;
      });
    }

    // 智能裁剪（与 buildTimeGrid 同逻辑）
    const ts = Math.max(DEFAULT_START, Math.floor(earliest) - 1);
    const te = Math.min(DEFAULT_END, Math.ceil(latest) + 1.5);
    // v2: 统一44rpx/小时 + 2小时间隔，压缩密度提升一屏信息量
    const HOUR_HEIGHT = 44;

    return {
      TIME_START: Math.max(MIN_TIME, ts),
      TIME_END: Math.min(MAX_TIME, Math.max(te, ts + 10)),  // 至少10小时
      HOUR_HEIGHT
    };
  },

  /**
   * 生成统一的时间轴刻度标签
   */
  buildTimeAxis(TIME_START, TIME_END, HOUR_HEIGHT) {
    const labels = [];
    for (let h = TIME_START; h <= TIME_END; h++) {
      const showLabel = (h % 2 === 0) || h === TIME_START || h === TIME_END;
      if (showLabel) {
        labels.push({
          time: `${h}:00`,
          offset: (h - TIME_START) * HOUR_HEIGHT,
          isPeriodDivider: h === 12 || h === 18,
          isDefaultBoundary: h === 6 || h === 22,
          isExpandedRange: h < 6 || h > 22
        });
      }
    }
    return labels;
  },

  /**
   * 切换孩子标签页（≥4个孩子模式）
   */
  onSwitchChildTab(e) {
    const index = e.currentTarget.dataset.index;
    const tabs = this.data.childTabs || [];
    if (index < 0 || index >= tabs.length) return;

    const targetChild = tabs[index];
    this.setData({ activeChildIndex: index, currentChildId: targetChild.childId });

    // 加载该孩子的活动并重建timeGrid
    const childActivities = (this.data.activities || [])
      .filter(a => ((a.childIds || []).includes(targetChild.childId)))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    this.buildTimeGrid(childActivities);
  },

  // ============ v1.4.0 新增：长图分享功能 ============

  /**
   * 点击分享按钮
   * 触发分享长图生成流程
   */
  async onShareTap() {
    try {
      wx.showLoading({ title: '生成图片中...', mask: true });

      // 动态导入 shareCanvas 工具类
      const ShareCanvas = require('../../utils/shareCanvas');
      const shareCanvas = new ShareCanvas();

      // 先设置 canvas 高度（预估）
      const activities = this.data.activities || [];
      this.setData({ canvasHeight: Math.max(1200, 200 + activities.length * 160 + 150) });

      // 等待 DOM 更新后初始化 Canvas
      await new Promise(resolve => setTimeout(resolve, 100));

      await shareCanvas.init('shareCanvas');

      const filePath = await shareCanvas.generateDayViewImage({
        activities: this.data.activities,
        date: this.data.currentDate,
        dateTitle: this.data.dateTitle,
        familyName: this.data.familyName,
        children: this.data.children
      });

      wx.hideLoading();

      // 弹出选择菜单
      wx.showActionSheet({
        itemList: ['保存到相册', '分享给微信好友'],
        success: async (res) => {
          if (res.tapIndex === 0) {
            await ShareCanvas.saveToAlbum(filePath);
            wx.showToast({ title: '已保存到相册', icon: 'success' });
          } else if (res.tapIndex === 1) {
            await ShareCanvas.shareToFriend(filePath);
            wx.showToast({ title: '已发送', icon: 'success' });
          }
        },
        fail: () => { /* 用户取消 */ }
      });

    } catch (err) {
      wx.hideLoading();
      console.error('生成分享图失败:', err);
      wx.showToast({ title: '生成失败，请重试', icon: 'none' });
    }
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
