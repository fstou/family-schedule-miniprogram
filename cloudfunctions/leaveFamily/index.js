// cloudfunctions/leaveFamily/index.js
// 退出家庭：删除当前用户在 family_members 中的成员记录。
// 解决「退出登录」假退出、以及 joinFamily 提示“请先退出”却无退出入口的死路问题。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    if (!openId) {
      return { code: -1, msg: '获取用户信息失败' };
    }

    // 按 openId 找到该用户的成员记录（正常只有一条）
    const memberRes = await db.collection('family_members')
      .where({ openId })
      .get();

    if (memberRes.data.length === 0) {
      // 本就不在任何家庭，幂等返回成功
      return { code: 0, msg: '您当前未加入任何家庭' };
    }

    let removed = 0;
    for (const member of memberRes.data) {
      await db.collection('family_members').doc(member._id).remove();
      removed++;
    }

    return {
      code: 0,
      msg: '已退出家庭',
      data: { removed }
    };

  } catch (err) {
    console.error('leaveFamily error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err.message
    };
  }
};
