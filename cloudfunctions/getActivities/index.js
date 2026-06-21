// cloudfunctions/getActivities/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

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

    // 按活动ID查询（详情页用）
    if (event.activityId) {
      try {
        const docRes = await db.collection('activities').doc(event.activityId).get();
        if (!docRes.data || docRes.data.familyId !== familyId) {
          return { code: -1, msg: '活动不存在' };
        }
        return {
          code: 0,
          msg: 'success',
          data: [docRes.data]
        };
      } catch (err) {
        return { code: -1, msg: '活动不存在' };
      }
    }

    // 构建查询条件
    const baseCondition = {
      familyId,
      status: 'active'
    };

    // 日期范围条件
    if (event.startDate && event.endDate) {
      baseCondition.startDate = _.lte(event.endDate);
    }

    // 按小孩ID过滤 - 兼容 childId 和 childIds 两种字段
    // 使用内存过滤代替复杂的 or 查询，更稳定
    let whereCondition = baseCondition;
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
        .orderBy('startDate', 'asc')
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
      // 获取未通过 childId 匹配但 childIds 包含该ID的记录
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

    // 日期范围过滤（内存中完成，处理重复活动和结束日期）
    if (event.startDate && event.endDate) {
      allActivities = allActivities.filter(a => {
        if (a.repeatType === 'none') {
          return a.startDate >= event.startDate && a.startDate <= event.endDate;
        } else {
          return a.startDate <= event.endDate &&
                 (!a.endDate || a.endDate >= event.startDate);
        }
      });
    }

    return {
      code: 0,
      msg: 'success',
      data: allActivities
    };

  } catch (err) {
    console.error('getActivities error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err.message
    };
  }
};
