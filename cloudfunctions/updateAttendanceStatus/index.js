// cloudfunctions/updateAttendanceStatus/index.js
// 通过事务保证「读 oldStatus → 写 attendance → 更新 activity 计数器」原子性，
// 彻底消除第二轮审查 R3 标记的并发竞态条件。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event, context) => {
  try {
    const { instanceId, activityId, status, familyId, familyToken } = event;
    if (!familyId || !familyToken) {
      return { code: -1, msg: '缺少授权信息' };
    }
    if (!['pending', 'done', 'leave', 'makeup'].includes(status)) {
      return { code: -1, msg: '状态值错误' };
    }

    const familyRes = await db.collection('families')
      .where({ _id: familyId, familyToken })
      .get();
    if (familyRes.data.length === 0) {
      return { code: -1, msg: '无权访问该家庭数据' };
    }

    // 通过 openId 确定调用者身份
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
      return { code: -1, msg: '孩子账号暂不支持修改状态' };
    }
    const memberId = caller._id;

    // 检查活动归属
    const actRes = await db.collection('activities').doc(activityId).get();
    const activity = actRes.data;
    if (!activity || activity.familyId !== familyId) {
      return { code: -1, msg: '活动不存在' };
    }

    // 云函数运行在 UTC，换算到北京时间(UTC+8)再取日期，
    // 保证与前端 dateUtil.getToday() 的"今天"一致，避免 0:00~8:00 off-by-one。
    const now = new Date();
    const todayStr = new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // 在事务内完成：查找/创建 attendance 记录 + 原子更新 activity 计数器
    const transaction = await db.runTransaction(async transactionDb => {
      // Step 1: 在事务内查找当天 attendance 记录
      let attendance = null;
      if (instanceId && instanceId !== 'new') {
        try {
          const attRes = await transactionDb.collection('activity_attendance').doc(instanceId).get();
          if (attRes.data) attendance = attRes.data;
        } catch (e) {
          // 不存在，走新建流程
        }
      }
      if (!attendance) {
        // 按 activityId + date 查找当天记录
        const existing = await transactionDb.collection('activity_attendance')
          .where({ activityId, date: todayStr })
          .get();
        if (existing.data && existing.data.length > 0) {
          attendance = existing.data[0];
        }
      }

      const oldStatus = attendance ? (attendance.status || 'pending') : 'pending';
      const isNewRecord = !attendance;
      const attendanceId = attendance ? attendance._id : '';

      // Step 2: 写入/更新 attendance 记录
      if (isNewRecord) {
        const addRes = await transactionDb.collection('activity_attendance').add({
          data: {
            activityId,
            familyId,
            date: todayStr,
            startTime: activity.startTime,
            endTime: activity.endTime,
            status,
            createdAt: db.serverDate(),
            createdBy: memberId
          }
        });
        // add 返回 _id，事务内不能再次读取，但后续无需再用
      } else {
        await transactionDb.collection('activity_attendance').doc(attendanceId).update({
          data: {
            status,
            updatedAt: db.serverDate(),
            updatedBy: memberId
          }
        });
      }

      // Step 3: 事务内更新 activity 计数器（基于已读取的 oldStatus 做差值，原子 inc 应用）
      if (activity.totalSessions) {
        const incData = {};
        // 撤销旧状态计数
        if (oldStatus === 'done') incData.completedSessions = -1;
        if (oldStatus === 'leave') incData.leaveSessions = -1;
        // 应用新状态计数
        if (status === 'done') incData.completedSessions = (incData.completedSessions || 0) + 1;
        if (status === 'leave') incData.leaveSessions = (incData.leaveSessions || 0) + 1;

        if (Object.keys(incData).length > 0) {
          const atomicUpdates = {
            updatedAt: db.serverDate()
          };
          if (incData.completedSessions) atomicUpdates.completedSessions = _.inc(incData.completedSessions);
          if (incData.leaveSessions) atomicUpdates.leaveSessions = _.inc(incData.leaveSessions);
          await transactionDb.collection('activities').doc(activityId).update({ data: atomicUpdates });
        }
      }

      return { status, oldStatus, isNewRecord };
    });

    return { code: 0, msg: '更新成功', data: { status: transaction.status } };
  } catch (err) {
    console.error('updateAttendanceStatus error:', err);
    return { code: -1, msg: '服务器错误' };
  }
};
