function withAvatarUrl(item = {}) {
  return {
    ...item,
    avatarUrl: item.avatarUrl || item.avatar || ''
  };
}

async function resolveAvatarUrls(items = []) {
  const normalized = (items || []).map(withAvatarUrl);
  const cloudFileIds = Array.from(new Set(
    normalized
      .map(item => item.avatar)
      .filter(avatar => typeof avatar === 'string' && avatar.startsWith('cloud://'))
  ));

  if (
    cloudFileIds.length === 0 ||
    typeof wx === 'undefined' ||
    !wx.cloud ||
    typeof wx.cloud.getTempFileURL !== 'function'
  ) {
    return normalized;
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
      avatarUrl: urlMap[item.avatar] || item.avatarUrl
    }));
  } catch (err) {
    console.error('解析头像地址失败:', err);
    return normalized;
  }
}

module.exports = {
  withAvatarUrl,
  resolveAvatarUrls
};
