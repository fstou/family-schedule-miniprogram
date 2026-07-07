// cloudfunctions/updateActivityStatus/index.js
// 活动状态确认功能 - v1.4.0
// 支持操作：complete（完成）、cancel（取消-3选1）、reschedule（改期）

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const MANAGER_ROLES = ['parent', 'father', 'mother'];

function canManage(role) {
  return MANAGER_ROLES.includes(role) || role === 'other';
}

exports.main = async (event, context) => {
  try {
    // ===== 1. 安全校验 =====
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

    // 获取调用者身份
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '成员不存在或无权操作' };
    }
    const userId = callerRes.data[0]._id;
    const userRole = callerRes.data[0].role || '';
    if (userRole === 'child') {
      return { code: -1, msg: '孩子账号暂不支持修改活动状态' };
    }

    // 获取目标活动
    const { activityId, action } = event;
    if (!activityId || !action) {
      return { code: -1, msg: '缺少必要参数：activityId 和 action' };
    }
    if (!['complete', 'cancel', 'reschedule'].includes(action)) {
      return { code: -1, msg: `不支持的操作类型: ${action}` };
    }

    let activity;
    try {
      const actRes = await db.collection('activities').doc(activityId).get();
      activity = actRes.data;
    } catch (err) {
      return { code: -1, msg: '活动不存在' };
    }

    // 权限检查（创建者或管理员）
    if (activity.createdBy !== userId && !canManage(userRole)) {
      return { code: -1, msg: '无权限修改此活动状态' };
    }

    // ===== 2. 根据操作类型处理 =====

    switch (action) {
      case 'complete':
        return await handleComplete(activity, activityId, userId);
      case 'cancel':
        return await handleCancel(activity, activityId, event, userId);
      case 'reschedule':
        return await handleReschedule(activity, activityId, event, userId);
      default:
        return { code: -1, msg: `未知操作: ${action}` };
    }

  } catch (err) {
    console.error('updateActivityStatus 错误:', err);
    return { code: -500, msg: `服务器内部错误: ${err.message}` };
  }
};

/**
 * 处理"完成"操作
 * 直接标记当前实例为已完成（通过 completedAt 字段）
 */
async function handleComplete(activity, activityId, userId) {
  const now = new Date();

  // 如果是一次性活动或非重复活动，直接更新 status
  const isSingleActivity =
    !activity.repeatType || activity.repeatType === 'none';

  if (isSingleActivity) {
    // 一次性活动：直接标记为 completed
    await db.collection('activities').doc(activityId).update({
      data: {
        status: 'completed',
        completedAt: db.serverDate(),
        updatedAt: db.serverDate()
      }
    });
    return {
      code: 0,
      data: { updated: true, message: '已标记为完成' }
    };
  }

  // 重复活动：需要知道是哪一次的完成（通过 date 参数）
  const date = event.date; // 从外部传入，需要调用者提供
  if (!date) {
    return { code: -1, msg: '重复活动需要指定日期参数 date (YYYY-MM-DD)' };
  }

  // 在 activity_exceptions 中记录本次完成
  await db.collection('activity_exceptions').add({
    data: {
      activityId,
      date,
      action: 'complete',
      createdBy: userId,
      createdAt: db.serverDate(),
      status: 'applied'
    }
  });

  return {
    code: 0,
    data: {
      updated: true,
      exceptionsCreated: 1,
      message: `${date} 的活动已标记为完成`
    }
  };
}

/**
 * 处理"取消"操作
 * 支持三种选项（3选1）：
 *   - single: 仅取消本次
 *   - reschedule: 本次改期（实际走 reschedule 分支，这里不处理）
 *   - add: 增加补课
 */
async function handleCancel(activity, activityId, event, userId) {
  const { scope, date, reason } = event;
  const isRepeatActivity =
    activity.repeatType && activity.repeatType !== 'none';

  if (!scope) {
    return { code: -1, msg: '缺少参数 scope（single / add）' };
  }

  // ===== 选项A：仅取消本次 =====
  if (scope === 'single') {
    if (!date) {
      return { code: -1, msg: '取消单次活动需要指定日期参数 date' };
    }

    // 在 activity_exceptions 中创建 cancel 记录
    await db.collection('activity_exceptions').add({
      data: {
        activityId,
        date,
        action: 'cancel',
        reason: reason || null,
        createdBy: userId,
        createdAt: db.serverDate(),
        status: 'applied'
      }
    });

    return {
      code: 0,
      data: {
        updated: true,
        exceptionsCreated: 1,
        message: `${date} 的活动已取消`
      }
    };
  }

  // ===== 选项C：增加补课 =====
  if (scope === 'add') {
    if (!isRepeatActivity) {
      return { code: -1, msg: '仅支持对重复活动进行"增加补课"操作' };
    }

    // 计算新的结束日期（在原 endDate 之后追加一次）
    const originalEndDate = new Date(activity.endDate);
    // 默认在原结束后追加一周（如果是每周重复）
    let newEndDate;
    switch (activity.repeatType) {
      case 'daily':
        newEndDate = new Date(originalEndDate.getTime() + 86400000); // +1天
        break;
      case 'weekly':
        newEndDate = new Date(originalEndDate.getTime() + 7 * 86400000); // +1周
        break;
      case 'monthly':
        newEndDate = new Date(originalEndDate);
        newEndDate.setMonth(newEndDate.getMonth() + 1);
        break;
      default:
        newEndDate = new Date(originalEndDate.getTime() + 7 * 86400000);
    }

    // 在 activity_exceptions 中记录 add 操作
    await db.collection('activity_exceptions').add({
      data: {
        activityId,
        date: '',  // 不影响特定日期
        action: 'add',
        baseRepeatEnd: activity.endDate, // 原来的结束时间
        newRepeatEnd: newEndDate.toISOString().split('T')[0],
        reason: reason || '用户手动增加补课',
        createdBy: userId,
        createdAt: db.serverDate(),
        status: 'pending'
      }
    });

    // 更新活动的 endDate
    await db.collection('activities').doc(activityId).update({
      data: {
        endDate: newEndDate.toISOString().split('T')[0],
        updatedAt: db.serverDate()
      }
    });

    return {
      code: 0,
      data: {
        updated: true,
        exceptionsCreated: 1,
        message: `已在 ${newEndDate.toISOString().split('T')[0]} 增加一次补课`
      }
    };
  }

  // 不支持的 scope 值（如 future - 已去除）
  return { code: -1, msg: `不支持的取消范围: ${scope}（仅支持 single / add）` };
}

/**
 * 处理"改期"操作
 * 将本次活动改到新的日期
 */
async function handleReschedule(activity, activityId, event, userId) {
  const { date, newDate } = event;

  if (!date || !newDate) {
    return { code: -1, msg: '改期需要指定 date（原日期）和 newDate（新日期）' };
  }

  const isRepeatActivity =
    activity.repeatType && activity.repeatType !== 'none';

  // 在 activity_exceptions 中创建 reschedule 记录
  await db.collection('activity_exceptions').add({
    data: {
      activityId,
      date,          // 原日期（被改期的那次）
      action: 'reschedule',
      newDate,       // 新的目标日期
      reason: event.reason || null,
      createdBy: userId,
      createdAt: db.serverDate(),
      status: 'applied'
    }
  });

  return {
    code: 0,
    data: {
      updated: true,
      exceptionsCreated: 1,
      message: `${date} 的活动已改期至 ${newDate}`
    }
  };
}
