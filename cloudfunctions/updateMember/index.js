// cloudfunctions/updateMember/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const ALLOWED_FIELDS = ['name', 'role', 'phone', 'isAdmin', 'responsibleChildIds', 'avatar', 'color'];

exports.main = async (event, context) => {
  try {
    const { memberId, familyId, familyToken, ...updates } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }
    if (!memberId) {
      return { code: -1, msg: '缺少成员ID' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 检查目标成员归属
    const memberRes = await db.collection('family_members').doc(memberId).get();
    const member = memberRes.data;
    if (!member || member.familyId !== familyId) {
      return { code: -1, msg: '成员不存在' };
    }

    // 检查调用者权限（管理员可改任何人，普通成员只能改自己）
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '无权操作' };
    }
    const caller = callerRes.data[0];
    const callerIsAdmin = caller.role === 'father' || caller.role === 'mother' || caller.isAdmin === true;

    if (caller._id !== memberId && !callerIsAdmin) {
      return { code: -1, msg: '只有管理员可以修改其他成员信息' };
    }

    // 非管理员不能把自己提升为管理员
    if (!callerIsAdmin && updates.isAdmin === true) {
      return { code: -1, msg: '只有管理员可以授权管理员' };
    }

    // 过滤允许更新的字段
    const safeUpdates = {};
    ALLOWED_FIELDS.forEach(field => {
      if (updates[field] !== undefined) {
        safeUpdates[field] = updates[field];
      }
    });

    // 普通成员只能编辑自己的基础资料，不能调整角色/权限/负责孩子。
    if (!callerIsAdmin) {
      delete safeUpdates.role;
      delete safeUpdates.isAdmin;
      delete safeUpdates.responsibleChildIds;
    }

    // 孩子账号由孩子档案绑定产生，角色和权限固定，避免误改成家长。
    if (member.role === 'child') {
      delete safeUpdates.role;
      delete safeUpdates.isAdmin;
      delete safeUpdates.responsibleChildIds;
      safeUpdates.childId = member.childId || '';
    }

    safeUpdates.updatedAt = db.serverDate();
    safeUpdates.updatedBy = caller._id;

    await db.collection('family_members').doc(memberId).update({
      data: safeUpdates
    });

    return { code: 0, msg: '更新成功' };
  } catch (err) {
    console.error('updateMember error:', err);
    return { code: -1, msg: '服务器错误' };
  }
};
