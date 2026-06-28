// cloudfunctions/joinFamily/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const { inviteCode } = event;

    if (!inviteCode || inviteCode.length !== 6) {
      return { code: -1, msg: '邀请码格式错误' };
    }

    // 查找家庭
    const familyRes = await db.collection('families')
      .where({ inviteCode: inviteCode.toUpperCase() })
      .get();

    if (familyRes.data.length === 0) {
      return { code: -1, msg: '邀请码无效' };
    }

    const family = familyRes.data[0];

    // 检查用户是否已在家庭中
    const existingRes = await db.collection('family_members')
      .where({ openId })
      .get();

    if (existingRes.data.length > 0) {
      const sameFamilyMember = existingRes.data.find(member => member.familyId === family._id);
      if (sameFamilyMember) {
        const status = sameFamilyMember.status || 'active';
        if (status === 'active') {
          return {
            code: 0,
            msg: '您已加入该家庭',
            data: {
              familyId: family._id,
              familyToken: family.familyToken || '',
              status: 'active'
            }
          };
        }
        if (status === 'pending') {
          return {
            code: 0,
            msg: '申请已提交，等待管理员审核',
            data: {
              familyId: family._id,
              status: 'pending'
            }
          };
        }
      }

      const activeMember = existingRes.data.find(member => !member.status || member.status === 'active');
      if (activeMember) {
        return { code: -1, msg: '您已加入家庭，请先退出' };
      }
      const pendingMember = existingRes.data.find(member => member.status === 'pending');
      if (pendingMember) {
        return { code: -1, msg: '您已有待审核的加入申请，请等待管理员审核' };
      }
      return { code: -1, msg: '您已加入家庭，请先退出' };
    }

    // 添加家庭成员记录（status: pending 需管理员审核通过后才能操作）
    await db.collection('family_members').add({
      data: {
        familyId: family._id,
        openId: openId,
        name: event.name || '新成员',
        role: event.role || 'parent',
        isAdmin: false,
        avatar: '',
        phone: '',
        status: 'pending',
        message: event.message || '',
        notifyEnabled: true,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    });

    return {
      code: 0,
      msg: '申请已提交，等待管理员审核',
      data: {
        familyId: family._id,
        status: 'pending'
      }
    };

  } catch (err) {
    console.error('joinFamily error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
