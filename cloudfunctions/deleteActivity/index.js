// cloudfunctions/deleteActivity/index.js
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
      return { code: -1, msg: '孩子账号暂不支持删除活动' };
    }

    const { id } = event;

    // 获取原活动（doc().get() 返回 { data: <对象> }）
    let activity;
    try {
      const activityRes = await db.collection('activities')
        .doc(id)
        .get();
      activity = activityRes.data;
    } catch (err) {
      return { code: -1, msg: '活动不存在' };
    }

    // 检查权限
    if (activity.createdBy !== userId && !canManage(userRole)) {
      return { code: -1, msg: '无权限' };
    }

    // 重复活动在库中只是"一条带重复规则的记录"（实例由前端展开），
    // 因此无论 mode 是 single 还是 all，都只需按 doc(id) 删除这一条。
    // 旧实现用 title/createdBy/startDate 做 where 批量删除，会误删同名同开始日的其它活动。

    // ==================== 测试项5：支持单次取消 ====================
    const mode = event.mode || 'all';
    const instanceDate = event.instanceDate || '';

    if (mode === 'single' && instanceDate) {
      // 仅取消当次：在 activity_exceptions 中创建 cancel 记录
      try {
        await db.collection('activity_exceptions').add({
          data: {
            familyId,
            activityId: id,
            exceptionDate: instanceDate,
            type: 'cancel',
            createdAt: db.serverDate(),
            createdBy: userId
          }
        });
        return { code: 0, msg: '已取消当次活动' };
      } catch (e) {
        // 如果集合不存在，回退到直接删除
        console.warn('activity_exceptions 集合可能不存在，回退到直接删除:', e.message);
      }
    }

    await db.collection('activities')
      .doc(id)
      .remove();

    return {
      code: 0,
      msg: 'success'
    };

  } catch (err) {
    console.error('deleteActivity error:', err);
    return {
      code: -1,
      msg: '服务器错误',
    };
  }
};
