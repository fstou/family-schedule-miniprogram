// utils/colorUtil.js - 颜色生成工具

// 预定义的小孩标识颜色（确保对比度足够）
const CHILD_COLORS = [
  '#FF6B6B', // 红色
  '#4ECDC4', // 青色
  '#45B7D1', // 蓝色
  '#96CEB4', // 绿色
  '#FFEAA7', // 黄色
  '#DDA0DD', // 紫色
  '#FF8C42', // 橙色
  '#98D8C8', // 薄荷绿
  '#F7DC6F', // 浅黄
  '#BB8FCE'  // 浅紫
];

/**
 * 为小孩生成唯一标识颜色
 * @param {Array} existingColors - 已使用的颜色列表
 * @returns {string} 颜色值
 */
function generateChildColor(existingColors) {
  const available = CHILD_COLORS.filter(c => !existingColors.includes(c));
  if (available.length > 0) {
    return available[0];
  }
  // 如果预定义颜色用完，生成随机颜色
  return '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
}

/**
 * 根据活动类型获取颜色
 */
function getTypeColor(type) {
  const colorMap = {
    'school': '#4CAF50',
    'class': '#2196F3',
    'interest': '#FF9800',
    'family': '#E91E63',
    'other': '#9E9E9E'
  };
  return colorMap[type] || '#9E9E9E';
}

/**
 * 获取颜色对应的浅色背景
 */
function getLightColor(color) {
  // 简单实现：加透明度
  return color + '20';
}

/**
 * 判断颜色是否为深色
 */
function isDarkColor(color) {
  const hex = color.replace('#', '');
  const r = parseInt(hex.substr(0, 2), 16);
  const g = parseInt(hex.substr(2, 2), 16);
  const b = parseInt(hex.substr(4, 2), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness < 128;
}

/**
 * 测试项2：根据活动关联的孩子获取显示颜色
 * @param {Object} activity - 活动对象
 * @param {Array} children - 孩子列表
 * @returns {string} 颜色值
 */
function getActivityDisplayColor(activity, children) {
  const childIds = activity.childIds || (activity.childId ? [activity.childId] : []);
  if (childIds.length === 0) return '#9E9E9E';
  const primaryChild = (children || []).find(c => c._id === childIds[0]);
  return primaryChild?.color || '#9E9E9E';
}

/**
 * 测试项2：获取活动的所有孩子颜色（用于多孩子指示）
 * @param {Object} activity - 活动对象
 * @param {Array} children - 孩子列表
 * @returns {Array} 颜色值数组
 */
function getActivityChildColors(activity, children) {
  const childIds = activity.childIds || (activity.childId ? [activity.childId] : []);
  return childIds.map(id => {
    const child = (children || []).find(c => c._id === id);
    return child?.color || '#9E9E9E';
  });
}

module.exports = {
  CHILD_COLORS,
  generateChildColor,
  getTypeColor,
  getLightColor,
  isDarkColor,
  getActivityDisplayColor,
  getActivityChildColors
};
