// cloudfunctions/cleanupTestData/index.js
// 按 familyId 级联清理测试数据。默认 dry-run，不会删除。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const CONFIRM_TEXT = 'DELETE_TEST_DATA';
const MAX_LIMIT = 100;
const IN_CHUNK_SIZE = 10;
const TEST_NAME_PATTERN = /(测试|test|demo|debug|调测|临时|tmp)/i;

const DELETE_ORDER = [
  'activity_attendance',
  'activity_types',
  'activities',
  'child_bind_tokens',
  'children',
  'family_members',
  'families'
];

function splitCsv(value) {
  if (Array.isArray(value)) {
    return value.map(item => String(item).trim()).filter(Boolean);
  }
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function sameSet(a, b) {
  const left = unique(a).sort();
  const right = unique(b).sort();
  return left.length === right.length && left.every((item, index) => item === right[index]);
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
    msg: '无权清理测试数据。请配置云函数环境变量 CLEANUP_ADMIN_SECRET，或将当前 OPENID 加入 CLEANUP_ADMIN_OPENIDS。'
  };
}

function chunk(values, size) {
  const chunks = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
}

async function collectIdsByQuery(collectionName, query) {
  const ids = [];
  let offset = 0;

  while (true) {
    let res;
    try {
      res = await db.collection(collectionName)
        .where(query)
        .skip(offset)
        .limit(MAX_LIMIT)
        .get();
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('not exist') || msg.includes('collection not exists')) {
        return ids;
      }
      throw err;
    }
    const data = res.data || [];
    ids.push(...data.map(item => item._id).filter(Boolean));
    if (data.length < MAX_LIMIT) break;
    offset += MAX_LIMIT;
  }

  return ids;
}

async function collectIdsByFamilyId(collectionName, familyIds) {
  const idSet = new Set();

  for (const ids of chunk(familyIds, IN_CHUNK_SIZE)) {
    const idsInChunk = await collectIdsByQuery(collectionName, {
      familyId: _.in(ids)
    });
    idsInChunk.forEach(id => idSet.add(id));
  }

  return Array.from(idSet);
}

async function collectIdsByFieldIn(collectionName, field, values) {
  const idSet = new Set();
  const safeValues = unique(values);
  if (safeValues.length === 0) return [];

  for (const valuesInChunk of chunk(safeValues, IN_CHUNK_SIZE)) {
    const query = {};
    query[field] = _.in(valuesInChunk);
    const idsInChunk = await collectIdsByQuery(collectionName, query);
    idsInChunk.forEach(id => idSet.add(id));
  }

  return Array.from(idSet);
}

async function getFamilies(familyIds) {
  const families = [];
  const missingFamilyIds = [];

  for (const familyId of familyIds) {
    try {
      const res = await db.collection('families').doc(familyId).get();
      if (res.data && res.data._id) {
        families.push(res.data);
      } else {
        missingFamilyIds.push(familyId);
      }
    } catch (err) {
      missingFamilyIds.push(familyId);
    }
  }

  return { families, missingFamilyIds };
}

async function buildDeletePlan(familyIds) {
  const activities = await collectIdsByFamilyId('activities', familyIds);
  const attendanceByFamily = await collectIdsByFamilyId('activity_attendance', familyIds);
  const attendanceByActivity = await collectIdsByFieldIn('activity_attendance', 'activityId', activities);
  const attendance = unique([...attendanceByFamily, ...attendanceByActivity]);

  return {
    activity_attendance: attendance,
    activity_types: await collectIdsByFamilyId('activity_types', familyIds),
    activities,
    child_bind_tokens: await collectIdsByFamilyId('child_bind_tokens', familyIds),
    children: await collectIdsByFamilyId('children', familyIds),
    family_members: await collectIdsByFamilyId('family_members', familyIds),
    families: familyIds
  };
}

function summarizePlan(plan) {
  const summary = {};
  DELETE_ORDER.forEach(collectionName => {
    summary[collectionName] = {
      count: (plan[collectionName] || []).length,
      sampleIds: (plan[collectionName] || []).slice(0, 5)
    };
  });
  return summary;
}

function assertFamilyNameGuard(families, missingFamilyIds, event, familyIds) {
  const unsafeFamilies = families.filter(family => !TEST_NAME_PATTERN.test(family.name || ''));
  const requiresForce = unsafeFamilies.length > 0 || missingFamilyIds.length > 0;

  if (!requiresForce) {
    return { ok: true };
  }

  if (event.force !== true) {
    return {
      ok: false,
      msg: '目标家庭名称不像测试数据。若确认删除，请传 force: true，并传 confirmFamilyIds 为完全相同的 familyId 列表。',
      data: {
        unsafeFamilies: unsafeFamilies.map(family => ({
          familyId: family._id,
          name: family.name || ''
        })),
        missingFamilyIds
      }
    };
  }

  const confirmFamilyIds = splitCsv(event.confirmFamilyIds);
  if (!sameSet(confirmFamilyIds, familyIds)) {
    return {
      ok: false,
      msg: 'force 模式下 confirmFamilyIds 必须与 familyIds 完全一致。',
      data: { familyIds, confirmFamilyIds }
    };
  }

  return { ok: true };
}

async function removeDocs(collectionName, ids) {
  let removed = 0;
  const errors = [];

  for (const id of ids) {
    try {
      await db.collection(collectionName).doc(id).remove();
      removed++;
    } catch (err) {
      errors.push({ id, msg: err.message || String(err) });
    }
  }

  return { removed, errors };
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

    const familyIds = unique(splitCsv(event.familyIds || event.familyId));
    if (familyIds.length === 0) {
      return { code: -1, msg: '请传入 familyId 或 familyIds' };
    }

    const dryRun = event.dryRun !== false;
    const familyResult = await getFamilies(familyIds);
    const guard = assertFamilyNameGuard(
      familyResult.families,
      familyResult.missingFamilyIds,
      event,
      familyIds
    );
    if (!guard.ok) {
      return { code: -1, msg: guard.msg, data: guard.data };
    }

    const plan = await buildDeletePlan(familyIds);
    const summary = summarizePlan(plan);

    if (dryRun) {
      return {
        code: 0,
        msg: 'dry-run 完成，未删除任何数据',
        data: {
          dryRun: true,
          authType: auth.authType,
          familyIds,
          families: familyResult.families.map(family => ({
            familyId: family._id,
            name: family.name || '',
            inviteCode: family.inviteCode || ''
          })),
          missingFamilyIds: familyResult.missingFamilyIds,
          summary
        }
      };
    }

    const deleteResults = {};
    for (const collectionName of DELETE_ORDER) {
      deleteResults[collectionName] = await removeDocs(collectionName, plan[collectionName] || []);
    }

    return {
      code: 0,
      msg: '测试数据清理完成',
      data: {
        dryRun: false,
        authType: auth.authType,
        familyIds,
        summary,
        deleteResults
      }
    };
  } catch (err) {
    console.error('cleanupTestData error:', err);
    return { code: -1, msg: '服务器错误', error: err.message };
  }
};
