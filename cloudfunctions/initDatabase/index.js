// cloudfunctions/initDatabase/index.js
// 数据库初始化云函数 - 创建 / 重置所有集合
// 用法：
//   初始化（仅创建）：wx.cloud.callFunction({ name: 'initDatabase' })
//   重置（清空数据）：wx.cloud.callFunction({ name: 'initDatabase', data: { reset: true } })
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event, context) => {
  const results = [];

  const collections = [
    'families',
    'family_members',
    'children',
    'child_bind_tokens',
    'activities',
    'activity_types',
    'activity_exceptions',
    'activity_attendance'
  ];

  // ==================== 重置模式 ====================
  if (event.reset) {
    const MAX_LIMIT = 100;

    for (const collectionName of collections) {
      try {
        // 检查集合是否存在
        let hasCollection = true;
        try {
          await db.collection(collectionName).limit(1).get();
        } catch (e) {
          if (e.message.includes('not exist')) {
            hasCollection = false;
          } else { throw e; }
        }

        if (!hasCollection) {
          results.push({
            collection: collectionName,
            status: 'not_exists',
            msg: '集合不存在'
          });
          continue;
        }

        // 分批获取所有记录 ID 并删除
        let totalRemoved = 0;
        let batch = 0;
        while (true) {
          const res = await db.collection(collectionName)
            .skip(batch * MAX_LIMIT)
            .limit(MAX_LIMIT)
            .get();

          if (res.data.length === 0) break;

          for (const doc of res.data) {
            await db.collection(collectionName).doc(doc._id).remove();
            totalRemoved++;
          }

          if (res.data.length < MAX_LIMIT) break;
          batch++;
        }

        results.push({
          collection: collectionName,
          status: 'cleared',
          msg: `已清空，删除 ${totalRemoved} 条记录`
        });
      } catch (err) {
        results.push({
          collection: collectionName,
          status: 'error',
          msg: err.message
        });
      }
    }

    return {
      code: 0,
      msg: '数据库重置完成',
      data: results
    };
  }

  // ==================== 初始化模式 ====================
  const createList = [
    'families',
    'family_members',
    'children',
    'child_bind_tokens',
    'activities'
  ];

  for (const collectionName of createList) {
    try {
      await db.createCollection(collectionName);
      results.push({
        collection: collectionName,
        status: 'created',
        msg: '集合创建成功'
      });
    } catch (err) {
      // 集合已存在的各种情况：errcode -1 / -501001，含 "exist" / "Exist" / "already"
      const msg = err.message || '';
      if (err.errCode === -1 ||
          err.errCode === -501001 ||
          msg.includes('exist') ||
          msg.includes('Exist') ||
          msg.includes('already')) {
        results.push({
          collection: collectionName,
          status: 'exists',
          msg: '集合已存在，跳过'
        });
      } else {
        results.push({
          collection: collectionName,
          status: 'error',
          msg: err.message,
          errCode: err.errCode
        });
      }
    }
  }

  return {
    code: 0,
    msg: '数据库初始化完成',
    data: results
  };
};
