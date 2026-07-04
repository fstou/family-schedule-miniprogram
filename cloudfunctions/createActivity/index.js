// cloudfunctions/createActivity/index.js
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

    // 通过 openId 确定调用者身份，而非信任客户端传入的 memberId
    const wxContext = cloud.getWXContext();
    const openId = wxContext.OPENID;
    const callerRes = await db.collection('family_members')
      .where({ familyId, openId })
      .get();
    if (callerRes.data.length === 0) {
      return { code: -1, msg: '成员不存在或无权操作' };
    }
    const caller = callerRes.data[0];
    if (caller.role === 'child') {
      return { code: -1, msg: '孩子账号暂不支持新建活动' };
    }
    const createdBy = caller._id;

    // 兼容旧字段 childId → childIds
    let childIds = event.childIds || [];
    if (childIds.length === 0 && event.childId) {
      childIds = [event.childId];
    }

    // ==================== 参数校验 ====================
    if (childIds.length === 0) {
      return { code: -1, msg: '请至少选择一个关联的小孩' };
    }
    if (!event.title || !event.title.trim()) {
      return { code: -1, msg: '请输入活动名称' };
    }
    const startDate = event.startDate || (event.selectedDates && event.selectedDates[0]) || '';
    if (!startDate) {
      return { code: -1, msg: '请选择开始日期' };
    }
    if (!event.startTime || !event.endTime) {
      return { code: -1, msg: '请选择开始时间和结束时间' };
    }
    // 如果设置了结束日期，校验结束日期不早于开始日期
    if (event.endDate && event.endDate < event.startDate) {
      return { code: -1, msg: '结束日期不能早于开始日期' };
    }
    // 时间顺序校验（与前端 utils/activityValidator.js 规则保持一致）：
    // 仅“单次的多日活动”（不重复且结束日期晚于开始日期）允许结束时间不晚于开始时间，
    // 其余情况（同一天、或重复活动——单次时段都在一天内）都要求结束时间晚于开始时间。
    const isMultiDaySingle = (!event.repeatType || event.repeatType === 'none')
      && !!event.endDate && event.endDate > event.startDate;
    if (!isMultiDaySingle && event.startTime >= event.endTime) {
      return { code: -1, msg: '结束时间必须晚于开始时间' };
    }
    // 校验重复规则：每周重复时必须选择至少一天
    if (event.repeatType === 'weekly' && (!event.repeatDays || event.repeatDays.length === 0)) {
      return { code: -1, msg: '每周重复请至少选择一天' };
    }
    // ==================================================

    // 构建活动数据
    const activity = {
      familyId: familyId,
      childId: childIds[0] || '',           // 兼容旧字段
      childIds: childIds,                    // 新字段：支持多小孩
      title: event.title,
      type: event.type || 'class',
      typeName: event.typeName || '',
      // v2 新增：机构与老师信息
      institution: event.institution || '',
      address: event.address || '',
      locationName: event.locationName || event.institution || '',
      latitude: event.latitude || null,
      longitude: event.longitude || null,
      teacherName: event.teacherName || '',
      teacherPhone: event.teacherPhone || '',
      note: event.note || event.notes || '',     // 兼容旧字段
      // v2 新增：活动总次数（用于进度统计）
      totalSessions: event.totalSessions || null,
      completedSessions: 0,
      leaveSessions: 0,
      // 日期与时间
      startDate,
      endDate: event.endDate || null,
      startTime: event.startTime,
      endTime: event.endTime,
      // v2 新增：多日期选择
      selectedDates: event.selectedDates || [],
      repeatBaseDates: event.repeatBaseDates || [],
      repeatType: event.repeatType || 'none',
      repeatDays: event.repeatDays || [],
      // v2 新增：分开接送
      sameDropoffPickup: event.sameDropoffPickup !== false,
      sameEveryTime: event.sameEveryTime !== false,
      dropoffMemberId: event.dropoffMemberId || event.unifiedMemberId || '',
      pickupMemberId: event.pickupMemberId || event.unifiedMemberId || '',
      unifiedMemberId: event.unifiedMemberId || '',
      // 兼容旧字段
      assigneeIds: event.assigneeIds || [],
      assigneeRoles: event.assigneeRoles || [],
      // 其他
      location: event.location || '',
      notifyMinutes: event.notifyMinutes || 0,
      status: 'active',
      createdBy: createdBy || '',
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    };

    // ==================== 测试项1：冲突检测 ====================
    const conflicts = await detectConflicts(activity);
    if (conflicts.length > 0 && !event.forceOverride) {
      return {
        code: 1,
        msg: '检测到时间冲突',
        conflicts: conflicts.map(c => ({
          _id: c._id,
          title: c.title,
          startDate: c.startDate,
          startTime: c.startTime,
          endTime: c.endTime
        }))
      };
    }
    // 用户确认覆盖后，软删除冲突活动
    if (conflicts.length > 0 && event.forceOverride) {
      for (const conflict of conflicts) {
        await db.collection('activities').doc(conflict._id).update({
          data: {
            status: 'cancelled',
            cancelledReason: 'conflict_override',
            cancelledAt: db.serverDate(),
            cancelledBy: createdBy
          }
        });
      }
    }
    // =========================================================

    const res = await db.collection('activities').add({
      data: activity
    });

    // 发送通知给接送人
    if (activity.assigneeRoles && activity.assigneeRoles.length > 0) {
      await sendNotificationToAssignees(activity, familyId);
    }

    return {
      code: 0,
      msg: 'success',
      data: { _id: res._id }
    };

  } catch (err) {
    console.error('createActivity error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};

// 发送通知给接送人
async function sendNotificationToAssignees(activity, familyId) {
  try {
    console.log('需要通知的接送角色:', activity.assigneeRoles.map(ar => ar.role));
    // TODO: 如果需要立即发送订阅消息，在这里调用微信API
  } catch (err) {
    console.error('发送通知失败:', err);
  }
}

// ==================== 测试项1：冲突检测 ====================
async function detectConflicts(newActivity) {
  const { familyId, childIds, startTime, endTime, selectedDates, startDate, endDate, repeatType } = newActivity;

  // 查询同一家庭、涉及相同孩子、状态为 active 的活动
  const query = {
    familyId,
    childIds: _.in(childIds),
    status: 'active'
  };
  const res = await db.collection('activities').where(query).get();

  const conflicts = [];
  // 新活动的所有日期集合
  const newDates = new Set(selectedDates && selectedDates.length > 0 ? selectedDates : [startDate]);

  for (const existing of res.data) {
    // 已有活动的所有日期集合
    const existingDates = new Set(
      (existing.selectedDates && existing.selectedDates.length > 0)
        ? existing.selectedDates
        : [existing.startDate]
    );

    // 检查日期交集
    let hasDateOverlap = false;
    for (const d of newDates) {
      if (existingDates.has(d)) {
        hasDateOverlap = true;
        break;
      }
    }
    if (!hasDateOverlap) continue;

    // 多天单次活动不检测时间冲突
    const isMultiDaySingle = (!existing.repeatType || existing.repeatType === 'none')
      && !!existing.endDate && existing.endDate > existing.startDate;
    if (isMultiDaySingle) continue;
    const isNewMultiDaySingle = (!repeatType || repeatType === 'none')
      && !!endDate && endDate > startDate;
    if (isNewMultiDaySingle) continue;

    // 时间重叠检测
    if (startTime < existing.endTime && endTime > existing.startTime) {
      conflicts.push(existing);
    }
  }
  return conflicts;
}
