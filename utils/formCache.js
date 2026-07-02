// utils/formCache.js
// 测试项6：表单草稿缓存工具
// 用于活动编辑页面的跨页面数据恢复

const DRAFT_KEY = 'activityDraft';
const DRAFT_TTL = 24 * 60 * 60 * 1000; // 24小时过期

/**
 * 保存表单草稿到本地存储
 * @param {Object} formData - 表单数据
 */
function saveDraft(formData) {
  try {
    wx.setStorageSync(DRAFT_KEY, {
      data: formData,
      timestamp: Date.now()
    });
  } catch (err) {
    console.error('保存草稿失败:', err);
  }
}

/**
 * 加载草稿（自动检查过期）
 * @returns {Object|null} 草稿数据 { data, timestamp } 或 null
 */
function loadDraft() {
  try {
    const draft = wx.getStorageSync(DRAFT_KEY);
    if (!draft) return null;

    // 检查是否过期
    if (Date.now() - draft.timestamp > DRAFT_TTL) {
      wx.removeStorageSync(DRAFT_KEY);
      return null;
    }
    return draft;
  } catch (err) {
    console.error('加载草稿失败:', err);
    return null;
  }
}

/**
 * 清除草稿
 */
function clearDraft() {
  try {
    wx.removeStorageSync(DRAFT_KEY);
  } catch (err) {
    console.error('清除草稿失败:', err);
  }
}

module.exports = {
  saveDraft,
  loadDraft,
  clearDraft
};
