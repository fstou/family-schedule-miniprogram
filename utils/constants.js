// utils/constants.js - 共享常量（消除各页面重复定义）
// 注意：云函数需要内联使用，不能 require 此文件

const ROLE_LABEL_MAP = {
  'parent': '家长',
  'father': '爸爸',
  'mother': '妈妈',
  'grandfather_p': '爷爷',
  'grandmother_p': '奶奶',
  'grandfather_m': '姥爷',
  'grandmother_m': '姥姥',
  'aunt': '阿姨',
  'child': '孩子',
  'other': '其他'
};

const ROLE_OPTIONS = [
  { value: 'parent', label: '家长' },
  { value: 'father', label: '爸爸' },
  { value: 'mother', label: '妈妈' },
  { value: 'grandfather_p', label: '爷爷' },
  { value: 'grandmother_p', label: '奶奶' },
  { value: 'grandfather_m', label: '姥爷' },
  { value: 'grandmother_m', label: '姥姥' },
  { value: 'aunt', label: '阿姨' },
  { value: 'other', label: '其他' }
];

const TYPE_NAME_MAP = {
  'school': '上学/放学',
  'class': '辅导课',
  'interest': '兴趣班',
  'family': '家庭活动',
  'other': '其他'
};

const TYPE_ICON_MAP = {
  'school': '🏫',
  'class': '📚',
  'interest': '🎨',
  'family': '👨‍👩‍👧',
  'other': '📌'
};

const TYPE_COLOR_MAP = {
  'school': '#5EC4A8',
  'class': '#5B9BD5',
  'interest': '#FFB940',
  'family': '#E8587C',
  'other': '#9B7BCF'
};

const TYPE_BG_MAP = {
  'school': '#D4F0E5',
  'class': '#D8EAF7',
  'interest': '#FFF3D6',
  'family': '#FBD8E2',
  'other': '#E8DEF7'
};

const TYPE_FG_MAP = {
  'school': '#3DA888',
  'class': '#3D7DB8',
  'interest': '#B07A0A',
  'family': '#CF3D63',
  'other': '#6B4BA8'
};

const TYPE_OPTIONS = [
  { value: 'school', label: '🏫 上学' },
  { value: 'class', label: '📚 辅导课' },
  { value: 'interest', label: '🎨 兴趣班' },
  { value: 'family', label: '👨‍👩‍👧 家庭活动' },
  { value: 'other', label: '📌 其他' }
];

const REPEAT_OPTIONS = [
  { value: 'none', label: '不重复' },
  { value: 'daily', label: '每天' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
  { value: 'custom', label: '按所选日期' }
];

const ATTENDANCE_STATUS = {
  'pending': { label: '待上课', cls: 'status-pending' },
  'done': { label: '正常上课', cls: 'status-done' },
  'leave': { label: '请假', cls: 'status-leave' },
  'makeup': { label: '已补课', cls: 'status-makeup' }
};

// 活动状态常量（v1.4.0 新增）
const ACTIVITY_STATUS = {
  'active': {
    label: '进行中',
    icon: '▶️',
    color: '#5EC4A8',
    bg: '#D4F0E5'
  },
  'completed': {
    label: '✅已完成',
    icon: '✓',
    color: '#5B9BD5',
    bg: '#D8EAF7'
  },
  'cancelled': {
    label: '❌已取消',
    icon: '✕',
    color: '#E8587C',
    bg: '#FBD8E2'
  },
  'postponed': {
    label: '⏳改期中',
    icon: '↻',
    color: '#FFB940',
    bg: '#FFF3D6'
  }
};

// 状态操作选项（v1.4.0 新增，3选1去除"取消后续所有"）
const STATUS_ACTIONS = {
  singleCancel: [
    { value: 'reschedule', label: '📅 改期到其他日期', icon: 'calendar' },
    { value: 'delete', label: '🗑️ 删除此活动', icon: 'delete', danger: true }
  ],
  repeatCancel: [
    // 3选1：仅本次改期 / 仅取消本次 / 增加补课
    // 注："取消后续所有"等同于删除活动，通过活动管理入口操作
    { value: 'reschedule', label: '🔄 仅本次改期', icon: 'reschedule' },
    { value: 'single', label: '✕ 仅本次取消', icon: 'single' },
    { value: 'add', label: '➕ 增加补课', icon: 'add' }
  ]
};

const CHILD_COLOR_PALETTE = [
  '#FFB940', '#5EC4A8', '#E8587C', '#5B9BD5', '#9B7BCF', '#FF7A5C'
];

module.exports = {
  ROLE_LABEL_MAP,
  ROLE_OPTIONS,
  TYPE_NAME_MAP,
  TYPE_ICON_MAP,
  TYPE_COLOR_MAP,
  TYPE_BG_MAP,
  TYPE_FG_MAP,
  TYPE_OPTIONS,
  REPEAT_OPTIONS,
  ATTENDANCE_STATUS,
  ACTIVITY_STATUS,
  STATUS_ACTIONS,
  CHILD_COLOR_PALETTE
};
