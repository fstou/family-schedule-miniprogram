// cloudfunctions/listFamilies/index.js
// 列出当前环境中的家庭 ID，仅用于调试/清理测试数据。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const CONFIRM_TEXT = 'LIST_FAMILIES';
const MAX_LIMIT = 100;

function splitCsv(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function checkAdmin(event) {
  const wxContext = cloud.getWXContext();
  const openId = wxContext.OPENID || '';
  const adminSecret = process.env.CLEANUP_ADMIN_SECRET || '';
  const adminOpenIds = splitCsv(process.env.CLEANUP_ADMIN_OPENIDS);

  if (adminSecret && event.adminSecret === adminSecret) {
    return { ok: true, openId, authType: 'secret' };
  }

  if (openId && adminOpenIds.includes(openId)) {
    return { ok: true, openId, authType: 'openid' };
  }

  return {
    ok: false,
    openId,
    msg: '无权查看 familyId。请配置云函数环境变量 CLEANUP_ADMIN_SECRET，或将当前 OPENID 加入 CLEANUP_ADMIN_OPENIDS。'
  };
}

async function countByFamily(collectionName, familyId) {
  try {
    const res = await db.collection(collectionName).where({ familyId }).count();
    return res.total || 0;
  } catch (err) {
    return 0;
  }
}

async function getFamilies(limit, offset) {
  try {
    return await db.collection('families')
      .orderBy('createdAt', 'desc')
      .skip(offset)
      .limit(limit)
      .get();
  } catch (err) {
    return await db.collection('families')
      .skip(offset)
      .limit(limit)
      .get();
  }
}

exports.main = async (event, context) => {
  try {
    if (event.confirm !== CONFIRM_TEXT) {
      return { code: -1, msg: `请传入 confirm: '${CONFIRM_TEXT}'` };
    }

    const auth = checkAdmin(event);
    if (!auth.ok) {
      return { code: -1, msg: auth.msg, data: { openId: auth.openId } };
    }

    const limit = Math.min(Math.max(Number(event.limit) || MAX_LIMIT, 1), MAX_LIMIT);
    const offset = Math.max(Number(event.offset) || 0, 0);
    const keyword = String(event.keyword || '').trim().toLowerCase();

    const totalRes = await db.collection('families').count();
    const familiesRes = await getFamilies(limit, offset);
    let families = familiesRes.data || [];

    if (keyword) {
      families = families.filter(family => {
        const id = String(family._id || '').toLowerCase();
        const name = String(family.name || '').toLowerCase();
        const inviteCode = String(family.inviteCode || '').toLowerCase();
        return id.includes(keyword) || name.includes(keyword) || inviteCode.includes(keyword);
      });
    }

    const data = [];
    for (const family of families) {
      const familyId = family._id;
      const memberCount = await countByFamily('family_members', familyId);
      const childCount = await countByFamily('children', familyId);
      const activityCount = await countByFamily('activities', familyId);
      const attendanceCount = await countByFamily('activity_attendance', familyId);

      data.push({
        familyId,
        name: family.name || '',
        inviteCode: family.inviteCode || '',
        createdAt: family.createdAt || null,
        updatedAt: family.updatedAt || null,
        memberCount,
        childCount,
        activityCount,
        attendanceCount
      });
    }

    return {
      code: 0,
      msg: 'success',
      data: {
        total: totalRes.total || 0,
        offset,
        limit,
        hasMore: offset + limit < (totalRes.total || 0),
        authType: auth.authType,
        families: data
      }
    };
  } catch (err) {
    console.error('listFamilies error:', err);
    return { code: -1, msg: '服务器错误', error: err.message };
  }
};
