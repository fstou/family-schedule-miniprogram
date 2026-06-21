// cloudfunctions/getFamilyMembers/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;

    // 安全校验
    const { familyId, familyToken } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 如果请求的是单个小孩信息
    if (event.type === 'child' && event.childId) {
      try {
        const childRes = await db.collection('children')
          .doc(event.childId)
          .get();
        if (!childRes.data || childRes.data.familyId !== familyId) {
          return { code: -1, msg: '小孩不存在' };
        }
        return {
          code: 0,
          data: childRes.data  // doc().get() 返回 { data: <对象> }
        };
      } catch (err) {
        return { code: -1, msg: '小孩不存在' };
      }
    }

    // 如果请求的是特定成员（使用 in 查询替代正则匹配）
    if (event.memberIds && event.memberIds.length > 0) {
      const membersRes = await db.collection('family_members')
        .where({
          _id: _.in(event.memberIds),
          familyId
        })
        .get();
      return {
        code: 0,
        data: membersRes.data
      };
    }

    // 获取家庭信息
    let family = null;
    if (familyId) {
      try {
        const familyRes = await db.collection('families')
          .doc(familyId)
          .get();
        family = familyRes.data;  // doc().get() 返回 { data: <对象> }
      } catch (err) {
        console.error('获取家庭信息失败:', err);
      }
    }

    // 分页获取所有成员
    const MAX_LIMIT = 100;
    let allMembers = [];
    let batch = 0;
    while (true) {
      const res = await db.collection('family_members')
        .where({ familyId })
        .skip(batch * MAX_LIMIT)
        .limit(MAX_LIMIT)
        .get();
      allMembers = allMembers.concat(res.data);
      if (res.data.length < MAX_LIMIT) break;
      batch++;
    }

    // 分页获取所有小孩
    let allChildren = [];
    batch = 0;
    while (true) {
      const res = await db.collection('children')
        .where({ familyId })
        .skip(batch * MAX_LIMIT)
        .limit(MAX_LIMIT)
        .get();
      allChildren = allChildren.concat(res.data);
      if (res.data.length < MAX_LIMIT) break;
      batch++;
    }

    // 如果请求的是小孩列表
    if (event.type === 'children') {
      return {
        code: 0,
        data: allChildren
      };
    }

    // 如果请求的是当前用户
    if (event.type === 'current') {
      const user = allMembers.find(member => member.openId === openId) || null;
      return {
        code: 0,
        data: {
          user,
          family,
          memberCount: allMembers.length
        }
      };
    }

    // 默认返回所有信息
    return {
      code: 0,
      data: {
        family,
        members: allMembers,
        children: allChildren
      }
    };

  } catch (err) {
    console.error('getFamilyMembers error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err.message
    };
  }
};
