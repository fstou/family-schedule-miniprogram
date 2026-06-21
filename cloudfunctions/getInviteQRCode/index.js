// cloudfunctions/getInviteQRCode/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const { inviteCode } = event;

    if (!inviteCode) {
      return { code: -1, msg: '邀请码不能为空' };
    }

    // 验证家庭存在
    const familyRes = await db.collection('families')
      .where({ inviteCode: inviteCode.toUpperCase() })
      .get();

    if (familyRes.data.length === 0) {
      return { code: -1, msg: '邀请码无效' };
    }

    // 生成小程序码
    const result = await cloud.openapi.wxacode.getUnlimited({
      scene: inviteCode.toUpperCase(),
      page: 'pages/join-family/join-family',
      width: 430,
      isHyaline: true
    });

    if (!result || !result.buffer) {
      return { code: -1, msg: '二维码生成失败' };
    }

    // 上传到云存储
    const cloudPath = `qrcodes/${inviteCode.toUpperCase()}.png`;
    const uploadRes = await cloud.uploadFile({
      cloudPath: cloudPath,
      fileContent: result.buffer
    });

    return {
      code: 0,
      msg: 'success',
      data: {
        fileID: uploadRes.fileID
      }
    };

  } catch (err) {
    console.error('getInviteQRCode error:', err);
    return {
      code: -1,
      msg: '二维码生成失败',
      error: err.message || err
    };
  }
};
