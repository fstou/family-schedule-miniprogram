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

    // 重复活动在库中只是"一条带重复规则的记录"（实例由前端展开），
    // 因此无论 mode 是 single 还是 all，都只需按 doc(id) 更新这一条。
    // 旧实现用 title/createdBy/startDate 做 where 批量更新，会误伤同名同开始日的其它活动。

    // ==================== 测试项5：支持单次/后续编辑模式 ====================
    const mode = event.mode || 'all';
    const instanceDate = event.instanceDate || '';

    if (mode === 'single' && instanceDate) {
      // 仅修改当次：在 activity_exceptions 中创建/更新修改记录
      // 先删除已有的同日期例外
      try {
        const existingExc = await db.collection('activity_exceptions')
          .where({ activityId: id, exceptionDate: instanceDate })
          .get();
        for (const exc of existingExc.data) {
          await db.collection('activity_exceptions').doc(exc._id).remove();
        }
      } catch (e) {
        // activity_exceptions 集合可能不存在，忽略
      }

      // 构建覆盖字段
      const overrides = {};
      allowedFields.forEach(field => {
        if (event[field] !== undefined) {
          overrides[field] = event[field];
        }
      });
      if (overrides.childIds && overrides.childIds.length > 0) {
        overrides.childId = overrides.childIds[0];
      }

      try {
        await db.collection('activity_exceptions').add({
          data: {
            familyId,
            activityId: id,
            exceptionDate: instanceDate,
            type: 'modify',
            overrides,
            createdAt: db.serverDate(),
            createdBy: userId
          }
        });
      } catch (e) {
        // 如果集合不存在，回退到直接更新
        console.warn('activity_exceptions 集合可能不存在，回退到直接更新:', e.message);
        await db.collection('activities').doc(id).update({ data: updateObj });
      }

      return { code: 0, msg: '已修改当次活动' };
    }

    if (mode === 'future' && instanceDate) {
      // 修改后续活动：将原活动截止到 instanceDate 前一天，创建新活动
      const prevDay = addDays(instanceDate, -1);
      await db.collection('activities').doc(id).update({
        data: {
          endDate: prevDay,
          updatedAt: db.serverDate()
        }
      });

      // 创建新活动，从 instanceDate 开始
      const newActivity = {
        ...activity,
        startDate: instanceDate,
        ...updateObj,
        createdAt: db.serverDate(),
        updatedAt: db.serverDate()
      };
      delete newActivity._id;
      delete newActivity._openid;
      await db.collection('activities').add({ data: newActivity });

      return { code: 0, msg: '已修改后续活动' };
    }

    // mode === 'all'：直接更新原活动（现有逻辑）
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

// 日期加减辅助函数
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
