# 第三轮代码复查与产品更名报告

> 基于第二轮复查报告 `code-review-recheck-report.md` 的遗留问题清单（R3、R4、R5）进行第三轮复查与修复，并完成小程序产品名称更新（家时光 → 日程帮）。

---

## 一、第二轮遗留问题复查与修复

### 🟡 R3：`updateAttendanceStatus` 竞态条件未完全修复

**复查结论**：✅ 真实存在。第二轮已用 `_.inc()` 保证计数器原子性，但"读 oldStatus → 写 attendance → 更新 activity 计数"三步操作仍非原子，并发场景下可能两次都读到 `oldStatus = 'pending'` 导致只计数一次。

**最佳修复方案**：用 CloudBase 事务 `db.runTransaction()` 包住整个流程，确保三步操作的原子性。

**修复内容**（`cloudfunctions/updateAttendanceStatus/index.js`）：
- 用 `db.runTransaction(async transactionDb => { ... })` 包裹三个步骤
- Step 1：在事务内查找/创建 attendance 记录（按 `instanceId` 或 `activityId + date`）
- Step 2：在事务内写入/更新 attendance 记录的 `status`
- Step 3：在事务内用 `_.inc()` 原子更新 activity 计数器（基于事务内读到的 `oldStatus` 计算差值）

事务保证三步要么全部成功，要么全部回滚，彻底消除竞态窗口。

---

### 💡 R4：客户端冗余传入 `memberId`

**复查结论**：✅ 真实存在。云函数已改为服务端 `openId` 鉴权，但客户端代码仍向云函数传 `memberId: app.globalData.userInfo ? app.globalData.userInfo._id : ''`，属于冗余数据，且会让代码读者误以为 `memberId` 被服务端信任。

**最佳修复方案**：从所有客户端调用云函数的 `data` 中移除 `memberId` 字段。

**修复内容**（共 6 处）：
| 文件 | 行号 | 修复 |
|------|------|------|
| `pages/edit/edit.js` | 317 | 移除 `memberId` 字段 |
| `pages/detail/detail.js` | 216 | 移除（删除活动调用） |
| `pages/detail/detail.js` | 252 | 移除（修改上课状态调用） |
| `pages/child-edit/child-edit.js` | 192 | 移除（保存孩子调用） |
| `pages/child-edit/child-edit.js` | 254 | 移除（删除孩子调用） |
| `pages/create-family/create-family.js` | 188 | 移除（添加孩子调用） |

验证：`grep "memberId:\s*app\.globalData\.userInfo" pages/` 全部清除。

---

### 🟡 R5：读操作云函数未校验 `openId`

**复查结论**：✅ 真实存在。`getActivities`、`getArchivedActivities`、`archiveActivity`、`getActivityHistory` 仅校验 `familyId + familyToken`，未通过 `openId` 校验调用者是否真属于该家庭。`familyToken` 一旦泄露，攻击者无需属于该家庭即可读取全部数据。

**最佳修复方案**：所有这些函数都添加 `getWXContext().OPENID` 二次校验，确保调用者确实是该家庭的成员。读操作也强制校验，因为家庭日程含孩子敏感信息，安全优先级高于性能。

**修复内容**（共 4 个云函数）：
| 文件 | 修复 |
|------|------|
| `cloudfunctions/getActivities/index.js` | 添加 `openId` + `family_members` 校验 |
| `cloudfunctions/getArchivedActivities/index.js` | 添加 `openId` + `family_members` 校验 |
| `cloudfunctions/archiveActivity/index.js` | 添加 `openId` + `family_members` 校验 |
| `cloudfunctions/getActivityHistory/index.js` | 添加 `openId` + `family_members` 校验 |

统一格式：
```javascript
const wxContext = cloud.getWXContext();
const openId = wxContext.OPENID;
const callerRes = await db.collection('family_members')
  .where({ familyId, openId })
  .get();
if (callerRes.data.length === 0) {
  return { code: -1, msg: '无权访问该家庭数据' };
}
```

---

## 二、小程序产品名称更新

### 改名规则
- **旧名称**：家时光 / 家庭日程 / 家庭日程管理小程序 / 家庭日程协同管理小程序
- **新名称**：日程帮
- **工程标识保留**：`projectname`、`package.json` 的 `name` 字段保留英文 `family-schedule` / `family-schedule-miniprogram`（这些是开发者工具工程标识，改名会破坏本地工程引用）

### 修改清单

| 文件 | 改动 |
|------|------|
| `app.json` | `navigationBarTitleText: "家时光"` → `"日程帮"` |
| `pages/index/index.json` | `navigationBarTitleText: "家时光"` → `"日程帮"` |
| `pages/welcome/welcome.wxml` | splash 标题 `家时光` → `日程帮`；副标题 `FAMILY · SCHEDULE · LOVE` → `SCHEDULE · TOGETHER` |
| `pages/profile/profile.wxml` | "关于家时光" → "关于日程帮" |
| `pages/profile/profile.js` | 关于弹窗标题 `家时光` → `日程帮`；副文案改为"日程帮 · 家庭日程协同管理" |
| `pages/join-family/join-family.wxml` | 邀请页副标题改为"用日程帮，让全家一起管孩子日程" |
| `pages/join-family/join-family.js` | 分享默认家庭名回退值 `家时光` → `日程帮` |
| `pages/member-edit/member-edit.js` | 退出家庭提示文案"无法查看家庭日程" → "无法查看家庭的活动日程" |
| `project.config.json` | `description` 改为"日程帮 - 家庭日程协同管理小程序" |
| `package.json` | `description` 改为"日程帮 - 家庭日程协同管理小程序（含 utils 单元测试）" |

---

## 三、测试验证

### 语法检查
```
✔ cloudfunctions/updateAttendanceStatus/index.js
✔ cloudfunctions/getActivities/index.js
✔ cloudfunctions/getArchivedActivities/index.js
✔ cloudfunctions/archiveActivity/index.js
✔ cloudfunctions/getActivityHistory/index.js
✔ pages/edit/edit.js
✔ pages/detail/detail.js
✔ pages/child-edit/child-edit.js
✔ pages/create-family/create-family.js
✔ pages/member-edit/member-edit.js
✔ pages/profile/profile.js
✔ pages/join-family/join-family.js
```

### JSON 文件校验
```
✔ app.json
✔ package.json
✔ project.config.json
✔ project.private.config.json
✔ pages/index/index.json
```

### 单元测试
```
✔ 37 tests passed
✔ 0 failures
✔ 0 skipped
```

### 客户端 memberId 残留检查
```
✔ grep "memberId:\s*app\.globalData\.userInfo" pages/ → No matches found
```

### 产品名称残留检查
```
✔ grep "家时光" → No matches found
✔ grep "FAMILY · SCHEDULE" → No matches found
```

---

## 四、累计修复状态（三轮合计）

| 优先级 | 数量 | 状态 |
|---------|------|------|
| 🔴 阻断级 | 6 | ✅ 全部修复 |
| 🟡 建议级 | 6 | ✅ 全部修复 |
| 💡 优化级 | 7 | ✅ 全部处理 |

### 遗留问题状态

| 编号 | 问题 | 第二轮状态 | 第三轮状态 |
|---------|------|------------|------------|
| R3 | `updateAttendanceStatus` 竞态条件 | 🟡 低风险留待观察 | ✅ 用事务重构，彻底消除 |
| R4 | 客户端冗余 `memberId` | 💡 优化 | ✅ 6 处全部清除 |
| R5 | 读操作未校验 `openId` | 🟡 中风险 | ✅ 4 个云函数全部添加校验 |

**遗留问题清单：空。所有识别的问题已全部修复。**

---

## 五、本轮修复文件清单

### 代码修复（R3、R4、R5）
1. `cloudfunctions/updateAttendanceStatus/index.js` — 事务重构
2. `cloudfunctions/getActivities/index.js` — 添加 openId 校验
3. `cloudfunctions/getArchivedActivities/index.js` — 添加 openId 校验
4. `cloudfunctions/archiveActivity/index.js` — 添加 openId 校验
5. `cloudfunctions/getActivityHistory/index.js` — 添加 openId 校验
6. `pages/edit/edit.js` — 移除冗余 memberId
7. `pages/detail/detail.js` — 移除冗余 memberId（2 处）
8. `pages/child-edit/child-edit.js` — 移除冗余 memberId（2 处）
9. `pages/create-family/create-family.js` — 移除冗余 memberId

### 产品更名（家时光 → 日程帮）
10. `app.json` — 导航栏标题
11. `pages/index/index.json` — 导航栏标题
12. `pages/welcome/welcome.wxml` — 启动页标题与副标题
13. `pages/profile/profile.wxml` — "关于"入口文案
14. `pages/profile/profile.js` — 关于弹窗内容
15. `pages/join-family/join-family.wxml` — 邀请页副标题
16. `pages/join-family/join-family.js` — 分享默认家庭名
17. `pages/member-edit/member-edit.js` — 退出家庭提示文案
18. `project.config.json` — 项目描述
19. `package.json` — 项目描述

---

*报告生成时间：2026-06-25*
*复查人：Code Reviewer Agent*
