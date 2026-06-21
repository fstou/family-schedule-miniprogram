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

    // 校验 memberId 归属此家庭，获取角色
    let userId = memberId;
    let userRole = '';
    try {
      const memberRes = await db.collection('family_members').doc(memberId).get();
      if (memberRes.data.familyId !== familyId) {
        return { code: -1, msg: '成员身份异常' };
      }
      userRole = memberRes.data.role || '';
    } catch (e) {
      return { code: -1, msg: '成员不存在' };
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

    // 允许更新的字段（包含新增的 childIds 和 assigneeRoles）
    const allowedFields = ['childId', 'childIds', 'title', 'type', 'typeName', 'location', 'address',
      'startDate', 'endDate', 'startTime', 'endTime', 'repeatType', 'repeatDays',
      'assigneeIds', 'assigneeRoles', 'notes', 'notifyMinutes'];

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
      error: err.message
    };
  }
};
