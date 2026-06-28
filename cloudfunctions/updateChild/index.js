// cloudfunctions/updateChild/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const MANAGER_ROLES = ['parent', 'father', 'mother'];

function canManage(role) {
  return MANAGER_ROLES.includes(role);
}

exports.main = async (event, context) => {
  try {
    // 安全校验：通过 openId 确定调用者，而非信任客户端传入的 memberId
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

    // 通过 openId 确定调用者身份
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '成员不存在或无权操作' };
    }
    const userRole = callerRes.data[0].role || '';

    // 检查权限（家长角色可以编辑）
    if (!canManage(userRole)) {
      return { code: -1, msg: '无权限' };
    }

    const { id } = event;

    // 校验小孩归属当前用户的家庭
    let child;
    try {
      const childRes = await db.collection('children').doc(id).get();
      child = childRes.data;
    } catch (err) {
      return { code: -1, msg: '小孩不存在' };
    }

    if (child.familyId !== familyId) {
      return { code: -1, msg: '无权限，该小孩不属于您的家庭' };
    }

    // 显式指定可更新字段（白名单），防止客户端注入
    const updateObj = {
      updatedAt: db.serverDate()
    };

    const allowedFields = ['name', 'school', 'grade', 'color', 'notes', 'avatar'];
    allowedFields.forEach(field => {
      if (event[field] !== undefined) {
        updateObj[field] = event[field];
      }
    });

    await db.collection('children')
      .doc(id)
      .update({ data: updateObj });

    if (child.wechatMemberId) {
      const memberUpdate = { updatedAt: db.serverDate() };
      ['name', 'color', 'avatar'].forEach(field => {
        if (updateObj[field] !== undefined) {
          memberUpdate[field] = updateObj[field];
        }
      });
      await db.collection('family_members')
        .doc(child.wechatMemberId)
        .update({ data: memberUpdate });
    }

    return {
      code: 0,
      msg: 'success'
    };

  } catch (err) {
    console.error('updateChild error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
