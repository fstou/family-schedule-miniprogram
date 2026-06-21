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
    // 安全校验
    const { familyId, familyToken, memberId } = event;
    if (!familyId || !familyToken || !memberId) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 校验 memberId 归属此家庭，获取角色
    let userRole = '';
    try {
      const memberRes = await db.collection('family_members').doc(memberId).get();
      if (memberRes.data.familyId !== familyId) {
        return { code: -1, msg: '成员身份异常' };
      }
      userRole = memberRes.data.role || '';
    } catch (e) {
      return { code: -1, msg: '成员不存在' };
    }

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

    return {
      code: 0,
      msg: 'success'
    };

  } catch (err) {
    console.error('updateChild error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err.message
    };
  }
};
