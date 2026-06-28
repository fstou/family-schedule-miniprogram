// cloudfunctions/initFamily/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// ==================== 安全随机数工具 ====================

/**
 * 生成32位随机安全令牌（带降级方案）
 * 优先使用 crypto.randomBytes，不可用时降级为 Math.random + Date.now
 */
function generateToken() {
  try {
    const crypto = require('crypto');
    const buf = crypto.randomBytes(32);
    if (buf && buf.length > 0) {
      return buf.toString('hex');
    }
  } catch (e) {
    console.warn('[initFamily] crypto.randomBytes 不可用，使用降级方案:', e.message);
  }
  // 降级方案：使用 Math.random + Date.now 生成伪随机令牌
  let token = '';
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const now = Date.now().toString(36);
  for (let i = 0; i < 32; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return now + token.slice(now.length);
}

/**
 * 生成6位随机邀请码（大写字母+数字，去掉容易混淆的 I/O/0/1）
 */
function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  try {
    const crypto = require('crypto');
    const buf = crypto.randomBytes(6);
    if (buf && buf.length > 0) {
      for (let i = 0; i < 6; i++) {
        code += chars.charAt(buf[i] % chars.length);
      }
      return code;
    }
  } catch (e) {
    console.warn('[initFamily] crypto 邀请码生成失败，使用降级方案:', e.message);
  }
  // 降级方案
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

const ROLE_LABEL_MAP = {
  parent: '家长',
  father: '爸爸',
  mother: '妈妈',
  grandfather_p: '爷爷',
  grandmother_p: '奶奶',
  grandfather_m: '姥爷',
  grandmother_m: '姥姥',
  aunt: '阿姨',
  other: '其他'
};

// ==================== 主函数 ====================

exports.main = async (event, context) => {
  const wxContext = cloud.getWXContext();
  const openId = wxContext.OPENID;

  console.log('[initFamily] 开始执行, action:', event.action, 'openId:', openId ? openId.slice(0, 8) + '...' : 'MISSING');

  if (!openId) {
    console.error('[initFamily] 获取 OPENID 失败');
    return { code: -1, msg: '获取用户信息失败，请检查云开发环境是否已初始化' };
  }

  try {
    // ---- 步骤1: 查找用户是否已在家庭中 ----
    console.log('[initFamily] 步骤1: 查询现有成员');
    let memberRes;
    try {
      memberRes = await db.collection('family_members')
        .where({ openId: openId })
        .get();
    } catch (e) {
      console.error('[initFamily] 步骤1 失败 (family_members 查询):', e.message, e.errCode);
      return {
        code: -1,
        msg: '数据查询失败，请确认"family_members"集合是否已创建。可在云开发控制台运行 initDatabase 云函数初始化',
        step: 'query_member'
      };
    }

    const activeMembers = memberRes.data.filter(member => !member.status || member.status === 'active');
    for (const member of activeMembers) {
      // 只有 active 成员才算真正加入家庭；pending/rejected 不能直接进入日程首页。
      console.log('[initFamily] 用户已有有效家庭记录, familyId:', member.familyId);
      try {
        const familyRes = await db.collection('families').doc(member.familyId).get();
        if (!familyRes.data) {
          console.warn('[initFamily] 成员关联的家庭不存在，忽略该成员记录:', member._id);
          continue;
        }
        let familyToken = (familyRes.data && familyRes.data.familyToken) || '';
        if (!familyToken) {
          familyToken = generateToken();
          await db.collection('families').doc(member.familyId).update({
            data: { familyToken }
          });
        }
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
      } catch (e) {
        console.warn('[initFamily] 获取成员家庭失败，继续检查其他成员记录:', e.message);
      }
    }

    if (memberRes.data.length > 0) {
      console.log('[initFamily] 仅存在待审核/失效成员记录，按未加入家庭处理');
    }

    // ---- 新用户 ----
    if (event.action === 'create') {
      console.log('[initFamily] 新用户创建家庭, familyName:', event.familyName);
      const creatorRole = ROLE_LABEL_MAP[event.creatorRole] ? event.creatorRole : 'parent';
      const creatorName = ROLE_LABEL_MAP[creatorRole];

      // ---- 步骤2: 生成邀请码 ----
      console.log('[initFamily] 步骤2: 生成邀请码');
      let inviteCode = generateInviteCode();
      try {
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
        if (codeExists) {
          return { code: -1, msg: '邀请码生成失败，请重试', step: 'invite_code' };
        }
      } catch (e) {
        console.error('[initFamily] 步骤2 失败 (邀请码唯一性检查):', e.message, e.errCode);
        return {
          code: -1,
          msg: '数据查询失败，请确认"families"集合是否已创建',
          step: 'check_invite_code'
        };
      }

      // ---- 步骤3: 生成令牌 ----
      const familyToken = generateToken();

      // ---- 步骤4: 创建家庭记录 ----
      console.log('[initFamily] 步骤4: 创建 families 记录');
      let familyId;
      try {
        const familyRes = await db.collection('families').add({
          data: {
            name: event.familyName || '我的家庭',
            inviteCode: inviteCode,
            familyToken: familyToken,
            createdBy: openId,
            createdAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        });
        familyId = familyRes._id;
        console.log('[initFamily] 家庭创建成功, familyId:', familyId);
      } catch (e) {
        console.error('[initFamily] 步骤4 失败 (families.add):', e.message, e.errCode);
        return {
          code: -1,
          msg: '创建家庭记录失败，请检查云开发数据库权限设置',
          step: 'create_family',
          detail: e.message
        };
      }

      // ---- 步骤5: 创建家庭成员记录 ----
      console.log('[initFamily] 步骤5: 创建 family_members 记录');
      try {
        await db.collection('family_members').add({
          data: {
            familyId: familyId,
            openId: openId,
            name: creatorName,
            role: creatorRole,
            isAdmin: true,
            avatar: '',
            phone: '',
            status: 'active',
            notifyEnabled: true,
            createdAt: db.serverDate(),
            updatedAt: db.serverDate()
          }
        });
        console.log('[initFamily] 成员记录创建成功');
      } catch (e) {
        console.error('[initFamily] 步骤5 失败 (family_members.add):', e.message, e.errCode);
        // 回滚：删除已创建的家庭记录
        try {
          await db.collection('families').doc(familyId).remove();
          console.log('[initFamily] 已回滚 families 记录');
        } catch (rollbackErr) {
          console.error('[initFamily] 回滚失败:', rollbackErr.message);
        }
        return {
          code: -1,
          msg: '创建家庭成员记录失败',
          step: 'create_member',
          detail: e.message
        };
      }

      // ---- 步骤6: 查询刚创建的成员 ----
      console.log('[initFamily] 步骤6: 查询新建成员');
      let newMember;
      try {
        const newMemberRes = await db.collection('family_members')
          .where({ openId, familyId })
          .get();
        newMember = newMemberRes.data[0];
      } catch (e) {
        console.error('[initFamily] 步骤6 失败 (成员查询):', e.message);
      }

      if (!newMember) {
        // 兜底：构造一个基本的成员对象
        newMember = {
          _id: '',
          familyId: familyId,
          openId: openId,
          name: creatorName,
          role: creatorRole,
          isAdmin: true
        };
      }

      console.log('[initFamily] 创建家庭流程完成, familyId:', familyId);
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
    console.log('[initFamily] 新用户, 未指定 action=create, 返回 isNewUser');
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
    console.error('[initFamily] 未捕获的异常:', err.message, err.stack);
    return {
      code: -1,
      msg: '服务器内部错误: ' + (err.message || '未知错误'),
      step: 'unknown',
      detail: err.message
    };
  }
};
