// pages/edit/edit.js
const app = getApp();
const dateUtil = require('../../utils/dateUtil');
const notifyUtil = require('../../utils/notifyUtil');
const { validateActivity } = require('../../utils/activityValidator');

// 系统预置角色
const PRESET_ROLES = [
  { role: 'father', label: '爸爸', color: '#4A90D9' },
  { role: 'mother', label: '妈妈', color: '#E91E63' },
  { role: 'grandfather_p', label: '爷爷', color: '#FF9800' },
  { role: 'grandmother_p', label: '奶奶', color: '#FF5722' },
  { role: 'grandfather_m', label: '姥爷', color: '#9C27B0' },
  { role: 'grandmother_m', label: '姥姥', color: '#673AB7' },
  { role: 'aunt', label: '阿姨', color: '#009688' },
  { role: 'other', label: '其他', color: '#9E9E9E' }
];

Page({
  data: {
    isEdit: false,
    activityId: '',
    children: [],
    selectedChildIds: [],     // 已选中的小孩ID数组
    typeOptions: [
      { type: 'school', name: '上学/放学', icon: '🏫' },
      { type: 'class', name: '辅导课', icon: '📚' },
      { type: 'interest', name: '兴趣班', icon: '🎨' },
      { type: 'family', name: '家庭活动', icon: '👨👩👧' },
      { type: 'other', name: '其他', icon: '📌' }
    ],
    notifyOptions: [],
    presetRoles: PRESET_ROLES,
    roleLabelMap: {
      'father': '爸爸',
      'mother': '妈妈',
      'grandfather_p': '爷爷',
      'grandmother_p': '奶奶',
      'grandfather_m': '姥爷',
      'grandmother_m': '姥姥',
      'aunt': '阿姨',
      'other': '其他'
    },
    selectedRoles: [],        // 已选中的角色
    selectedRoleNames: {},     // 自定义名称 { father: '张三', ... }
    form: {
      childIds: [],           // 关联的小孩ID数组
      title: '',
      type: 'class',
      typeName: '',
      location: '',
      address: '',
      startDate: '',
      endDate: '',
      startTime: '',
      endTime: '',
      repeatType: 'none',
      repeatDays: [],
      assigneeRoles: [],     // 接送安排角色列表 [{role, name}]
      notes: '',
      notifyMinutes: 0
    }
  },

  async onLoad(options) {
    await app.waitForInit();
    this.setData({
      notifyOptions: notifyUtil.getNotifyOptions()
    });

    if (options.id) {
      // 编辑模式
      this.setData({
        isEdit: true,
        activityId: options.id
      });
      this.loadActivity(options.id);
      wx.setNavigationBarTitle({ title: '编辑日程' });
    } else {
      // 新增模式
      this.setData({
        'form.startDate': dateUtil.getToday(),
        'form.startTime': '08:00',
        'form.endTime': '09:00'
      });
      wx.setNavigationBarTitle({ title: '新增日程' });

      // 如果从日程主页传入了 childId 参数，自动关联该小孩
      if (options.childId) {
        this.setData({
          selectedChildIds: [options.childId],
          'form.childIds': [options.childId]
        });
      }
    }

    this.loadChildren();
  },

  // 加载小孩列表
  async loadChildren() {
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
        const children = res.result.data;
        this.setData({ children });

        // 新增模式：如果没有传入 childId 且只有一个小孩，自动选中
        if (!this.data.isEdit && this.data.selectedChildIds.length === 0 && children.length === 1) {
          this.setData({ selectedChildIds: [children[0]._id] });
        }
      }
    } catch (err) {
      console.error('加载小孩列表失败:', err);
    }
  },

  // 加载活动详情（编辑模式）
  async loadActivity(id) {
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

        // 兼容旧数据：childId 转 childIds
        let childIds = activity.childIds || [];
        if (!childIds.length && activity.childId) {
          childIds = [activity.childId];
        }

        const form = {
          childIds: childIds,
          title: activity.title || '',
          type: activity.type || 'class',
          typeName: activity.typeName || '',
          location: activity.location || '',
          address: activity.address || '',
          startDate: activity.startDate || '',
          endDate: activity.endDate || '',
          startTime: activity.startTime || '',
          endTime: activity.endTime || '',
          repeatType: activity.repeatType || 'none',
          repeatDays: activity.repeatDays || [],
          assigneeRoles: activity.assigneeRoles || [],
          notes: activity.notes || '',
          notifyMinutes: activity.notifyMinutes || 0
        };
        this.setData({
          form,
          selectedChildIds: childIds
        });

        // 恢复接送安排选中状态
        if (form.assigneeRoles && form.assigneeRoles.length > 0) {
          const selectedRoles = form.assigneeRoles.map(ar => ar.role);
          const selectedRoleNames = {};
          form.assigneeRoles.forEach(ar => {
            if (ar.name) {
              selectedRoleNames[ar.role] = ar.name;
            }
          });
          this.setData({ selectedRoles, selectedRoleNames });
        }
      }
    } catch (err) {
      console.error('加载活动详情失败:', err);
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  // 选择/取消选择小孩（支持多选）
  onSelectChild(e) {
    const id = e.currentTarget.dataset.id;
    let selectedChildIds = [...this.data.selectedChildIds];
    const index = selectedChildIds.indexOf(id);
    if (index >= 0) {
      selectedChildIds.splice(index, 1);
    } else {
      selectedChildIds.push(id);
    }
    this.setData({ selectedChildIds });
  },

  // 全选/取消全选小孩
  onSelectAllChildren() {
    const { children, selectedChildIds } = this.data;
    if (children.length === 0) {
      wx.showToast({ title: '请先添加小孩', icon: 'none' });
      return;
    }
    if (selectedChildIds.length === children.length) {
      // 已全选，取消全选
      this.setData({ selectedChildIds: [] });
    } else {
      // 全选
      this.setData({ selectedChildIds: children.map(c => c._id) });
    }
  },

  // 输入变化
  onInputChange(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: e.detail.value });
  },

  // 选择活动类型
  onSelectType(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ 'form.type': type });
  },

  // 开始日期变化
  onStartDateChange(e) {
    this.setData({ 'form.startDate': e.detail.value });
  },

  // 结束日期变化
  onEndDateChange(e) {
    this.setData({ 'form.endDate': e.detail.value });
  },

  // 清除结束日期
  onClearEndDate() {
    this.setData({ 'form.endDate': '' });
  },

  // 开始时间变化
  onStartTimeChange(e) {
    this.setData({ 'form.startTime': e.detail.value });
  },

  // 结束时间变化
  onEndTimeChange(e) {
    this.setData({ 'form.endTime': e.detail.value });
  },

  // 选择重复类型
  onSelectRepeat(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ 'form.repeatType': type });
    // 切换到每周时，如果还没选择任何星期，默认选中当前星期
    if (type === 'weekly' && this.data.form.repeatDays.length === 0) {
      const today = new Date();
      const dayOfWeek = today.getDay() === 0 ? 7 : today.getDay();
      this.setData({ 'form.repeatDays': [dayOfWeek] });
    }
  },

  // 切换星期选择
  onToggleWeekDay(e) {
    const day = parseInt(e.currentTarget.dataset.day);
    let repeatDays = [...this.data.form.repeatDays];
    const index = repeatDays.indexOf(day);
    if (index >= 0) {
      repeatDays.splice(index, 1);
    } else {
      repeatDays.push(day);
    }
    // 排序
    repeatDays.sort((a, b) => a - b);
    this.setData({ 'form.repeatDays': repeatDays });
  },

  // 切换接送角色
  onToggleRole(e) {
    const role = e.currentTarget.dataset.role;
    let selectedRoles = [...this.data.selectedRoles];
    const index = selectedRoles.indexOf(role);
    if (index >= 0) {
      selectedRoles.splice(index, 1);
      // 清除该角色的自定义名称
      const selectedRoleNames = { ...this.data.selectedRoleNames };
      delete selectedRoleNames[role];
      this.setData({ selectedRoles, selectedRoleNames });
    } else {
      selectedRoles.push(role);
      this.setData({ selectedRoles });
    }
  },

  // 接送角色自定义名称输入
  onRoleNameInput(e) {
    const role = e.currentTarget.dataset.role;
    const name = e.detail.value;
    this.setData({ [`selectedRoleNames.${role}`]: name });
  },

  // 选择提醒时间
  onSelectNotify(e) {
    const minutes = parseInt(e.currentTarget.dataset.minutes);
    this.setData({ 'form.notifyMinutes': minutes });
  },

  // 提交表单
  async onSubmit() {
    const { form, isEdit, activityId, selectedChildIds, selectedRoles, selectedRoleNames } = this.data;

    // 表单验证（与云函数共用 activityValidator 规则）
    const errMsg = validateActivity({
      childIds: selectedChildIds,
      title: form.title,
      startDate: form.startDate,
      endDate: form.endDate,
      startTime: form.startTime,
      endTime: form.endTime,
      repeatType: form.repeatType,
      repeatDays: form.repeatDays
    });
    if (errMsg) {
      wx.showToast({ title: errMsg, icon: 'none' });
      return;
    }

    wx.showLoading({ title: '保存中...' });

    try {
      // 构建接送角色数据
      const assigneeRoles = selectedRoles.map(role => ({
        role,
        name: selectedRoleNames[role] || ''
      }));

      // 构建提交数据
      const submitData = {
        ...form,
        familyId: app.globalData.familyId,
        familyToken: app.globalData.familyToken,
        memberId: app.globalData.userInfo ? app.globalData.userInfo._id : '',
        childIds: selectedChildIds,
        // 兼容旧字段：取第一个小孩ID作为 childId
        childId: selectedChildIds[0] || '',
        assigneeRoles,
        // 兼容旧字段：assigneeIds 从角色列表提取
        assigneeIds: []
      };

      let res;
      if (isEdit) {
        res = await wx.cloud.callFunction({
          name: 'updateActivity',
          data: {
            id: activityId,
            ...submitData,
            mode: 'all'
          }
        });
      } else {
        res = await wx.cloud.callFunction({
          name: 'createActivity',
          data: submitData
        });
      }

      wx.hideLoading();

      if (res.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => {
          wx.navigateBack();
        }, 1500);
      } else {
        wx.showToast({ title: res.result.msg || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      console.error('保存失败:', err);
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  }
});
