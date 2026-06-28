// cloudfunctions/bindChildWechat/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const TOKEN_COLLECTION = 'child_bind_tokens';
const MANAGER_ROLES = ['parent', 'father', 'mother'];
const TOKEN_TTL = 7 * 24 * 60 * 60 * 1000;

function canManage(member) {
  return !!member && (member.isAdmin === true || MANAGER_ROLES.includes(member.role));
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  try {
    const crypto = require('crypto');
    const bytes = crypto.randomBytes(8);
    for (let i = 0; i < 8; i++) {
      code += chars[bytes[i] % chars.length];
    }
    return code;
  } catch (err) {
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }
}

async function ensureTokenCollection() {
  try {
    await db.collection(TOKEN_COLLECTION).limit(1).get();
  } catch (err) {
    const msg = err.message || '';
    if (msg.includes('not exist') || msg.includes('collection not exists')) {
      try {
        await db.createCollection(TOKEN_COLLECTION);
      } catch (createErr) {
        const createMsg = createErr.message || '';
        if (!createMsg.includes('exist') && !createMsg.includes('already')) {
          throw createErr;
        }
      }
      return;
    }
    throw err;
  }
}

async function getFamilyByToken(familyId, familyToken) {
  if (!familyId || !familyToken) {
    return null;
  }
  const familyRes = await db.collection('families')
    .where({ _id: familyId, familyToken })
    .get();
  return familyRes.data[0] || null;
}

async function getCallerMember(familyId, openId) {
  const res = await db.collection('family_members')
    .where({ familyId, openId })
    .get();
  return res.data.find(member => !member.status || member.status === 'active') || null;
}

async function getChild(childId, familyId) {
  try {
    const res = await db.collection('children').doc(childId).get();
    const child = res.data;
    if (!child || child.familyId !== familyId) {
      return null;
    }
    return child;
  } catch (err) {
    return null;
  }
}

async function getTokenByCode(code) {
  if (!code) return null;
  try {
    const res = await db.collection(TOKEN_COLLECTION)
      .where({ code: code.toUpperCase() })
      .limit(1)
      .get();
    return res.data[0] || null;
  } catch (err) {
    return null;
  }
}

function isTokenUsable(token) {
  return !!token && token.status === 'active' && (!token.expiresAt || token.expiresAt > Date.now());
}

async function createInvite(event, openId) {
  const { familyId, familyToken, childId } = event;
  const family = await getFamilyByToken(familyId, familyToken);
  if (!family) {
    return { code: -1, msg: '无权访问该家庭数据' };
  }

  const caller = await getCallerMember(familyId, openId);
  if (!canManage(caller)) {
    return { code: -1, msg: '只有管理员可以邀请孩子绑定微信' };
  }

  const child = await getChild(childId, familyId);
  if (!child) {
    return { code: -1, msg: '孩子不存在' };
  }

  await ensureTokenCollection();

  try {
    await db.collection(TOKEN_COLLECTION)
      .where({ familyId, childId, status: 'active' })
      .update({
        data: {
          status: 'replaced',
          updatedAt: db.serverDate()
        }
      });
  } catch (err) {
    // 没有旧邀请时可能返回无匹配，忽略即可。
  }

  let bindCode = generateCode();
  for (let i = 0; i < 8; i++) {
    const exists = await getTokenByCode(bindCode);
    if (!exists) break;
    bindCode = generateCode();
  }

  const expiresAt = Date.now() + TOKEN_TTL;
  await db.collection(TOKEN_COLLECTION).add({
    data: {
      code: bindCode,
      familyId,
      childId,
      status: 'active',
      createdBy: caller._id,
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
      expiresAt
    }
  });

  return {
    code: 0,
    msg: 'success',
    data: {
      code: bindCode,
      expiresAt,
      familyName: family.name || '日程帮家庭',
      childName: child.name || '孩子',
      childColor: child.color || '#FF7A5C',
      isBound: child.wechatBindStatus === 'bound' && !!child.wechatOpenId
    }
  };
}

async function previewInvite(event) {
  await ensureTokenCollection();
  const token = await getTokenByCode(event.code);
  if (!isTokenUsable(token)) {
    return { code: -1, msg: '绑定邀请无效或已过期' };
  }

  const familyRes = await db.collection('families').doc(token.familyId).get();
  const child = await getChild(token.childId, token.familyId);
  if (!familyRes.data || !child) {
    return { code: -1, msg: '绑定邀请对应的家庭或孩子不存在' };
  }

  return {
    code: 0,
    msg: 'success',
    data: {
      code: token.code,
      familyName: familyRes.data.name || '日程帮家庭',
      childName: child.name || '孩子',
      childColor: child.color || '#FF7A5C',
      childAvatar: child.avatar || '',
      school: child.school || '',
      grade: child.grade || '',
      expiresAt: token.expiresAt,
      isBound: child.wechatBindStatus === 'bound' && !!child.wechatOpenId
    }
  };
}

async function bindChild(event, openId) {
  await ensureTokenCollection();
  const token = await getTokenByCode(event.code);
  if (!isTokenUsable(token)) {
    return { code: -1, msg: '绑定邀请无效或已过期' };
  }

  const familyRes = await db.collection('families').doc(token.familyId).get();
  const family = familyRes.data;
  const child = await getChild(token.childId, token.familyId);
  if (!family || !child) {
    return { code: -1, msg: '绑定邀请对应的家庭或孩子不存在' };
  }

  const existingMemberRes = await db.collection('family_members')
    .where({ openId })
    .get();
  const activeMember = existingMemberRes.data.find(member => !member.status || member.status === 'active');
  if (activeMember && !(activeMember.familyId === token.familyId && activeMember.childId === token.childId && activeMember.role === 'child')) {
    return { code: -1, msg: '当前微信已绑定家庭成员，不能再绑定孩子' };
  }

  if (child.wechatOpenId && child.wechatOpenId !== openId) {
    return { code: -1, msg: '该孩子已绑定其他微信，请先由家长解绑' };
  }

  const childMemberRes = await db.collection('family_members')
    .where({
      familyId: token.familyId,
      childId: token.childId,
      role: 'child'
    })
    .get();

  let memberId = activeMember && activeMember._id;
  const memberData = {
    familyId: token.familyId,
    openId,
    name: child.name || '孩子',
    role: 'child',
    isAdmin: false,
    childId: token.childId,
    avatar: child.avatar || '',
    color: child.color || '#FF7A5C',
    phone: '',
    status: 'active',
    notifyEnabled: true,
    updatedAt: db.serverDate()
  };

  if (!memberId && childMemberRes.data.length > 0) {
    memberId = childMemberRes.data[0]._id;
  }

  if (memberId) {
    await db.collection('family_members').doc(memberId).update({
      data: memberData
    });
  } else {
    const addRes = await db.collection('family_members').add({
      data: {
        ...memberData,
        createdAt: db.serverDate()
      }
    });
    memberId = addRes._id;
  }

  await db.collection('children').doc(token.childId).update({
    data: {
      wechatOpenId: openId,
      wechatMemberId: memberId,
      wechatBindStatus: 'bound',
      wechatBoundAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  });

  await db.collection(TOKEN_COLLECTION).doc(token._id).update({
    data: {
      status: 'used',
      usedBy: openId,
      usedAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  });

  return {
    code: 0,
    msg: '绑定成功',
    data: {
      familyId: token.familyId,
      familyToken: family.familyToken || '',
      childId: token.childId,
      memberId
    }
  };
}

async function unbindChild(event, openId) {
  const { familyId, familyToken, childId } = event;
  const family = await getFamilyByToken(familyId, familyToken);
  if (!family) {
    return { code: -1, msg: '无权访问该家庭数据' };
  }

  const caller = await getCallerMember(familyId, openId);
  if (!canManage(caller)) {
    return { code: -1, msg: '只有管理员可以解绑孩子微信' };
  }

  const child = await getChild(childId, familyId);
  if (!child) {
    return { code: -1, msg: '孩子不存在' };
  }

  const memberIds = [];
  if (child.wechatMemberId) {
    memberIds.push(child.wechatMemberId);
  }
  const linkedMembers = await db.collection('family_members')
    .where({ familyId, childId, role: 'child' })
    .get();
  linkedMembers.data.forEach(member => {
    if (!memberIds.includes(member._id)) {
      memberIds.push(member._id);
    }
  });

  for (const memberId of memberIds) {
    try {
      await db.collection('family_members').doc(memberId).remove();
    } catch (err) {
      console.warn('[bindChildWechat] 删除孩子成员失败:', memberId, err.message);
    }
  }

  await db.collection('children').doc(childId).update({
    data: {
      wechatOpenId: _.remove(),
      wechatMemberId: _.remove(),
      wechatBindStatus: 'unbound',
      wechatUnboundAt: db.serverDate(),
      updatedAt: db.serverDate()
    }
  });

  try {
    await db.collection(TOKEN_COLLECTION)
      .where({ familyId, childId, status: 'active' })
      .update({
        data: {
          status: 'revoked',
          updatedAt: db.serverDate()
        }
      });
  } catch (err) {
    // 没有待使用邀请时忽略。
  }

  return { code: 0, msg: '已解绑' };
}

exports.main = async (event, context) => {
  try {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const action = event.action || 'preview';

    if (!openId) {
      return { code: -1, msg: '获取用户信息失败' };
    }

    if (action === 'createInvite') {
      return await createInvite(event, openId);
    }
    if (action === 'preview') {
      return await previewInvite(event);
    }
    if (action === 'bind') {
      return await bindChild(event, openId);
    }
    if (action === 'unbind') {
      return await unbindChild(event, openId);
    }

    return { code: -1, msg: '未知操作' };
  } catch (err) {
    console.error('bindChildWechat error:', err);
    return { code: -1, msg: '服务器错误' };
  }
};
