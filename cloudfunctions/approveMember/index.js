// cloudfunctions/approveMember/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const { memberId, action, familyId, familyToken } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }
    if (!memberId || !['approve', 'reject'].includes(action)) {
      return { code: -1, msg: '参数错误' };
    }

    // 安全校验：必须是管理员
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 检查调用者是否为管理员
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '你不是该家庭成员' };
    }
    const caller = callerRes.data[0];
    const MANAGER_ROLES = ['parent', 'father', 'mother'];
    if (!MANAGER_ROLES.includes(caller.role) && !caller.isAdmin) {
      return { code: -1, msg: '只有管理员可以审核成员加入' };
    }

    // 查询待审核成员
    const memberRes = await db.collection('family_members').doc(memberId).get();
    const member = memberRes.data;
    if (!member || member.familyId !== familyId) {
      return { code: -1, msg: '成员不存在' };
    }
    if (member.status !== 'pending') {
      return { code: -1, msg: '该申请已处理' };
    }

    if (action === 'approve') {
      await db.collection('family_members').doc(memberId).update({
        data: {
          status: 'active',
          approvedAt: db.serverDate(),
          approvedBy: caller._id
        }
      });
      return { code: 0, msg: '已通过', data: { memberId } };
    } else {
      // 拒绝：删除申请记录
      await db.collection('family_members').doc(memberId).remove();
      return { code: 0, msg: '已拒绝', data: { memberId } };
    }
  } catch (err) {
    console.error('approveMember error:', err);
    return { code: -1, msg: '服务器错误' };
  }
};
