// cloudfunctions/deleteChild/index.js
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

    // 检查权限（家长角色可以删除）
    if (!canManage(userRole)) {
      return { code: -1, msg: '无权限' };
    }

    // 校验小孩归属当前用户的家庭
    let child;
    try {
      const childRes = await db.collection('children').doc(id).get();
      child = childRes.data;
    } catch (err) {
      return { code: -1, msg: '小孩不存在' };
    }

    if (child.familyId !== familyId) {
      return { code: -1, msg: '无权限，该小孩不属于您的家庭' };
    }

    // 删除小孩
    await db.collection('children')
      .doc(id)
      .remove();

    // 清理关联活动中的 childId 和 childIds 引用
    // 查出所有 childIds 数组中包含该ID的活动，逐一清理
    const MAX_LIMIT = 100;
    let batch = 0;
    while (true) {
      const activitiesRes = await db.collection('activities')
        .where({
          familyId: familyId,
          childIds: id
        })
        .skip(batch * MAX_LIMIT)
        .limit(MAX_LIMIT)
        .get();

      const matchedActivities = activitiesRes.data;
      if (matchedActivities.length === 0) break;

      // 逐一更新：移除 childIds 中的该ID，并修正 childId
      for (const activity of matchedActivities) {
        const remainingChildIds = (activity.childIds || []).filter(cid => cid !== id);
        // 如果 childId 指向被删除的小孩，则更新为剩余第一个小孩ID（或空）
        const newChildId = (activity.childId === id)
          ? (remainingChildIds.length > 0 ? remainingChildIds[0] : '')
          : activity.childId;

        await db.collection('activities')
          .doc(activity._id)
          .update({
            data: {
              childId: newChildId,
              childIds: remainingChildIds,
              updatedAt: db.serverDate()
            }
          });
      }

      if (matchedActivities.length < MAX_LIMIT) break;
      batch++;
    }

    // 清理只有 childId 字段等于该ID的记录（兼容从未使用过 childIds 的旧数据）
    await db.collection('activities')
      .where({
        familyId: familyId,
        childId: id
      })
      .update({
        data: {
          childId: '',
          updatedAt: db.serverDate()
        }
      });

    return {
      code: 0,
      msg: 'success'
    };

  } catch (err) {
    console.error('deleteChild error:', err);
    return {
      code: -1,
      msg: '服务器错误',
      error: err.message
    };
  }
};
