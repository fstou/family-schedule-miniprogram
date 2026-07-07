function withAvatarUrl(item = {}) {
  return {
    ...item,
    avatarUrl: item.avatarUrl || item.avatar || ''
  };
}

/**
 * 将 cloud:// 文件ID 转换为临时 HTTPS URL。
 * 转换失败时不清除原始 avatar 字段（其他逻辑可能用到），
 * 但 avatarUrl 置空，让 WXML 走颜色圆点兜底，避免渲染层 500 错误。
 */
async function resolveAvatarUrls(items = []) {
  const normalized = (items || []).map(withAvatarUrl);
  const cloudFileIds = Array.from(new Set(
    normalized
      .map(item => item.avatar)
      .filter(avatar => typeof avatar === 'string' && avatar.startsWith('cloud://'))
  ));

  // 无云文件ID或SDK不可用时，清除无效的 cloud:// avatarUrl
  if (
    cloudFileIds.length === 0 ||
    typeof wx === 'undefined' ||
    !wx.cloud ||
    typeof wx.cloud.getTempFileURL !== 'function'
  ) {
    return normalized.map(item => ({
      ...item,
      avatarUrl: item.avatarUrl && item.avatarUrl.startsWith('cloud://') ? '' : item.avatarUrl
    }));
  }

  try {
    const res = await wx.cloud.getTempFileURL({ fileList: cloudFileIds });
    const urlMap = {};
    (res.fileList || []).forEach(file => {
      if (file.fileID && file.tempFileURL) {
        urlMap[file.fileID] = file.tempFileURL;
      }
    });
    return normalized.map(item => ({
      ...item,
      avatarUrl: urlMap[item.avatar] || ''
    }));
  } catch (err) {
    console.error('解析头像地址失败:', err);
    // 降级：清除无效的 cloud:// URL，让渲染层显示颜色圆点
    return normalized.map(item => ({
      ...item,
      avatarUrl: item.avatarUrl && item.avatarUrl.startsWith('cloud://') ? '' : item.avatarUrl
    }));
  }
}

module.exports = {
  withAvatarUrl,
  resolveAvatarUrls
};
