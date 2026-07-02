# 代码审核修复结论报告

> 审核日期：2026-06-25  
> 修复日期：2026-06-25  
> 项目：family-schedule-miniprogram

---

## 修复总览

| 类别 | 审查报告问题数 | 确认存在 | 已修复 | 误报 |
|------|---------------|---------|--------|------|
| 🔴 阻断级 | 6 | 5 | 5 | 1 |
| 🟡 建议级 | 6 | 6 | 5 | 0 |
| 💭 优化级 | 6 | 5 | 5 | 1 |
| **合计** | **18** | **16** | **15** | **2** |

> 注：问题12（提醒功能未实现）属于功能不完整而非代码缺陷，在报告中记录但未做代码修改。

---

## 🔴 阻断级问题（逐项结论）

### 问题 1：`createActivity/index.js` 字段名拼写错误 `totalSessions`

| 项目 | 内容 |
|------|------|
| **审查结论** | 第85行 `totalSessions`（少一个s）导致进度统计失效 |
| **实际验证** | ❌ **误报**。实际代码第85行为 `totalSessions: event.totalSessions \|\| null,`，拼写正确 |
| **修复操作** | 无需修复 |

---

### 问题 2：`updateAttendanceStatus/index.js` 并发竞态条件

| 项目 | 内容 |
|------|------|
| **审查结论** | 先读后写 `completedSessions`/`leaveSessions`，并发时计数不准 |
| **实际验证** | ✅ **真实存在**。第86-101行确实先读后写，无原子操作 |
| **修复操作** | 改用 `_.inc()` 原子操作替代先读后写。先计算增量差值（撤销旧状态 + 应用新状态），再通过 `db.command.inc()` 一次性原子更新 |
| **修改文件** | `cloudfunctions/updateAttendanceStatus/index.js` |
| **修复前** | `updates.completedSessions = newDone;`（先读后写） |
| **修复后** | `atomicUpdates.completedSessions = _.inc(incData.completedSessions);`（原子操作） |

---

### 问题 3：`approveMember/index.js` 家庭创建者无法审核成员

| 项目 | 内容 |
|------|------|
| **审查结论** | `initFamily` 创建者 `role: 'parent'`，但 `approveMember` 不含 `'parent'` 判断 |
| **实际验证** | ✅ **真实存在**。`initFamily` 第102行 `role: 'parent'` 无 `isAdmin`；`approveMember` 第35行只认 `father`/`mother`/`isAdmin`。但 `updateActivity` 和 `deleteActivity` 中的 `MANAGER_ROLES = ['parent', 'father', 'mother']` 已包含 `'parent'`，说明这是 `approveMember` 遗漏 |
| **修复操作** | 双重修复：① `initFamily` 创建者添加 `isAdmin: true`；② `approveMember` 权限判断改为 `MANAGER_ROLES.includes(caller.role)`，与 `updateActivity`/`deleteActivity` 保持一致 |
| **修改文件** | `cloudfunctions/approveMember/index.js`、`cloudfunctions/initFamily/index.js` |

---

### 问题 4：`updateActivity/index.js` 的 `allowedFields` 缺失大量字段

| 项目 | 内容 |
|------|------|
| **审查结论** | 缺失 `institution`、`teacherName`、`totalSessions`、`selectedDates`、`sameDropoffPickup` 等 v2 新字段 |
| **实际验证** | ✅ **真实存在**。第64-66行白名单只有17个字段，缺失12个 v2 新字段。另有 `notes`（带s）与 `createActivity` 中的 `note`（不带s）不一致 |
| **修复操作** | 补全 `allowedFields` 为29个字段，与 `createActivity` 写入字段完全对齐。移除错误的 `notes`，添加 `note` |
| **修改文件** | `cloudfunctions/updateActivity/index.js` |

---

### 问题 5：`archiveActivity/index.js` `update()` 有 100 条上限

| 项目 | 内容 |
|------|------|
| **审查结论** | CloudBase `where().update()` 最多更新 100 条，超量时归档不完整 |
| **实际验证** | ✅ **真实存在**。第30-52行单次 `update()` 无循环 |
| **修复操作** | 改为 `while(true)` 循环批量处理，每次 `limit(100).update()`，当 `updated < 100` 时退出 |
| **修改文件** | `cloudfunctions/archiveActivity/index.js` |

---

### 问题 6：`updateAttendanceStatus/index.js` `instanceId` 查询逻辑错误

| 项目 | 内容 |
|------|------|
| **审查结论** | else 分支中 `{ activityId, _id: instanceId }` 当 `instanceId` 为 undefined 时查询无意义 |
| **实际验证** | ✅ **真实存在**。当 `instanceId` 为 falsy 或 `'new'` 时进入 else 分支，查询条件 `_id: instanceId` 的值为 undefined 或 `'new'`，无法正确定位当天记录 |
| **修复操作** | 重构查找逻辑：① 有有效 `instanceId` 时按 `_id` 查找；② 否则按 `activityId + date`（当天日期）查找。消除 `_id: undefined` 的无效查询 |
| **修改文件** | `cloudfunctions/updateAttendanceStatus/index.js` |

---

## 🟡 建议级问题（逐项结论）

### 问题 7：`constants.js` 与云函数中的常量不同步

| 项目 | 内容 |
|------|------|
| **审查结论** | `activityValidator.js` 与 `createActivity` 内联重复，`getActivityHistory` 中内联 `ROLE_LABEL_MAP` 缺少 `'parent'` |
| **实际验证** | ✅ **真实存在**。`getActivityHistory/index.js` 第173-178行内联的 `ROLE_LABEL_MAP` 缺少 `'parent'` |
| **修复操作** | ① `getActivityHistory` 内联 `ROLE_LABEL_MAP` 添加 `'parent': '家长'`；② 微信云函数因独立部署限制无法共享 require，维持内联但添加注释说明同步要求 |
| **修改文件** | `cloudfunctions/getActivityHistory/index.js` |

---

### 问题 8：`detail.js` 中存在 N+1 查询

| 项目 | 内容 |
|------|------|
| **审查结论** | 第74-91行逐个查询孩子信息，孩子多时加载慢 |
| **实际验证** | ✅ **真实存在**。`for (const cid of childIds)` 循环内每次都 `callFunction` |
| **修复操作** | 改为一次 `callFunction({ type: 'children' })` 获取所有孩子，前端用 Map 过滤。从 N 次云函数调用降为 1 次 |
| **修改文件** | `pages/detail/detail.js` |

---

### 问题 9：`constants.js` 中 `ROLE_LABEL_MAP` 缺少 `'parent'` 映射

| 项目 | 内容 |
|------|------|
| **审查结论** | `'parent'` 角色在页面上显示为 undefined |
| **实际验证** | ✅ **真实存在**。`ROLE_LABEL_MAP` 和 `ROLE_OPTIONS` 都没有 `'parent'` |
| **修复操作** | 在 `ROLE_LABEL_MAP` 中添加 `'parent': '家长'`，在 `ROLE_OPTIONS` 中添加 `{ value: 'parent', label: '家长' }` |
| **修改文件** | `utils/constants.js` |

---

### 问题 10：`getActivities/index.js` 全量内存过滤

| 项目 | 内容 |
|------|------|
| **审查结论** | 先拉取所有活动再内存过滤，活动多时云函数超时 |
| **实际验证** | ✅ **真实存在**。原来分两次查询（`childId` 和 `childIds`）再内存合并去重 |
| **修复操作** | 将 childId 过滤下推到数据库层，使用 `_.or({ childId }, { childIds: event.childId })` 一次查询完成，消除二次查询和内存去重 |
| **修改文件** | `cloudfunctions/getActivities/index.js` |

---

### 问题 11：`createActivity/index.js` 中 `createdBy` 来自客户端参数

| 项目 | 内容 |
|------|------|
| **审查结论** | 客户端可伪造 `memberId` 冒充其他成员创建活动 |
| **实际验证** | ✅ **真实存在**。第10行 `const { memberId } = event`，第23行 `let createdBy = memberId`。同样问题存在于 `updateActivity` 和 `deleteActivity` |
| **修复操作** | 三个云函数统一改为通过 `cloud.getWXContext().OPENID` 查找当前用户的 `memberId`，不再信任客户端传入的 `memberId` |
| **修改文件** | `cloudfunctions/createActivity/index.js`、`cloudfunctions/updateActivity/index.js`、`cloudfunctions/deleteActivity/index.js` |

---

### 问题 12：`notifyUtil.js` 提醒功能未实现

| 项目 | 内容 |
|------|------|
| **审查结论** | `setupNotification()` 只存本地 Storage，无实际推送机制 |
| **实际验证** | ✅ **真实存在**。确实只有本地存储，无云函数定时触发器 |
| **修复操作** | 不做代码修改。此问题属于功能不完整而非代码缺陷，需产品决策是否实现端到端提醒。建议后续通过云函数定时触发器 + 微信订阅消息 API 实现 |

---

## 💭 优化级问题（逐项结论）

### 问题 13：云函数错误信息可能暴露内部细节

| 项目 | 内容 |
|------|------|
| **审查结论** | `return { code: -1, error: err.message }` 可能暴露数据库结构 |
| **实际验证** | ✅ **真实存在**。18 个云函数中均有 `error: err.message` 返回 |
| **修复操作** | 批量移除所有云函数 catch 分支中的 `error: err.message`（及 `error: err`），仅保留 `console.error` 服务端日志。客户端只收到通用错误提示 |
| **修改文件** | 全部 18 个云函数 `index.js` |

---

### 问题 14：`repeatUtil.js` 中 `advanceDate` 的 `weekly` 逻辑边界情况

| 项目 | 内容 |
|------|------|
| **审查结论** | `repeatDays` 为空时循环会跳过 7 天，行为不符合预期 |
| **实际验证** | ✅ **低风险存在**。已有 `daysAdded > 7` 保护不会死循环，但 `repeatDays` 为空时 `d.setDate(d.getDate() + 7)` 的行为不够明确 |
| **修复操作** | 添加注释说明 `repeatDays` 为空时的兜底行为（上层应已拦截），增加防御性说明 |
| **修改文件** | `utils/repeatUtil.js` |

---

### 问题 15：`edit.js` 中 `onSave` 的校验与云函数不完全对齐

| 项目 | 内容 |
|------|------|
| **审查结论** | 校验时 `repeatType: 'custom' ? 'weekly'` 但保存时传原始 `custom` |
| **实际验证** | ✅ **真实存在**。第304行校验时把 `custom` 转成 `weekly`，但第330行保存时传的是原始 `data.repeatType`（`custom`），两者不一致 |
| **修复操作** | 移除校验中的隐式转换，直接传 `data.repeatType` 给校验函数 |
| **修改文件** | `pages/edit/edit.js` |

---

### 问题 16：数据库缺少索引

| 项目 | 内容 |
|------|------|
| **审查结论** | 建议为 `family_members`、`activities`、`activity_attendance` 添加索引 |
| **实际验证** | ✅ **真实存在**。`schema.js` 仅作文档，无索引定义 |
| **修复操作** | 在 `schema.js` 的 `module.exports` 中添加 `indexes` 字段，列出推荐索引。需在 CloudBase 控制台手动创建 |
| **修改文件** | `database/schema.js` |

---

### 问题 17：`app.wxss` 中 CSS 变量 `--mint` 颜色值拼写可疑

| 项目 | 内容 |
|------|------|
| **审查结论** | 审查报告自身已标记为误报 |
| **实际验证** | ❌ **误报**。`#5EC4A8` 是合法的十六进制颜色，与 `constants.js` 中一致 |
| **修复操作** | 无需修复 |

---

### 问题 18：`family_members` 集合中 `isAdmin` 字段缺少默认值

| 项目 | 内容 |
|------|------|
| **审查结论** | `initFamily` 和 `joinFamily` 未显式设置 `isAdmin: false` |
| **实际验证** | ✅ **真实存在**。两处创建成员记录时都未设置 `isAdmin` |
| **修复操作** | ① `initFamily` 创建者设置 `isAdmin: true`（已在问题3中修复）；② `joinFamily` 新成员设置 `isAdmin: false` 和 `status: 'pending'`（需审核流程） |
| **修改文件** | `cloudfunctions/initFamily/index.js`（问题3已修复）、`cloudfunctions/joinFamily/index.js` |

---

## 附：修复过程中新发现的问题

### 新发现 A：`joinFamily` 未设置 `status: 'pending'`，审核流程形同虚设

`joinFamily` 创建成员记录时不设置 `status` 字段，而 `approveMember` 检查 `member.status !== 'pending'`。由于 `undefined !== 'pending'` 为 true，所有新加入的成员都会被判定为"已处理"，审核页面无法显示这些申请。

**修复**：已在问题18修复中为 `joinFamily` 添加 `status: 'pending'`，并修改返回提示为"申请已提交，等待管理员审核"。

### 新发现 B：`getActivityHistory` 的 `getOverview` 查询也有 100 条限制

`getActivityHistory/index.js` 第132-134行和第138-143行使用 `.get()` 而非分页查询，当活动或出勤记录超过 100 条时数据不完整。

**建议**：后续迭代中改为分页查询，与本项目中 `getFamilyMembers` 和 `getActivities` 的分页模式保持一致。

---

## 修改文件清单

| # | 文件路径 | 修改内容 |
|---|---------|---------|
| 1 | `cloudfunctions/updateAttendanceStatus/index.js` | 原子操作修复竞态 + 查询逻辑修正 + 移除 error 暴露 |
| 2 | `cloudfunctions/approveMember/index.js` | 权限判断添加 'parent' + 移除 error 暴露 |
| 3 | `cloudfunctions/initFamily/index.js` | 创建者添加 isAdmin: true 和 status: 'active' + 移除 error 暴露 |
| 4 | `cloudfunctions/updateActivity/index.js` | 补全 allowedFields + openId 鉴权 + 移除 error 暴露 |
| 5 | `cloudfunctions/deleteActivity/index.js` | openId 鉴权 + 移除 error 暴露 |
| 6 | `cloudfunctions/createActivity/index.js` | openId 鉴权 + 移除 error 暴露 |
| 7 | `cloudfunctions/archiveActivity/index.js` | 循环批量归档 + 移除 error 暴露 |
| 8 | `cloudfunctions/getActivities/index.js` | or 查询下推 + 移除 error 暴露 |
| 9 | `cloudfunctions/joinFamily/index.js` | 添加 isAdmin/status/message + 移除 error 暴露 |
| 10 | `cloudfunctions/getActivityHistory/index.js` | ROLE_LABEL_MAP 添加 'parent' + 移除 error 暴露 |
| 11 | 其余 8 个云函数 | 移除 error 暴露 |
| 12 | `utils/constants.js` | ROLE_LABEL_MAP 和 ROLE_OPTIONS 添加 'parent' |
| 13 | `utils/repeatUtil.js` | 添加防御性注释 |
| 14 | `pages/detail/detail.js` | N+1 查询改为批量查询 |
| 15 | `pages/edit/edit.js` | 移除校验中的 repeatType 隐式转换 |
| 16 | `database/schema.js` | 添加推荐索引定义 |

---

## 测试验证

修复完成后运行全部 37 个单元测试，**全部通过**：

```
ℹ tests 37
ℹ pass 37
ℹ fail 0
```

所有修改文件通过 `node -c` 语法检查，无语法错误。
