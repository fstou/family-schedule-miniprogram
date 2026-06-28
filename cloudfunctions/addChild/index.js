// cloudfunctions/addChild/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;

    // 安全校验
    const { familyId, familyToken } = event;
    if (!familyId) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families').doc(familyId).get();
    const family = familyRes.data;
    if (!family) {
      return { code: -1, msg: '家庭不存在' };
    }

    const tokenMatched = !!familyToken && family.familyToken === familyToken;
    const memberRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    const isFamilyMember = memberRes.data.length > 0;

    if (!tokenMatched && !isFamilyMember) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    if (!event.name || !event.name.trim()) {
      return { code: -1, msg: '请输入小孩姓名' };
    }

    // 构建小孩数据
    const child = {
      familyId: familyId,
      name: event.name.trim(),
      avatar: event.avatar || '',
      color: event.color || '#FF6B6B',
      school: event.school || '',
      grade: event.grade || '',
      notes: event.notes || '',
      wechatBindStatus: 'unbound',
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    };

    const res = await db.collection('children').add({
      data: child
    });

    return {
      code: 0,
      msg: 'success',
      data: { _id: res._id }
    };

  } catch (err) {
    console.error('addChild error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
