// pages/edit/edit.js
const app = getApp();
const constants = require('../../utils/constants');
const activityValidator = require('../../utils/activityValidator');
const avatarUtil = require('../../utils/avatarUtil');
const formCache = require('../../utils/formCache');

Page({
  data: {
    isEdit: false,
    activityId: '',
    currentStep: 1,
    // 步骤1 字段
    type: 'interest',
    typeOptions: constants.TYPE_OPTIONS,
    typeIconMap: constants.TYPE_ICON_MAP,
    childIds: [],
    children: [],
    title: '',
    totalSessions: '',           // 活动总次数（选填）
    institution: '',             // 机构名称
    address: '',                 // 详细地址
    locationName: '',            // 地图地点名称
    latitude: null,              // 地图纬度
    longitude: null,             // 地图经度
    teacherName: '',             // 老师姓名
    teacherPhone: '',            // 老师电话
    note: '',                    // 备注
    // 步骤2 字段
    startTime: '09:00',
    endTime: '10:00',
    selectedDates: [],           // 按当前重复规则展开后的实际活动日期
    repeatBaseDates: [],         // 用户手动选择的基准日期
    calendarMonth: '',           // 日历当前月
    calendarDays: [],
    repeatType: 'custom',        // custom/none/daily/weekly/monthly
    repeatDays: [],              // 每周重复的星期，1-7 表示周一到周日
    repeatOptions: constants.REPEAT_OPTIONS,
    repeatPreviewText: '',
    // 接送人
    sameDropoffPickup: true,     // 接送同一人
    sameEveryTime: true,         // 每次相同接送人
    dropoffMemberId: '',         // 送的人
    pickupMemberId: '',          // 接的人
    unifiedMemberId: '',         // 统一接送人
    familyMembers: [],
    // 原活动数据（编辑模式）
    originalActivity: null,
    // 测试项5：编辑模式（single/future/all）
    editMode: 'all',
    instanceDate: ''
  },

  async onLoad(options) {
    await app.waitForInit();
    if (app.globalData.userInfo?.role === 'child') {
      wx.showToast({ title: '孩子账号暂不支持编辑活动', icon: 'none' });
      wx.switchTab({ url: '/pages/index/index' });
      return;
    }
    // 测试项5：接收编辑模式参数
    if (options.id) {
      this.setData({
        isEdit: true,
        activityId: options.id,
        editMode: options.mode || 'all',
        instanceDate: options.date || ''
      });
      await this.loadActivityForEdit(options.id);
    } else {
      // 测试项6：新建活动时检查草稿
      const draft = formCache.loadDraft();
      if (draft && draft.data) {
        wx.showModal({
          title: '恢复草稿',
          content: '检测到未完成的活动草稿，是否恢复？',
          confirmText: '恢复',
          cancelText: '不恢复',
          success: (r) => {
            if (r.confirm) {
              this.setData(draft.data);
              if (this.data.calendarMonth) {
                this.buildCalendarDays(this.data.calendarMonth);
              }
            } else {
              formCache.clearDraft();
            }
          }
        });
      }
    }
    await this.loadChildren();
    await this.loadFamilyMembers();
    this.initCalendar();
  },

  // 测试项6：页面隐藏/卸载时保存草稿
  onHide() {
    if (!this.data.isEdit) {
      this._saveDraftToStorage();
    }
  },

  onUnload() {
    if (!this.data.isEdit) {
      this._saveDraftToStorage();
    }
  },

  _saveDraftToStorage() {
    const d = this.data;
    formCache.saveDraft({
      type: d.type,
      title: d.title,
      childIds: d.childIds,
      totalSessions: d.totalSessions,
      institution: d.institution,
      address: d.address,
      locationName: d.locationName,
      latitude: d.latitude,
      longitude: d.longitude,
      teacherName: d.teacherName,
      teacherPhone: d.teacherPhone,
      note: d.note,
      startTime: d.startTime,
      endTime: d.endTime,
      selectedDates: d.selectedDates,
      repeatBaseDates: d.repeatBaseDates,
      repeatType: d.repeatType,
      repeatDays: d.repeatDays,
      sameDropoffPickup: d.sameDropoffPickup,
      sameEveryTime: d.sameEveryTime,
      dropoffMemberId: d.dropoffMemberId,
      pickupMemberId: d.pickupMemberId,
      unifiedMemberId: d.unifiedMemberId,
      currentStep: d.currentStep,
      calendarMonth: d.calendarMonth
    });
  },

  // 加载孩子列表
  async loadChildren() {
    if (!app.globalData.familyId) return;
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
        const selectedIds = this.data.childIds || [];
        const children = await avatarUtil.resolveAvatarUrls(
          (res.result.data || []).map(child => ({
            ...child,
            shortName: this.getShortName(child.name),
            isSelected: selectedIds.includes(child._id)
          }))
        );
        this.setData({ children });
      }
    } catch (err) {
      console.error('加载孩子失败:', err);
    }
  },

  // 加载家庭成员列表
  async loadFamilyMembers() {
    if (!app.globalData.familyId) return;
    try {
      const res = await wx.cloud.callFunction({
        name: 'getFamilyMembers',
        data: {
          familyId: app.globalData.familyId,
          familyToken: app.globalData.familyToken
        }
      });
      if (res.result.code === 0 && res.result.data.members) {
        const familyMembers = await avatarUtil.resolveAvatarUrls(
          res.result.data.members.filter(member => member.role !== 'child').map(member => ({
            ...member,
            shortName: this.getShortName(member.name)
          }))
        );
        this.setData({ familyMembers });
      }
    } catch (err) {
      console.error('加载成员失败:', err);
    }
  },

  // 编辑模式加载原数据
  async loadActivityForEdit(id) {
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
        const a = res.result.data[0];
        const repeatType = a.repeatType || 'none';
        const savedDates = this.normalizeDates(a.selectedDates || []);
        const anchorDate = a.startDate || savedDates[0] || '';
        const repeatDays = a.repeatType === 'weekly'
          ? (a.repeatDays && a.repeatDays.length > 0 ? a.repeatDays : this.getRepeatDaysForDates(savedDates))
          : [];
        const repeatBaseDates = this.getInitialRepeatBaseDates(repeatType, anchorDate, savedDates, repeatDays, a.repeatBaseDates);
        const totalLimit = parseInt(a.totalSessions, 10) || 0;
        const shouldExpandRepeatDates = totalLimit && ['daily', 'weekly', 'monthly'].includes(repeatType);
        const selectedDates = shouldExpandRepeatDates
          ? this.buildSelectedDatesForState(repeatType, repeatBaseDates, repeatDays, totalLimit)
          : (savedDates.length > 0 ? savedDates : this.buildSelectedDatesForState(repeatType, repeatBaseDates, repeatDays, totalLimit));
        this.setData({
          originalActivity: a,
          type: a.type || 'interest',
          childIds: a.childIds || (a.childId ? [a.childId] : []),
          title: a.title || '',
          totalSessions: a.totalSessions ? String(a.totalSessions) : '',
          institution: a.institution || '',
          address: a.address || '',
          locationName: a.locationName || a.institution || '',
          latitude: a.latitude || null,
          longitude: a.longitude || null,
          teacherName: a.teacherName || '',
          teacherPhone: a.teacherPhone || '',
          note: a.note || '',
          startTime: a.startTime || '09:00',
          endTime: a.endTime || '10:00',
          selectedDates,
          repeatBaseDates,
          repeatType,
          repeatDays,
          sameDropoffPickup: a.sameDropoffPickup !== false,
          sameEveryTime: a.sameEveryTime !== false,
          dropoffMemberId: a.dropoffMemberId || '',
          pickupMemberId: a.pickupMemberId || '',
          unifiedMemberId: a.unifiedMemberId || a.dropoffMemberId || ''
        });
      }
    } catch (err) {
      console.error('加载活动失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // 初始化日历
  initCalendar() {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    this.setData({ calendarMonth: month });
    this.buildCalendarDays(month);
  },

  buildCalendarDays(monthStr) {
    const [year, month] = monthStr.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const lastDay = new Date(year, month, 0);
    let startDay = firstDay.getDay() || 7;
    startDay = startDay === 7 ? 0 : startDay;

    const days = [];
    const prevMonthLastDay = new Date(year, month - 1, 0).getDate();
    const today = this.formatDateStr(new Date());

    for (let i = startDay - 1; i >= 0; i--) {
      const d = new Date(year, month - 2, prevMonthLastDay - i);
      const dateStr = this.formatDateStr(d);
      days.push({
        date: dateStr,
        day: prevMonthLastDay - i,
        isOther: true,
        isToday: false,
        isSelected: this.isDateSelectedForCalendar(dateStr)
      });
    }
    for (let i = 1; i <= lastDay.getDate(); i++) {
      const d = new Date(year, month - 1, i);
      const dateStr = this.formatDateStr(d);
      days.push({
        date: dateStr,
        day: i,
        isOther: false,
        isToday: dateStr === today,
        isSelected: this.isDateSelectedForCalendar(dateStr)
      });
    }
    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let i = 1; i <= remaining; i++) {
        const d = new Date(year, month, i);
        const dateStr = this.formatDateStr(d);
        days.push({
          date: dateStr,
          day: i,
          isOther: true,
          isToday: false,
          isSelected: this.isDateSelectedForCalendar(dateStr)
        });
      }
    }
    this.setData({
      calendarDays: days,
      repeatPreviewText: this.getRepeatPreviewText()
    });
  },

  formatDateStr(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  parseDateStr(dateStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day);
  },

  getTodayDateStr() {
    return this.formatDateStr(new Date());
  },

  normalizeDates(dates) {
    return Array.from(new Set((dates || []).filter(Boolean))).sort();
  },

  getRuleBaseDates(dates) {
    const baseDates = dates !== undefined ? dates : this.data.repeatBaseDates;
    const normalizedBase = this.normalizeDates(baseDates);
    if (normalizedBase.length > 0) return normalizedBase;
    return this.normalizeDates(this.data.selectedDates);
  },

  getAnchorDate(dates = this.getRuleBaseDates()) {
    return this.normalizeDates(dates)[0] || '';
  },

  getInitialRepeatBaseDates(repeatType, anchor, selectedDates, repeatDays, savedBaseDates) {
    const explicitBase = this.normalizeDates(savedBaseDates || []);
    if (explicitBase.length > 0) return explicitBase;

    const normalizedDates = this.normalizeDates(selectedDates);
    if (repeatType === 'custom') return normalizedDates;
    if (repeatType !== 'weekly') return anchor ? [anchor] : normalizedDates.slice(0, 1);

    if (!anchor) return normalizedDates.slice(0, Math.max(repeatDays.length, 1));
    const days = repeatDays && repeatDays.length > 0
      ? repeatDays
      : this.getRepeatDaysForDates(normalizedDates);
    const baseDates = [];
    let cur = this.parseDateStr(anchor);
    let guard = 0;
    while (baseDates.length < days.length && guard < 14) {
      const dateStr = this.formatDateStr(cur);
      if (days.includes(this.getWeekdayNumber(dateStr))) {
        baseDates.push(dateStr);
      }
      cur = this.addDays(cur, 1);
      guard++;
    }
    return this.normalizeDates(baseDates.length > 0 ? baseDates : [anchor]);
  },

  getWeekdayNumber(dateStr) {
    const day = this.parseDateStr(dateStr).getDay();
    return day === 0 ? 7 : day;
  },

  getRepeatDaysForDates(dates) {
    return Array.from(new Set(this.normalizeDates(dates).map(date => this.getWeekdayNumber(date)))).sort((a, b) => a - b);
  },

  getTotalSessionsLimit() {
    const value = parseInt(this.data.totalSessions, 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  },

  addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  },

  getNextMonthlyDate(date, anchorDay) {
    let year = date.getFullYear();
    let month = date.getMonth();

    do {
      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
    } while (new Date(year, month + 1, 0).getDate() < anchorDay);

    return new Date(year, month, anchorDay);
  },

  getRepeatOccurrenceDates(repeatType, anchor, repeatDays, limit, sourceDates) {
    if (!anchor || !limit || limit <= 0) return [];

    if (repeatType === 'none') {
      return [anchor].slice(0, limit);
    }

    if (repeatType === 'custom') {
      return this.getRuleBaseDates(sourceDates).slice(0, limit);
    }

    const dates = [];
    const anchorDate = this.parseDateStr(anchor);

    if (repeatType === 'daily') {
      for (let i = 0; i < limit; i++) {
        dates.push(this.formatDateStr(this.addDays(anchorDate, i)));
      }
      return dates;
    }

    if (repeatType === 'weekly') {
      const days = repeatDays && repeatDays.length > 0
        ? repeatDays
        : this.getRepeatDaysForDates(this.getRuleBaseDates(sourceDates));
      if (days.length === 0) return [];

      let cur = new Date(anchorDate);
      let guard = 0;
      while (dates.length < limit && guard < limit * 14 + 370) {
        if (days.includes(cur.getDay() === 0 ? 7 : cur.getDay())) {
          dates.push(this.formatDateStr(cur));
        }
        cur = this.addDays(cur, 1);
        guard++;
      }
      return dates;
    }

    if (repeatType === 'monthly') {
      const anchorDay = anchorDate.getDate();
      let cur = new Date(anchorDate);
      while (dates.length < limit) {
        dates.push(this.formatDateStr(cur));
        cur = this.getNextMonthlyDate(cur, anchorDay);
      }
      return dates;
    }

    return [];
  },

  getLimitedRepeatDateSet(repeatType, anchor, repeatDays, sourceDates) {
    const limit = this.getTotalSessionsLimit();
    if (!limit) return null;
    return new Set(this.getRepeatOccurrenceDates(repeatType, anchor, repeatDays, limit, sourceDates));
  },

  getRepeatEndDate(repeatType, selectedDates, repeatDays, totalSessions) {
    if (!totalSessions || totalSessions <= 0) return '';
    const anchor = this.getAnchorDate(selectedDates);
    if (!anchor) return '';
    const dates = this.getRepeatOccurrenceDates(repeatType, anchor, repeatDays, totalSessions, selectedDates);
    return dates[dates.length - 1] || '';
  },

  buildSelectedDatesForState(repeatType, baseDates, repeatDays, explicitLimit) {
    const normalizedBase = this.normalizeDates(baseDates);
    const limit = explicitLimit !== undefined ? explicitLimit : this.getTotalSessionsLimit();

    if (repeatType === 'none') {
      return normalizedBase.slice(0, 1);
    }

    if (repeatType === 'custom') {
      return limit ? normalizedBase.slice(0, limit) : normalizedBase;
    }

    const anchor = this.getAnchorDate(normalizedBase);
    if (!anchor) return [];

    if (limit) {
      return this.getRepeatOccurrenceDates(repeatType, anchor, repeatDays, limit, normalizedBase);
    }

    if (repeatType === 'weekly') {
      return normalizedBase;
    }

    return [anchor];
  },

  isDateSelectedForCalendar(dateStr) {
    const repeatType = this.data.repeatType || 'none';
    const selectedDates = this.normalizeDates(this.data.selectedDates);
    const baseDates = this.getRuleBaseDates();
    const anchor = this.getAnchorDate(baseDates);
    if (!anchor) return false;

    if (this.getTotalSessionsLimit()) {
      return selectedDates.includes(dateStr);
    }

    if (repeatType === 'custom' || repeatType === 'none') {
      return selectedDates.includes(dateStr);
    }

    if (dateStr < anchor) return false;

    if (repeatType === 'daily') {
      return true;
    }

    if (repeatType === 'weekly') {
      const repeatDays = this.data.repeatDays && this.data.repeatDays.length > 0
        ? this.data.repeatDays
        : this.getRepeatDaysForDates(baseDates);
      return repeatDays.includes(this.getWeekdayNumber(dateStr));
    }

    if (repeatType === 'monthly') {
      return this.parseDateStr(dateStr).getDate() === this.parseDateStr(anchor).getDate();
    }

    return false;
  },

  getRepeatPreviewText() {
    const repeatType = this.data.repeatType || 'none';
    const baseDates = this.getRuleBaseDates();
    const anchor = this.getAnchorDate(baseDates);
    if (!anchor) return '';
    const limit = this.getTotalSessionsLimit();
    const countText = limit ? `，共 ${limit} 次` : '';

    if (repeatType === 'daily') {
      return `从 ${anchor} 起每天重复${countText}，日历已高亮对应日期`;
    }

    if (repeatType === 'weekly') {
      const names = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      const repeatDays = this.data.repeatDays && this.data.repeatDays.length > 0
        ? this.data.repeatDays
        : this.getRepeatDaysForDates(baseDates);
      const days = repeatDays.map(day => names[day]).join('、');
      return `从 ${anchor} 起每周${days ? ` ${days}` : ''}重复${countText}，日历已高亮对应日期`;
    }

    if (repeatType === 'monthly') {
      return `从 ${anchor} 起每月同日重复${countText}，日历已高亮对应日期`;
    }

    return '';
  },

  // ============ 步骤1 事件 ============
  onSelectType(e) {
    this.setData({ type: e.currentTarget.dataset.type });
  },

  onToggleChild(e) {
    const id = e.currentTarget.dataset.id;
    const ids = [...this.data.childIds];
    const idx = ids.indexOf(id);
    if (idx >= 0) ids.splice(idx, 1);
    else ids.push(id);
    this.setData({
      childIds: ids,
      children: this.data.children.map(child => ({
        ...child,
        isSelected: ids.includes(child._id)
      }))
    });
  },

  onInputTitle(e) { this.setData({ title: e.detail.value }); },
  onInputSessions(e) {
    this.setData({ totalSessions: e.detail.value });
    if (this.data.currentStep === 2 && this.data.calendarMonth) {
      this.syncRepeatSelectedDates();
    }
  },
  onInputInstitution(e) { this.setData({ institution: e.detail.value }); },
  onInputAddress(e) { this.setData({ address: e.detail.value }); },
  onInputTeacherName(e) { this.setData({ teacherName: e.detail.value }); },
  onInputTeacherPhone(e) { this.setData({ teacherPhone: e.detail.value }); },
  onInputNote(e) { this.setData({ note: e.detail.value }); },

  onChooseLocation() {
    const openLocationPicker = (nearby = {}) => {
      const options = {
        success: (res) => {
          const latitude = res.latitude !== undefined ? res.latitude : null;
          const longitude = res.longitude !== undefined ? res.longitude : null;
          this.setData({
            institution: res.name || this.data.institution,
            address: res.address || this.data.address,
            locationName: res.name || res.address || this.data.locationName,
            latitude,
            longitude
          });
        },
        fail: (err) => {
          if (err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
          console.error('选择地址失败:', err);
          wx.showToast({ title: '地图打开失败', icon: 'none' });
        }
      };

      if (Number.isFinite(Number(nearby.latitude)) && Number.isFinite(Number(nearby.longitude))) {
        options.latitude = Number(nearby.latitude);
        options.longitude = Number(nearby.longitude);
      }

      wx.chooseLocation(options);
    };

    if (typeof wx.getFuzzyLocation !== 'function') {
      openLocationPicker();
      return;
    }

    wx.getFuzzyLocation({
      type: 'gcj02',
      success: (res) => openLocationPicker(res),
      fail: (err) => {
        console.warn('获取大致位置失败，使用默认地图选点:', err);
        openLocationPicker();
      }
    });
  },

  onLocationAction() {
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
    const latitude = Number(this.data.latitude);
    const longitude = Number(this.data.longitude);
    return Number.isFinite(latitude) && Number.isFinite(longitude);
  },

  getLocationInfo() {
    const name = (this.data.locationName || this.data.institution || this.data.address || '活动地点').trim();
    const address = (this.data.address || this.data.institution || name).trim();
    return {
      name,
      address,
      latitude: Number(this.data.latitude),
      longitude: Number(this.data.longitude)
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

  onStartTimeChange(e) { this.setData({ startTime: e.detail.value }); },
  onEndTimeChange(e) { this.setData({ endTime: e.detail.value }); },

  // 步骤1 校验
  onNextStep1() {
    if (!this.data.title.trim()) {
      wx.showToast({ title: '请输入活动名称', icon: 'none' });
      return;
    }
    if (this.data.childIds.length === 0) {
      wx.showToast({ title: '请至少选择一个孩子', icon: 'none' });
      return;
    }
    this.setData({ currentStep: 2 });
    if (this.data.calendarMonth) {
      this.buildCalendarDays(this.data.calendarMonth);
    }
  },

  // ============ 步骤2 事件 ============
  onPrevStep2() {
    this.setData({ currentStep: 1 });
  },

  onPrevMonth() {
    const [y, m] = this.data.calendarMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.setData({ calendarMonth: month });
    this.buildCalendarDays(month);
  },

  onNextMonth() {
    const [y, m] = this.data.calendarMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.setData({ calendarMonth: month });
    this.buildCalendarDays(month);
  },

  onToggleDate(e) {
    const date = e.currentTarget.dataset.date;
    if (this.data.calendarDays.find(d => d.date === date && d.isOther)) return;
    const currentRepeatType = this.data.repeatType;
    let baseDates = this.getRuleBaseDates();

    if (currentRepeatType === 'daily' || currentRepeatType === 'monthly') {
      baseDates = [date];
    } else if (currentRepeatType === 'weekly') {
      const weekday = this.getWeekdayNumber(date);
      const repeatDaysSet = new Set(this.data.repeatDays && this.data.repeatDays.length > 0
        ? this.data.repeatDays
        : this.getRepeatDaysForDates(baseDates));
      if (repeatDaysSet.has(weekday)) {
        repeatDaysSet.delete(weekday);
        baseDates = baseDates.filter(item => this.getWeekdayNumber(item) !== weekday);
      } else {
        repeatDaysSet.add(weekday);
        baseDates.push(date);
      }
    } else {
      const idx = baseDates.indexOf(date);
      if (idx >= 0) {
        baseDates.splice(idx, 1);
      } else {
        const limit = this.getTotalSessionsLimit();
        if (limit && baseDates.length >= limit) {
          wx.showToast({ title: `最多选择 ${limit} 个日期`, icon: 'none' });
          return;
        }
        baseDates.push(date);
      }
    }
    baseDates = this.normalizeDates(baseDates);

    let repeatType = currentRepeatType;
    if (!['daily', 'weekly', 'monthly'].includes(currentRepeatType)) {
      repeatType = baseDates.length > 1 ? 'custom' : 'none';
    }

    const repeatDays = repeatType === 'weekly' ? this.getRepeatDaysForDates(baseDates) : [];
    const selectedDates = this.buildSelectedDatesForState(repeatType, baseDates, repeatDays);
    this.setData({
      selectedDates,
      repeatBaseDates: baseDates,
      repeatType,
      repeatDays
    });
    this.buildCalendarDays(this.data.calendarMonth);
  },

  onSelectRepeat(e) {
    const repeatType = e.currentTarget.dataset.type;
    let baseDates = this.getRuleBaseDates();

    if (baseDates.length === 0) {
      baseDates = [this.getTodayDateStr()];
    }

    if (repeatType === 'none' || repeatType === 'daily' || repeatType === 'monthly') {
      baseDates = [baseDates[0]];
    }

    const repeatDays = repeatType === 'weekly' ? this.getRepeatDaysForDates(baseDates) : [];
    const selectedDates = this.buildSelectedDatesForState(repeatType, baseDates, repeatDays);
    this.setData({
      repeatType,
      selectedDates,
      repeatBaseDates: baseDates,
      repeatDays
    });
    this.buildCalendarDays(this.data.calendarMonth);
  },

  syncRepeatSelectedDates() {
    const repeatType = this.data.repeatType || 'none';
    const baseDates = this.getRuleBaseDates();
    const repeatDays = repeatType === 'weekly'
      ? this.getRepeatDaysForDates(baseDates)
      : [];
    this.setData({
      selectedDates: this.buildSelectedDatesForState(repeatType, baseDates, repeatDays),
      repeatBaseDates: baseDates,
      repeatDays
    });
    this.buildCalendarDays(this.data.calendarMonth);
  },

  onToggleSameDropoff() {
    this.setData({ sameDropoffPickup: !this.data.sameDropoffPickup });
  },

  onToggleSameEveryTime() {
    this.setData({ sameEveryTime: !this.data.sameEveryTime });
  },

  onSelectMember(e) {
    const id = e.currentTarget.dataset.id;
    if (this.data.sameDropoffPickup) {
      this.setData({ unifiedMemberId: id, dropoffMemberId: id, pickupMemberId: id });
    } else {
      // 根据 data-role 区分
      const role = e.currentTarget.dataset.role;
      if (role === 'dropoff') {
        this.setData({ dropoffMemberId: id });
      } else {
        this.setData({ pickupMemberId: id });
      }
    }
  },

  // ============ 保存 ============
  async onSave() {
    const data = this.data;
    const totalSessions = data.totalSessions ? parseInt(data.totalSessions, 10) : null;
    const repeatBaseDates = this.getRuleBaseDates();
    const repeatDays = data.repeatType === 'weekly'
      ? (data.repeatDays && data.repeatDays.length > 0 ? data.repeatDays : this.getRepeatDaysForDates(repeatBaseDates))
      : [];
    const limitedSelectedDates = this.buildSelectedDatesForState(data.repeatType, repeatBaseDates, repeatDays);
    const startDate = limitedSelectedDates[0] || '';
    const isRepeatSchedule = ['custom', 'daily', 'weekly', 'monthly'].includes(data.repeatType);
    const endDate = isRepeatSchedule && totalSessions
      ? this.getRepeatEndDate(data.repeatType, limitedSelectedDates, repeatDays, totalSessions)
      : '';
    // 校验
    const error = activityValidator.validateActivity({
      childIds: data.childIds,
      title: data.title,
      startDate,
      endDate,
      startTime: data.startTime,
      endTime: data.endTime,
      repeatType: data.repeatType,
      repeatDays
    });
    if (error) {
      wx.showToast({ title: error, icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });
    try {
      const payload = {
        familyId: app.globalData.familyId,
        familyToken: app.globalData.familyToken,
        type: data.type,
        title: data.title.trim(),
        childIds: data.childIds,
        totalSessions,
        institution: data.institution,
        address: data.address,
        locationName: data.locationName,
        latitude: data.latitude,
        longitude: data.longitude,
        teacherName: data.teacherName,
        teacherPhone: data.teacherPhone,
        note: data.note,
        startDate,
        endDate,
        startTime: data.startTime,
        endTime: data.endTime,
        selectedDates: limitedSelectedDates,
        repeatBaseDates,
        repeatType: data.repeatType,
        repeatDays,
        sameDropoffPickup: data.sameDropoffPickup,
        sameEveryTime: data.sameEveryTime,
        dropoffMemberId: data.dropoffMemberId,
        pickupMemberId: data.pickupMemberId,
        unifiedMemberId: data.unifiedMemberId
      };

      const fnName = data.isEdit ? 'updateActivity' : 'createActivity';
      const fnData = data.isEdit
        ? { ...payload, id: data.activityId, mode: data.editMode, instanceDate: data.instanceDate }
        : payload;
      const res = await wx.cloud.callFunction({ name: fnName, data: fnData });

      wx.hideLoading();
      // 测试项1：处理冲突响应
      if (res.result.code === 1 && res.result.conflicts) {
        const conflictInfo = res.result.conflicts.map(c =>
          `「${c.title}」${c.startTime}-${c.endTime}`
        ).join('\n');
        wx.showModal({
          title: '检测到时间冲突',
          content: `以下活动时间冲突：\n${conflictInfo}\n\n是否覆盖这些活动？`,
          confirmText: '覆盖',
          cancelText: '取消',
          success: async (r) => {
            if (r.confirm) {
              // 重新提交，带 forceOverride
              this._submitWithOverride(fnName, fnData);
            }
          }
        });
        return;
      }
      if (res.result.code === 0) {
        // 测试项6：保存成功后清除草稿
        formCache.clearDraft();
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 1500);
      } else {
        wx.showToast({ title: res.result.msg || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('保存失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  onCancel() {
    // 测试项6：取消编辑时清除草稿
    if (!this.data.isEdit) {
      formCache.clearDraft();
    }
    wx.navigateBack();
  },

  // 测试项1：带覆盖标记重新提交
  async _submitWithOverride(fnName, fnData) {
    wx.showLoading({ title: '保存中...' });
    try {
      const res = await wx.cloud.callFunction({
        name: fnName,
        data: { ...fnData, forceOverride: true }
      });
      wx.hideLoading();
      if (res.result.code === 0) {
        formCache.clearDraft();
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => wx.navigateBack(), 1500);
      } else {
        wx.showToast({ title: res.result.msg || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('覆盖保存失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  getShortName(name = '') {
    const chars = Array.from(name);
    return chars.length > 2 ? chars.slice(-2).join('') : name;
  }
});
