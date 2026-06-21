/**
 * 家庭日程管理小程序 - 数据库初始化脚本
 * 
 * 使用方式：
 * 方式一：在微信开发者工具的云开发控制台 → 数据库 → 集合管理中手动创建
 * 方式二：在云开发控制台的数据库 → 高级操作中运行初始化命令
 * 方式三：通过云函数执行初始化（推荐）
 */

// ============================================================
// 集合列表（共 4 个）
// ============================================================
// 1. families       - 家庭表
// 2. family_members - 家庭成员表
// 3. children       - 孩子信息表
// 4. activities     - 活动表

// ============================================================
// 各集合字段定义及说明
// ============================================================

/**
 * families - 家庭表
 * 
 * 字段列表：
 *   _id         string   系统自动生成，家庭唯一标识
 *   inviteCode  string   6位大写字母邀请码，用于家庭成员加入
 */
// 示例数据：
// {
//   "_id": "family_001",
//   "inviteCode": "ABC123"
// }


/**
 * family_members - 家庭成员表
 * 
 * 字段列表：
 *   _id           string    系统自动生成，成员唯一标识
 *   openId        string    微信用户唯一标识（核心字段，用于身份识别）
 *   familyId      string    所属家庭ID，关联 families._id
 *   name          string    成员姓名
 *   role          string    角色：'parent'（家长）| 'child'（孩子）| 'grandparent'（祖辈）
 *   avatar        string    头像URL
 *   phone         string    手机号
 *   notifyEnabled boolean   是否启用通知，默认 true
 *   createdAt     date      创建时间
 *   updatedAt     date      更新时间
 */
// 示例数据：
// {
//   "openId": "oXXXXXXXXXXXXXXXX",
//   "familyId": "family_001",
//   "name": "张三",
//   "role": "parent",
//   "avatar": "",
//   "phone": "",
//   "notifyEnabled": true,
//   "createdAt": "2026-05-13T00:00:00.000Z",
//   "updatedAt": "2026-05-13T00:00:00.000Z"
// }


/**
 * children - 孩子信息表
 * 
 * 字段列表：
 *   _id       string   系统自动生成，孩子唯一标识
 *   familyId  string   所属家庭ID，关联 families._id
 *   name      string   孩子姓名
 *   avatar    string   头像URL
 *   color     string   标识颜色，默认 '#FF6B6B'
 *   school    string   学校名称
 *   grade     string   年级
 *   notes     string   备注
 *   createdAt date     创建时间
 *   updatedAt date     更新时间
 */
// 示例数据：
// {
//   "familyId": "family_001",
//   "name": "小明",
//   "avatar": "",
//   "color": "#FF6B6B",
//   "school": "阳光小学",
//   "grade": "一年级",
//   "notes": "",
//   "createdAt": "2026-05-13T00:00:00.000Z",
//   "updatedAt": "2026-05-13T00:00:00.000Z"
// }


/**
 * activities - 活动表
 * 
 * 字段列表：
 *   _id           string   系统自动生成，活动唯一标识
 *   familyId      string   所属家庭ID，关联 families._id
 *   childId       string   关联孩子ID（兼容旧数据），关联 children._id
 *   childIds      array    关联孩子ID数组（新），支持多小孩关联，如 ["child_001", "child_002"]
 *   title         string   活动标题
 *   type          string   活动类型，如 'class'(课程), 'exam'(考试), 'activity'(活动) 等，默认 'class'
 *   typeName      string   类型名称
 *   location      string   地点名称
 *   address       string   详细地址
 *   startDate     string   开始日期，格式 'YYYY-MM-DD'
 *   endDate       string   结束日期，格式 'YYYY-MM-DD'
 *   startTime     string   开始时间，格式 'HH:mm'
 *   endTime       string   结束时间，格式 'HH:mm'
 *   repeatType    string   重复类型：'none'(不重复) | 'daily'(每天) | 'weekly'(每周) | 'monthly'(每月)
 *   repeatDays    array    重复的星期几，如 [1,3,5] 表示周一三五，默认 []
 *   assigneeIds   array    接送人成员ID列表（兼容旧数据），默认 []
 *   assigneeRoles array    接送安排角色列表（新），如 [{role:"father",name:"张三"}]，默认 []
 *   notes         string   备注
 *   notifyMinutes number   提前通知分钟数，默认 0
 *   status        string   状态：'active'(活跃) | 'archived'(已归档)，默认 'active'
 *   createdBy     string   创建者成员ID，关联 family_members._id
 *   createdAt     date     创建时间
 *   updatedAt     date     更新时间
 */
// 示例数据：
// {
//   "familyId": "family_001",
//   "childId": "child_001",
//   "childIds": ["child_001"],
//   "title": "钢琴课",
//   "type": "class",
//   "typeName": "课程",
//   "location": "阳光琴行",
//   "address": "xx路xx号",
//   "startDate": "2026-05-13",
//   "endDate": "2026-05-13",
//   "startTime": "14:00",
//   "endTime": "15:30",
//   "repeatType": "weekly",
//   "repeatDays": [3],
//   "assigneeIds": [],
//   "assigneeRoles": [{"role": "father", "name": ""}, {"role": "grandmother_p", "name": "王奶奶"}],
//   "notes": "记得带乐谱",
//   "notifyMinutes": 30,
//   "status": "active",
//   "createdBy": "member_001",
//   "createdAt": "2026-05-13T00:00:00.000Z",
//   "updatedAt": "2026-05-13T00:00:00.000Z"
// }
