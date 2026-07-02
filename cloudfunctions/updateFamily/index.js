// cloudfunctions/updateFamily/index.js
// 测试项9：管理员修改家庭名称
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const MANAGER_ROLES = ['father', 'mother'];

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const { familyId, familyToken, name } = event;

    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }

    // 校验家庭
    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 校验调用者是管理员
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '成员不存在或无权操作' };
    }
    const caller = callerRes.data[0];
    const callerIsAdmin = MANAGER_ROLES.includes(caller.role) || caller.isAdmin === true;
    if (!callerIsAdmin) {
      return { code: -1, msg: '只有管理员可以修改家庭信息' };
    }

    // 校验新名称
    const newName = (name || '').trim();
    if (!newName) {
      return { code: -1, msg: '家庭名称不能为空' };
    }
    if (newName.length > 20) {
      return { code: -1, msg: '家庭名称不能超过20个字符' };
    }

    // 更新
    await db.collection('families').doc(familyId).update({
      data: {
        name: newName,
        updatedAt: db.serverDate()
      }
    });

    return {
      code: 0,
      msg: 'success',
      data: { name: newName }
    };
  } catch (err) {
    console.error('updateFamily error:', err);
    return { code: -1, msg: '修改家庭信息失败' };
  }
};
