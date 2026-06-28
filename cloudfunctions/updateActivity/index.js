// cloudfunctions/updateActivity/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const MANAGER_ROLES = ['parent', 'father', 'mother'];

function canManage(role) {
  return MANAGER_ROLES.includes(role);
}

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
    const userId = callerRes.data[0]._id;
    const userRole = callerRes.data[0].role || '';
    if (userRole === 'child') {
      return { code: -1, msg: '孩子账号暂不支持编辑活动' };
    }

    const { id } = event;

    // 获取原活动
    let activity;
    try {
      const activityRes = await db.collection('activities')
        .doc(id)
        .get();
      activity = activityRes.data;
    } catch (err) {
      return { code: -1, msg: '活动不存在' };
    }

    // 检查权限（只有创建者或家长可以编辑）
    if (activity.createdBy !== userId && !canManage(userRole)) {
      return { code: -1, msg: '无权限' };
    }

    // 显式指定可更新字段，防止客户端注入
    const updateObj = {
      updatedAt: db.serverDate()
    };

    // 允许更新的字段（与 createActivity 写入字段保持一致）
    const allowedFields = [
      'childId', 'childIds', 'title', 'type', 'typeName',
      'institution', 'address', 'locationName', 'latitude', 'longitude',
      'teacherName', 'teacherPhone', 'note',
      'totalSessions',
      'startDate', 'endDate', 'startTime', 'endTime',
      'selectedDates', 'repeatBaseDates', 'repeatType', 'repeatDays',
      'sameDropoffPickup', 'sameEveryTime',
      'dropoffMemberId', 'pickupMemberId', 'unifiedMemberId',
      'assigneeIds', 'assigneeRoles',
      'location', 'notifyMinutes'
    ];

    allowedFields.forEach(field => {
      if (event[field] !== undefined) {
        updateObj[field] = event[field];
      }
    });

    // 兼容旧字段：如果传入了 childIds，也更新 childId
    if (updateObj.childIds && updateObj.childIds.length > 0) {
      updateObj.childId = updateObj.childIds[0];
    }

    // endDate 为空时存 null
    if (updateObj.endDate === '') {
      updateObj.endDate = null;
    }

    // 重复活动在库中只是“一条带重复规则的记录”（实例由前端展开），
    // 因此无论 mode 是 single 还是 all，都只需按 doc(id) 更新这一条。
    // 旧实现用 title/createdBy/startDate 做 where 批量更新，会误伤同名同开始日的其它活动。
    await db.collection('activities')
      .doc(id)
      .update({ data: updateObj });

    return {
      code: 0,
      msg: 'success'
    };

  } catch (err) {
    console.error('updateActivity error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
