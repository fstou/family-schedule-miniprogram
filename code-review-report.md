# 家庭日程小程序 — 代码审核报告

> 审核范围：全部云函数、前端页面 JS、工具模块、数据库 Schema  
> 审核日期：2026-06-25

---

## 综述

| 维度 | 评价 |
|------|------|
| 安全性 | ⚠️ 多处授权校验不完整，存在越权风险 |
| 逻辑正确性 | ⚠️ 字段名拼写错误、原子性缺失、权限判断不一致 |
| 可维护性 | ⚠️ 校验逻辑重复、allowedFields 不完整、常量不同步 |
| 性能 | 💭 全量内存过滤、N+1 查询 |
| 代码质量 | ✅ 整体结构清晰，注释较完善 |

---

## 🔴 阻断级问题（必须修复）

---

### 问题 1：`createActivity/index.js` 字段名拼写错误 `totalSessions`

**文件**：`cloudfunctions/createActivity/index.js` 第 85 行  
**严重程度**：🔴 阻断级 — 进度统计功能完全失效

**问题描述**：

```js
// createActivity/index.js:85 — 写入数据库时的字段名
totalSessions: event.totalSessions || null,
//                          ^^^^^ 拼写错误（少一个 s）
```

正确拼写应为 `totalSessions`（双 s）。但前端读取时使用正确拼写：

```js
// detail.js:156
const total = activity.totalSessions;  // 永远 undefined

// edit.js:111
totalSessions: a.totalSessions ? String(a.totalSessions) : '',
```

**影响**：`activity.totalSessions` 始终为 `undefined`，进度统计卡永远显示 0/0，进度功能完全不可用。

**整改建议**：

将 `createActivity/index.js` 第 85 行改为：

```js
totalSessions: event.totalSessions ? parseInt(event.totalSessions, 10) : null,
```

同时全局搜索 `totalSessions`（错误拼写），确保没有遗漏。

---

### 问题 2：`updateAttendanceStatus/index.js` 并发竞态条件

**文件**：`cloudfunctions/updateAttendanceStatus/index.js` 第 86–101 行  
**严重程度**：🔴 阻断级 — 并发更新会导致数据不准确

**问题描述**：

代码先读取 `activity.completedSessions` 和 `activity.leaveSessions`，在内存中计算新值后再写回。如果两个请求并发执行，后一个写操作会覆盖前一个：

```js
// 读取（可能已被另一个并发请求修改）
const oldDone = activity.completedSessions || 0;
const oldLeave = activity.leaveSessions || 0;

let newDone = oldDone;
let newLeave = oldLeave;

if (oldStatus === 'done') newDone = Math.max(0, newDone - 1);
if (status === 'done') newDone += 1;
// ...
updates.completedSessions = newDone;  // 可能覆盖并发更新
```

**影响**：多人同时标记出勤状态时，`completedSessions` 和 `leaveSessions` 计数不准确。

**整改建议**：

使用 CloudBase 的原子操作（`db.command.inc()` / `db.command.dec()`）替代先读后写：

```js
const updates = {};
if (activity.totalSessions) {
  const inc = {};
  // 先撤销旧状态
  if (oldStatus === 'done') inc.completedSessions = -1;
  if (oldStatus === 'leave') inc.leaveSessions = -1;
  // 再应用新状态
  if (status === 'done') inc.completedSessions = (inc.completedSessions || 0) + 1;
  if (status === 'leave') inc.leaveSessions = (inc.leaveSessions || 0) + 1;
  
  if (Object.keys(inc).length > 0) {
    await db.collection('activities').doc(activityId).update({
      data: { completedSessions: _.inc(inc.completedSessions || 0), leaveSessions: _.inc(inc.leaveSessions || 0) }
    });
  }
}
```

---

### 问题 3：`approveMember/index.js` 家庭创建者无法审核成员

**文件**：`cloudfunctions/approveMember/index.js` 第 35 行  
**严重程度**：🔴 阻断级 — 新家庭永远无法添加成员

**问题描述**：

`initFamily/index.js` 创建家庭时，第一位的角色设为 `role: 'parent'`：

```js
// initFamily/index.js:102
await db.collection('family_members').add({
  role: 'parent',  // ← 创建者角色
  // ...
});
```

但 `approveMember/index.js` 的权限判断中，`'parent'` 不在管理员角色列表中：

```js
// approveMember/index.js:35
if (caller.role !== 'father' && caller.role !== 'mother' && !caller.isAdmin) {
  return { code: -1, msg: '只有管理员可以审核成员加入' };
}
```

**影响**：家庭创建者（`role: 'parent'`）无法审核加入申请，新家庭永远无法添加其他成员。

**整改建议**（二选一）：

**方案 A**：在 `initFamily/index.js` 创建家庭时，将创建者设为 `isAdmin: true`：

```js
await db.collection('family_members').add({
  familyId: familyId,
  openId: openId,
  name: '创建者',
  role: 'parent',
  isAdmin: true,  // ← 添加这行
  // ...
});
```

**方案 B**：在 `approveMember/index.js` 中，将 `'parent'` 加入管理员判断：

```js
const MANAGER_ROLES = ['father', 'mother', 'parent'];
if (!MANAGER_ROLES.includes(caller.role) && !caller.isAdmin) {
  return { code: -1, msg: '只有管理员可以审核成员加入' };
}
```

---

### 问题 4：`updateActivity/index.js` 的 `allowedFields` 缺失大量字段

**文件**：`cloudfunctions/updateActivity/index.js` 第 64–66 行  
**严重程度**：🔴 阻断级 — 编辑活动时新字段全部丢失

**问题描述**：

`createActivity` 支持的字段（如 `institution`、`teacherName`、`teacherPhone`、`totalSessions`、`selectedDates`、`sameDropoffPickup`、`dropoffMemberId`、`pickupMemberId` 等），在 `updateActivity` 的 `allowedFields` 白名单中完全没有：

```js
// updateActivity/index.js — 当前白名单（不完整）
const allowedFields = ['childId', 'childIds', 'title', 'type', 'typeName', 'location', 'address',
  'startDate', 'endDate', 'startTime', 'endTime', 'repeatType', 'repeatDays',
  'assigneeIds', 'assigneeRoles', 'notes', 'notifyMinutes'];
// 缺失：institution, teacherName, teacherPhone, totalSessions,
//       selectedDates, sameDropoffPickup, sameEveryTime,
//       dropoffMemberId, pickupMemberId, unifiedMemberId
```

**影响**：用户创建活动时可以填写机构、老师等信息，但编辑时这些字段无法更新，会被静默忽略。

**整改建议**：

将 `allowedFields` 补充完整，与 `createActivity/index.js` 实际写入的字段保持一致：

```js
const allowedFields = [
  'childId', 'childIds', 'title', 'type', 'typeName',
  'institution', 'address', 'teacherName', 'teacherPhone', 'note',
  'totalSessions', 'startDate', 'endDate', 'startTime', 'endTime',
  'selectedDates', 'repeatType', 'repeatDays',
  'sameDropoffPickup', 'sameEveryTime',
  'dropoffMemberId', 'pickupMemberId', 'unifiedMemberId',
  'assigneeIds', 'assigneeRoles', 'location', 'notifyMinutes'
];
```

---

### 问题 5：`archiveActivity/index.js` `update()` 有 100 条上限

**文件**：`cloudfunctions/archiveActivity/index.js` 第 30–52 行  
**严重程度**：🔴 阻断级（数据量大时）

**问题描述**：

CloudBase（底层 MongoDB）的 `collection.update()` 默认最多只更新 100 条匹配记录。如果家庭中活跃活动超过 100 条，批量归档会不完整：

```js
const res = await db.collection('activities')
  .where(/* 条件 */)
  .update({ data: { status: 'archived' } });  // 最多更新 100 条
```

**影响**：活跃活动超过 100 条时，部分过期活动不会被归档，继续显示在日程中。

**整改建议**：

使用循环批量处理，每次处理 100 条：

```js
let totalArchived = 0;
while (true) {
  const res = await db.collection('activities')
    .where(/* 条件 */)
    .limit(100)
    .update({ data: { status: 'archived', updatedAt: db.serverDate() } });
  totalArchived += res.stats.updated;
  if (res.stats.updated < 100) break;
}
return { code: 0, data: { archivedCount: totalArchived } };
```

---

### 问题 6：`updateAttendanceStatus/index.js` `instanceId` 查询逻辑错误

**文件**：`cloudfunctions/updateAttendanceStatus/index.js` 第 47–54 行  
**严重程度**：🔴 逻辑错误 — 可能创建重复出勤记录

**问题描述**：

```js
// 第 48-54 行
const existing = await db.collection('activity_attendance')
  .where({ activityId, _id: instanceId })  // ← instanceId 在此分支中为 undefined 或 'new'
  .get();
```

当 `instanceId` 为 falsy 或 `'new'` 时进入此分支，但查询条件中 `_id: instanceId` 的值为 `undefined` 或 `'new'`，导致查询结果不符合预期。正确的逻辑应该是按 `activityId + date` 查找，而不是按 `_id: instanceId`。

**整改建议**：

重写查找逻辑，按 `activityId + date` 查找：

```js
// 通过 activityId + date 查找今天的出勤记录
const todayStr = new Date().toISOString().slice(0, 10);
const existing = await db.collection('activity_attendance')
  .where({ activityId, date: todayStr })
  .get();
```

---

## 🟡 建议修复问题（应尽快修复）

---

### 问题 7：`constants.js` 与云函数中的常量不同步

**文件**：`utils/constants.js`、`cloudfunctions/` 中的多个云函数  
**严重程度**：🟡 建议修复 — 修改一端时容易遗漏另一端

**问题描述**：

`activityValidator.js` 的注释明确说明了这个问题：

```js
// utils/activityValidator.js:3-4
// 注意：微信云函数各自独立部署、无法 require 本目录外文件，
// 所以 createActivity 云函数内联了完全相同的判定逻辑，二者改动需同步。
```

目前以下逻辑存在重复：
- `activityValidator.js` ↔ `createActivity/index.js`（校验规则）
- `constants.js` 中的 `ROLE_LABEL_MAP` ↔ 各云函数中硬编码的角色判断
- `repeatUtil.js` ↔ 云函数中重复活动的展开逻辑（如有）

**整改建议**：

1. 在云函数目录中创建 `cloudfunctions/shared/constants.js` 和 `cloudfunctions/shared/validator.js`，各云函数通过相对路径 `require('../../shared/validator.js')` 引用；
2. 或者在每个云函数的 `package.json` 中说明与前端 constants 的同步要求，并添加单元测试确保一致性。

---

### 问题 8：`detail.js` 中存在 N+1 查询

**文件**：`pages/detail/detail.js` 第 74–91 行  
**严重程度**：🟡 性能问题 — 孩子数量多时加载缓慢

**问题描述**：

```js
// detail.js:74-91 — 逐个查询孩子信息
for (const cid of childIds) {
  try {
    const childRes = await wx.cloud.callFunction({
      name: 'getFamilyMembers',
      data: { type: 'child', childId: cid, /* ... */ }
    });
    // ...
  } catch (e) { /* ... */ }
}
```

对于每个关联孩子都发起一次云函数调用。

**整改建议**：

修改 `getFamilyMembers` 云函数，支持批量查询（已支持 `memberIds` 参数，可类似地支持 `childIds`）：

```js
// detail.js — 改为一次批量查询
if (childIds.length > 0) {
  const childRes = await wx.cloud.callFunction({
    name: 'getFamilyMembers',
    data: { type: 'children', childIds, familyId, familyToken }
  });
  // ...
}
```

---

### 问题 9：`constants.js` 中 `ROLE_LABEL_MAP` 缺少 `'parent'` 映射

**文件**：`utils/constants.js` 第 4–13 行  
**严重程度**：🟡 显示错误 — `'parent'` 角色显示为 undefined

**问题描述**：

`joinFamily/index.js` 中默认角色为 `'parent'`，但 `ROLE_LABEL_MAP` 中没有对应的 key：

```js
// constants.js
const ROLE_LABEL_MAP = {
  'father': '爸爸',
  'mother': '妈妈',
  // ... 缺少 'parent': '家长'
};
```

当页面使用 `ROLE_LABEL_MAP[member.role]` 显示时，`'parent'` 会返回 `undefined`。

**整改建议**：

在 `ROLE_LABEL_MAP` 中添加 `'parent': '家长'`，并确认所有云函数中的硬编码角色判断也包含 `'parent'`。

---

### 问题 10：`getActivities/index.js` 全量内存过滤

**文件**：`cloudfunctions/getActivities/index.js` 第 39–121 行  
**严重程度**：🟡 性能问题 — 活动数量多时云函数超时

**问题描述**：

云函数先拉取所有 `status: 'active'` 的活动（可能上百条），然后在内存中做日期过滤和 childId 过滤。对于大集合，这可能导致云函数响应慢甚至超时。

**整改建议**：

1. 对于 `childId` 过滤，可以在数据库查询时使用 `_.or([{ childId }, { childIds: _.in([childId]) }])` 下推到数据库层；
2. 对于日期范围过滤，也可以在 where 条件中加入 `startDate` 的范围判断，减少返回数据量。

---

### 问题 11：`createActivity/index.js` 中 `createdBy` 来自客户端参数，存在欺骗风险

**文件**：`cloudfunctions/createActivity/index.js` 第 10–11、23 行  
**严重程度**：🟡 安全隐患 — 客户端可以伪造成其他成员创建活动

**问题描述**：

```js
const { familyId, familyToken, memberId } = event;
// ...
let createdBy = memberId;  // ← 直接信任客户端传来的 memberId
```

客户端可以修改 `memberId` 参数，伪造成其他成员创建活动。

**整改建议**：

在云函数中通过 `cloud.getWXContext().OPENID` 查找当前用户的 `memberId`，而不是信任客户端传来的 `memberId`：

```js
const wxContext = cloud.getWXContext();
const openId = wxContext.OPENID;
const callerRes = await db.collection('family_members')
  .where({ familyId, openId })
  .get();
if (callerRes.data.length === 0) return { code: -1, msg: '成员不存在' };
const createdBy = callerRes.data[0]._id;  // ← 从服务端确定
```

---

### 问题 12：`notifyUtil.js` 提醒功能未实现

**文件**：`utils/notifyUtil.js`  
**严重程度**：🟡 功能不完整 — 提醒功能无效

**问题描述**：

`setupNotification()` 将提醒存储到本地 Storage，但没有任何机制在提醒时间触发时实际发送通知。代码中注释了"实际应由云函数定时触发"，但未实现相应的云函数。

**整改建议**：

1. 若不需要提醒功能，移除相关 UI 和代码；
2. 若需要，实现云函数定时触发器，或使用微信订阅消息 API 完成端到端提醒。

---

## 💭 优化建议（可选）

---

### 问题 13：云函数错误信息可能暴露内部细节

**文件**：多个云函数的 catch 分支  
**示例代码**：

```js
// createActivity/index.js:131-134
return { code: -1, msg: '服务器错误', error: err.message };
```

**问题描述**：将 `err.message` 返回给客户端，可能暴露数据库内部结构、集合名称等敏感信息。

**整改建议**：生产环境中只返回通用错误提示，详细错误仅 `console.error` 到服务端日志：

```js
return { code: -1, msg: '服务器错误，请稍后重试' };
```

---

### 问题 14：`repeatUtil.js` 中 `advanceDate` 的 `weekly` 逻辑可在边界情况死循环

**文件**：`utils/repeatUtil.js` 第 19–29 行

**问题描述**：

```js
while (!repeatDays.includes(/* 今天是第几天 */)) {
  nextDate.setDate(nextDate.getDate() + 1);
  daysAdded++;
  if (daysAdded > 7) break;  // ← 已防止死循环，但逻辑上 repeatDays 为空时已在上层检查
}
```

当前代码已有 `daysAdded > 7` 的保护，但 `repeatDays` 为空时（本应在上层拦截）此循环会跳过 7 天，行为不符合预期。

**整改建议**：在函数入口处对 `repeatDays` 做防御性检查。

---

### 问题 15：`edit.js` 中 `onSave` 的校验与云函数不完全对齐

**文件**：`pages/edit/edit.js` 第 297–306 行

**问题描述**：

前端校验时，将 `repeatType: 'custom'` 转换为 `'weekly'` 传给云函数：

```js
repeatType: data.repeatType === 'custom' ? 'weekly' : data.repeatType,
```

但云函数 `createActivity/index.js` 中对 `repeatType === 'weekly'` 会检查 `repeatDays`，而 `'custom'` 类型使用的是 `selectedDates`。这里的转换可能导致云函数校验误判。

**整改建议**：确保前端传给云函数的 `repeatType` 与云函数期望的值一致，不要做隐式转换。

---

### 问题 16：数据库缺少索引

**文件**：`database/schema.js`（仅文档，未建索引）

**问题描述**：

以下查询在大数据量时可能较慢，建议添加索引：
- `family_members`: `{ familyId: 1, openId: 1 }`（用于校验成员归属）
- `activities`: `{ familyId: 1, status: 1, startDate: 1 }`（用于查询活动列表）
- `activity_attendance`: `{ activityId: 1, date: 1 }`（用于查出勤记录）

**整改建议**：在 CloudBase 控制台为上述字段组合创建索引。

---

### 问题 17：`app.wxss` 中 CSS 变量 `--mint` 颜色值拼写可疑

**文件**：`app.wxss` 第 12 行

```css
--mint: #5EC4A8;
```

`#5EC4A8` 是合法的十六进制颜色（RGB：5E-C4-A8）。但在 `constants.js` 中对应的 `TYPE_COLOR_MAP.school` 也是 `#5EC4A8`，两者一致，所以这里实际上没有错误。

但 `--mint-deep` 的值是 `#3DA888`，与 `--mint` 的对比度可以接受。此条为误报，可忽略。

---

### 问题 18：`family_members` 集合中 `isAdmin` 字段缺少默认值

**文件**：`cloudfunctions/initFamily/index.js`、`cloudfunctions/joinFamily/index.js`

**问题描述**：

新成员创建时未显式设置 `isAdmin: false`。虽然 CloudBase 中缺失的字段相当于 `undefined`（在权限判断中 `!undefined` 为 `true`，恰好能正确拒绝），但显式设置默认值更安全，也便于数据库导出和第三方工具读取。

**整改建议**：在所有创建 `family_members` 记录的地方，显式设置 `isAdmin: false`。

---

## 总结

| 优先级 | 问题数量 | 说明 |
|--------|----------|------|
| 🔴 阻断级 | 6 | 字段拼写错误、并发安全、权限 BUG、数据丢失 |
| 🟡 建议修复 | 6 | 性能优化、常量同步、安全隐患 |
| 💭 优化建议 | 6 | 代码质量、索引、默认值规范 |

**最优先修复顺序**：
1. 问题 3（创建者无法审核成员）— 功能完全阻塞
2. 问题 1（`totalSessions` 拼写错误）— 进度功能完全失效
3. 问题 4（`allowedFields` 不完整）— 编辑功能残缺
4. 问题 2（并发竞态）— 数据准确性风险
5. 问题 5（归档 100 条上限）— 数据完整性风险
6. 问题 11（createdBy 欺骗）— 安全隐患
