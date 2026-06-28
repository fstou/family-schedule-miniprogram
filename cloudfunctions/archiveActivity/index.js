// cloudfunctions/archiveActivity/index.js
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

    // 归档过期活动
    // 云函数运行在 UTC，直接 toISOString() 会让北京时间 0:00~8:00 落到前一天，
    // 这里换算到北京时间(UTC+8)再取日期，保证与前端 dateUtil.getToday() 的“今天”一致。
    const today = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().split('T')[0];

    // 条件1：单次活动，startDate 早于今天（用 startDate 判断，因为 endDate 可能为 null）
    // 条件2：有 endDate 且 endDate 早于今天（包括重复活动的结束日期）
    // 注：repeatType !== 'none' 且 endDate < today 的重复活动也应归档
    // CloudBase 的 where().update() 每次最多更新 100 条，需循环处理
    let totalArchived = 0;
    while (true) {
      const res = await db.collection('activities')
        .where(_.or(
          // 条件1：单次活动已过期
          {
            familyId: familyId,
            status: 'active',
            repeatType: 'none',
            startDate: _.lt(today)
          },
          // 条件2：有结束日期且已过期的重复活动
          {
            familyId: familyId,
            status: 'active',
            repeatType: _.neq('none'),
            endDate: _.lt(today)
          }
        ))
        .limit(100)
        .update({
          data: {
            status: 'archived',
            updatedAt: db.serverDate()
          }
        });
      totalArchived += (res.stats && res.stats.updated) || 0;
      if (!res.stats || res.stats.updated < 100) break;
    }

    return {
      code: 0,
      msg: 'success',
      data: { archivedCount: totalArchived }
    };

  } catch (err) {
    console.error('archiveActivity error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
