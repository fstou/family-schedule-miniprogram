// cloudfunctions/getArchivedActivities/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  try {
    // 安全校验
    const { familyId, familyToken } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 通过 openId 二次校验调用者确实属于该家庭
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 构建基础查询条件
    const baseCondition = {
      familyId,
      status: 'archived'
    };

    // 按小孩ID过滤 - 兼容 childId 和 childIds 两种字段
    let whereCondition = { ...baseCondition };
    if (event.childId) {
      whereCondition.childId = event.childId;
    }

    // 分页获取所有数据
    const MAX_LIMIT = 100;
    let allActivities = [];
    let batch = 0;

    while (true) {
      const res = await db.collection('activities')
        .where(whereCondition)
        .orderBy('startDate', 'desc')
        .skip(batch * MAX_LIMIT)
        .limit(MAX_LIMIT)
        .get();

      allActivities = allActivities.concat(res.data);

      if (res.data.length < MAX_LIMIT) {
        break;
      }
      batch++;
    }

    // 如果指定了小孩ID，还需额外匹配 childIds 数组中包含该ID的记录
    if (event.childId) {
      const childIdsCondition = {
        ...baseCondition,
        childIds: event.childId
      };
      // 移除 childId 条件（已经通过上面的查询获取了）
      delete childIdsCondition.childId;

      let extraActivities = [];
      batch = 0;
      while (true) {
        const res = await db.collection('activities')
          .where(childIdsCondition)
          .orderBy('startDate', 'desc')
          .skip(batch * MAX_LIMIT)
          .limit(MAX_LIMIT)
          .get();

        extraActivities = extraActivities.concat(res.data);
        if (res.data.length < MAX_LIMIT) break;
        batch++;
      }

      // 合并去重
      const existingIds = new Set(allActivities.map(a => a._id));
      extraActivities.forEach(a => {
        if (!existingIds.has(a._id)) {
          allActivities.push(a);
        }
      });
    }

    return {
      code: 0,
      msg: 'success',
      data: allActivities
    };

  } catch (err) {
    console.error('getArchivedActivities error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
