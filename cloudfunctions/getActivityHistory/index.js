// cloudfunctions/getActivityHistory/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    const { familyId, familyToken, mode = 'overview', activityId } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 通过 openId 二次校验调用者确实属于该家庭，防止 familyToken 泄露后被滥用
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 模式1：获取某活动的上课实例列表
    if (mode === 'instances' && activityId) {
      return await getActivityInstances(activityId, familyId);
    }

    // 模式2：获取活动历史总览
    return await getOverview(familyId);
  } catch (err) {
    console.error('getActivityHistory error:', err);
    return { code: -1, msg: '服务器错误' };
  }
};

// 获取某活动的上课实例列表
async function getActivityInstances(activityId, familyId) {
  // 先取活动本身
  const actRes = await db.collection('activities').doc(activityId).get();
  const activity = actRes.data;
  if (!activity || activity.familyId !== familyId) {
    return { code: -1, msg: '活动不存在' };
  }

  // 取该活动的所有上课记录（从 activity_attendance 集合）
  const attendanceRes = await db.collection('activity_attendance')
    .where({ activityId })
    .orderBy('date', 'desc')
    .limit(50)
    .get();

  // 如果没有记录，根据活动规则生成预期实例列表
  let instances = attendanceRes.data;
  if (instances.length === 0) {
    instances = generateExpectedInstances(activity);
  }

  return { code: 0, data: instances };
}

// 生成预期上课实例（基于活动重复规则）
function generateExpectedInstances(activity) {
  const today = new Date();
  const instances = [];
  const total = activity.totalSessions || 0;
  const completed = activity.completedSessions || 0;

  // 简化：基于 startDate 向前回溯，生成最近 10 节
  if (!activity.startDate) return instances;

  const start = new Date(activity.startDate);
  const sessionNo = completed + 1;

  // 单次活动
  if (activity.repeatType === 'none' || !activity.repeatType) {
    instances.push({
      activityId: activity._id,
      date: activity.startDate,
      startTime: activity.startTime,
      endTime: activity.endTime,
      status: activity.startDate >= today.toISOString().slice(0, 10) ? 'pending' : 'done',
      sessionNo: 1
    });
    return instances;
  }

  // 重复活动：生成最近 10 个日期
  const dates = [];
  if (activity.repeatType === 'weekly' && activity.repeatDays) {
    const dayMap = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 0: 0 };
    const targetDays = activity.repeatDays.map(d => dayMap[d]);

    let cur = new Date(start);
    let count = 0;
    while (count < 10 && cur <= today) {
      if (targetDays.includes(cur.getDay())) {
        dates.push(new Date(cur));
        count++;
      }
      cur.setDate(cur.getDate() + 1);
    }
  } else if (activity.repeatType === 'custom' && activity.selectedDates) {
    activity.selectedDates.forEach(d => {
      if (new Date(d) <= today) dates.push(new Date(d));
    });
  }

  // 转为实例
  let no = completed;
  dates.reverse().forEach(d => {
    no++;
    instances.push({
      activityId: activity._id,
      date: d.toISOString().slice(0, 10),
      startTime: activity.startTime,
      endTime: activity.endTime,
      status: no <= completed ? 'done' : 'pending',
      sessionNo: no
    });
  });

  return instances;
}

// 获取总览统计
async function getOverview(familyId) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const monthStartStr = monthStart.toISOString().slice(0, 10);
  const monthEndStr = monthEnd.toISOString().slice(0, 10);

  // 查询家庭所有活动
  const activitiesRes = await db.collection('activities')
    .where({ familyId, status: _.neq('archived') })
    .get();
  const activities = activitiesRes.data;

  // 查询本月上课记录
  const attendanceRes = await db.collection('activity_attendance')
    .where({
      familyId,
      date: _.gte(monthStartStr).and(_.lte(monthEndStr))
    })
    .get();
  const attendances = attendanceRes.data;

  const overview = {
    total: activities.length,
    done: attendances.filter(a => a.status === 'done').length,
    leave: attendances.filter(a => a.status === 'leave').length,
    pending: attendances.filter(a => a.status === 'pending').length
  };

  // 分进行中和已完成
  const inProgress = activities.filter(a =>
    a.totalSessions && (a.completedSessions || 0) < a.totalSessions
  ).map(decorateActivity);

  const completed = activities.filter(a =>
    a.totalSessions && (a.completedSessions || 0) >= a.totalSessions
  ).map(decorateActivity);

  return {
    code: 0,
    data: {
      overview,
      inProgress,
      completed
    }
  };
}

function decorateActivity(a) {
  const ROLE_LABEL_MAP = {
    'parent': '家长',
    'father': '爸爸', 'mother': '妈妈',
    'grandfather_p': '爷爷', 'grandmother_p': '奶奶',
    'grandfather_m': '姥爷', 'grandmother_m': '姥姥',
    'aunt': '阿姨', 'other': '其他'
  };
  return {
    _id: a._id,
    title: a.title,
    type: a.type,
    totalSessions: a.totalSessions || 0,
    completedSessions: a.completedSessions || 0,
    leaveSessions: a.leaveSessions || 0,
    childName: a.childName || '',
    repeatText: a.repeatType === 'weekly' ? '每周' :
                a.repeatType === 'daily' ? '每天' :
                a.repeatType === 'monthly' ? '每月' :
                a.repeatType === 'custom' ? '按所选日期' : '单次'
  };
}
