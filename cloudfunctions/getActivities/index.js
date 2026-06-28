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

    // 通过 openId 二次校验调用者确实属于该家庭
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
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

    // 日期范围条件：startDate 不晚于查询结束日期
    if (event.startDate && event.endDate) {
      baseCondition.startDate = _.lte(event.endDate);
    }

    // 按小孩ID过滤 - 使用 or 查询同时匹配 childId 和 childIds
    let whereCondition = { ...baseCondition };
    if (event.childId) {
      whereCondition = {
        ...baseCondition,
        ..._.or(
          { childId: event.childId },
          { childIds: event.childId }
        )
      };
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
    };
  }
};
