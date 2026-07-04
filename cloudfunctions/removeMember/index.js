// cloudfunctions/removeMember/index.js
// 测试项8：管理员移除家庭成员
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const MANAGER_ROLES = ['father', 'mother'];

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const { familyId, familyToken, memberId } = event;

    if (!familyId || !familyToken || !memberId) {
      return { code: -1, msg: '缺少必要参数' };
    }

    // 校验家庭
    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 获取调用者身份
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '成员不存在或无权操作' };
    }
    const caller = callerRes.data[0];
    const callerIsAdmin = MANAGER_ROLES.includes(caller.role) || caller.isAdmin === true;
    if (!callerIsAdmin) {
      return { code: -1, msg: '只有管理员可以移除成员' };
    }

    // 获取目标成员
    let target;
    try {
      const targetRes = await db.collection('family_members').doc(memberId).get();
      target = targetRes.data;
    } catch (err) {
      return { code: -1, msg: '目标成员不存在' };
    }

    if (!target || target.familyId !== familyId) {
      return { code: -1, msg: '目标成员不属于该家庭' };
    }

    // 不能移除孩子账号
    if (target.role === 'child') {
      return { code: -1, msg: '孩子账号请通过解绑微信流程操作' };
    }

    // 不能移除自己
    if (target.openId === openId) {
      return { code: -1, msg: '不能移除自己，请使用退出家庭功能' };
    }

    // 检查是否是最后一个管理员
    const targetIsAdmin = MANAGER_ROLES.includes(target.role) || target.isAdmin === true;
    if (targetIsAdmin) {
      const adminCountRes = await db.collection('family_members')
        .where({ familyId, status: 'active' })
        .where(_.or([
          { isAdmin: true },
          { role: _.in(MANAGER_ROLES) }
        ]))
        .count();

      if (adminCountRes.total <= 1) {
        return { code: -1, msg: '不能移除最后一个管理员' };
      }
    }

    // 删除成员记录
    await db.collection('family_members').doc(memberId).remove();

    return { code: 0, msg: '成员已移除' };
  } catch (err) {
    console.error('removeMember error:', err);
    return { code: -1, msg: '移除成员失败' };
  }
};
