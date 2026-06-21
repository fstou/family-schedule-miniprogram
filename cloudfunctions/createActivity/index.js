// cloudfunctions/createActivity/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    // 安全校验
    const { familyId, familyToken, memberId } = event;
    if (!familyId || !familyToken || !memberId) {
      return { code: -1, msg: '缺少授权信息' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 校验 memberId 归属此家庭
    let createdBy = memberId;
    try {
      const memberRes = await db.collection('family_members').doc(memberId).get();
      if (memberRes.data.familyId !== familyId) {
        return { code: -1, msg: '成员身份异常' };
      }
    } catch (e) {
      return { code: -1, msg: '成员不存在' };
    }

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
    if (!event.startDate) {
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
      location: event.location || '',
      address: event.address || '',
      startDate: event.startDate,
      endDate: event.endDate || null,
      startTime: event.startTime,
      endTime: event.endTime,
      repeatType: event.repeatType || 'none',
      repeatDays: event.repeatDays || [],
      assigneeIds: event.assigneeIds || [],       // 兼容旧字段
      assigneeRoles: event.assigneeRoles || [],    // 新字段：角色列表
      notes: event.notes || '',
      notifyMinutes: event.notifyMinutes || 0,
      status: 'active',
      createdBy: createdBy || '',
      createdAt: db.serverDate(),
      updatedAt: db.serverDate()
    };

    const res = await db.collection('activities').add(activity);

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
      error: err.message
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
