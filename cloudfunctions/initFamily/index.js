// cloudfunctions/initFamily/index.js
const cloud = require('wx-server-sdk');
const crypto = require('crypto');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 生成32位随机安全令牌
function generateToken() {
  return crypto.randomBytes(16).toString('hex');
}

// 生成6位随机邀请码（大写字母+数字）
function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 去掉容易混淆的 I/O/0/1
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;

    if (!openId) {
      return { code: -1, msg: '获取用户信息失败' };
    }

    // 查找用户是否已在家庭中
    const memberRes = await db.collection('family_members')
      .where({ openId: openId })
      .get();

    if (memberRes.data.length > 0) {
      // 用户已存在，获取家庭令牌
      const member = memberRes.data[0];
      let familyToken = '';
      try {
        const familyRes = await db.collection('families').doc(member.familyId).get();
        familyToken = (familyRes.data && familyRes.data.familyToken) || '';
        // 旧数据迁移：如果家庭没有 token，自动生成并补充
        if (!familyToken) {
          familyToken = generateToken();
          await db.collection('families').doc(member.familyId).update({
            data: { familyToken }
          });
        }
      } catch (e) { /* ignore */ }
      return {
        code: 0,
        msg: 'success',
        data: {
          user: member,
          familyId: member.familyId,
          familyToken: familyToken,
          isNewUser: false
        }
      };
    }

    // 新用户
    if (event.action === 'create') {
      // 创建新家庭
      let inviteCode = generateInviteCode();
      // 确保邀请码唯一
      let codeExists = true;
      let attempts = 0;
      while (codeExists && attempts < 10) {
        const existRes = await db.collection('families')
          .where({ inviteCode })
          .get();
        if (existRes.data.length === 0) {
          codeExists = false;
        } else {
          inviteCode = generateInviteCode();
          attempts++;
        }
      }

      // 生成家庭安全令牌
      const familyToken = generateToken();

      // 创建家庭记录
      const familyRes = await db.collection('families').add({
        name: event.familyName || '我的家庭',
        inviteCode: inviteCode,
        familyToken: familyToken,
        createdBy: openId,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      });

      const familyId = familyRes._id;

      // 创建家庭成员记录
      await db.collection('family_members').add({
        familyId: familyId,
        openId: openId,
        name: '创建者',
        role: 'parent',
        avatar: '',
        phone: '',
        notifyEnabled: true,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      });

      // 查询刚创建的成员记录返回
      const newMemberRes = await db.collection('family_members')
        .where({ openId })
        .get();

      const newMember = newMemberRes.data[0];

      return {
        code: 0,
        msg: 'success',
        data: {
          user: newMember,
          familyId: familyId,
          familyToken: familyToken,
          inviteCode: inviteCode,
          isNewUser: false
        }
      };
    }

    // 新用户但未请求创建家庭，返回需要初始化
    return {
      code: 0,
      msg: 'new_user',
      data: {
        user: null,
        familyId: null,
        isNewUser: true,
        openId: openId
      }
    };

  } catch (err) {
    console.error('initFamily error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err
    };
  }
};
