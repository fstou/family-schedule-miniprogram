// database/schema.js - 数据库 Schema 文档（v2）
//
// 本文件仅作文档参考，不参与运行时校验。
// 实际字段约束由云函数内的校验逻辑实现。

/**
 * families 集合
 * @typedef {Object} Family
 * @property {string} _id
 * @property {string} name                  家庭名称
 * @property {string} inviteCode            6位邀请码（唯一）
 * @property {string} familyToken           家庭访问令牌
 * @property {string} creatorOpenId         创建者 openId
 * @property {number} weekActivityCount     本周活动数（缓存）
 * @property {Date} createdAt
 */

/**
 * family_members 集合
 * @typedef {Object} FamilyMember
 * @property {string} _id
 * @property {string} familyId
 * @property {string} openId                微信 openId
 * @property {string} name                  姓名
 * @property {string} role                  角色：father/mother/grandfather_p/grandmother_p/grandfather_m/grandmother_m/aunt/other
 * @property {string} phone                 手机号（选填）
 * @property {string} avatar                头像 fileID
 * @property {string} color                 标识颜色
 * @property {boolean} isAdmin              是否为管理员
 * @property {string[]} responsibleChildIds 负责接送的孩子ID列表
 * @property {string} status                状态：pending（待审核）/ active（已通过）/ rejected（已拒绝）
 * @property {string} message               申请说明
 * @property {Date} approvedAt              审核通过时间
 * @property {string} approvedBy            审核人 memberId
 * @property {Date} joinDate                加入日期
 * @property {Date} createdAt
 */

/**
 * children 集合
 * @typedef {Object} Child
 * @property {string} _id
 * @property {string} familyId
 * @property {string} name                  孩子小名
 * @property {string} avatar                头像 fileID
 * @property {string} school                学校
 * @property {string} grade                 年级
 * @property {string} color                 标识颜色
 * @property {Date} birthday                生日（选填）
 * @property {Date} createdAt
 */

/**
 * activities 集合（v2）
 * @typedef {Object} Activity
 * @property {string} _id
 * @property {string} familyId
 * @property {string[]} childIds            关联孩子ID列表
 * @property {string} childId               兼容旧字段
 * @property {string} title                 活动名称
 * @property {string} type                  类型：school/class/interest/family/other
 * @property {string} typeName              类型中文名
 *
 * // v2 新增：机构与老师
 * @property {string} institution           活动机构
 * @property {string} address               详细地址
 * @property {string} locationName          地图地点名称
 * @property {number|null} latitude         地图纬度
 * @property {number|null} longitude        地图经度
 * @property {string} teacherName           老师姓名
 * @property {string} teacherPhone          老师电话
 * @property {string} note                  备注
 *
 * // v2 新增：活动总次数（进度统计）
 * @property {number|null} totalSessions    计划总次数（节）
 * @property {number} completedSessions     已完成次数
 * @property {number} leaveSessions         请假次数
 *
 * // 日期与时间
 * @property {string} startDate             开始日期 YYYY-MM-DD
 * @property {string} endDate               结束日期
 * @property {string} startTime             开始时间 HH:mm
 * @property {string} endTime               结束时间 HH:mm
 *
 * // v2 新增：多日期选择
 * @property {string[]} selectedDates       选定的多个日期（custom 重复模式）
 * @property {string} repeatType            重复类型：none/daily/weekly/monthly/custom
 * @property {number[]} repeatDays          每周重复的星期（1-7）
 *
 * // v2 新增：分开接送
 * @property {boolean} sameDropoffPickup    接送同一人
 * @property {boolean} sameEveryTime        每次相同接送人
 * @property {string} dropoffMemberId       送的人 memberId
 * @property {string} pickupMemberId        接的人 memberId
 * @property {string} unifiedMemberId       统一接送人 memberId
 *
 * // 兼容旧字段
 * @property {string[]} assigneeIds
 * @property {Object[]} assigneeRoles
 *
 * @property {string} status                状态：active/archived/deleted
 * @property {string} createdBy             创建者 memberId
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * activity_attendance 集合（v2 新增）
 * @typedef {Object} Attendance
 * @property {string} _id
 * @property {string} activityId            关联活动ID
 * @property {string} familyId
 * @property {string} date                  上课日期 YYYY-MM-DD
 * @property {string} startTime             开始时间
 * @property {string} endTime               结束时间
 * @property {string} status                状态：pending/done/leave/makeup
 * @property {number} sessionNo             第几节
 * @property {string} note                  本次备注（如代课老师）
 * @property {string} createdBy             创建者 memberId
 * @property {Date} createdAt
 * @property {Date} updatedAt
 */

/**
 * activity_types 集合（预设）
 * @typedef {Object} ActivityType
 * @property {string} _id
 * @property {string} familyId
 * @property {string} name                  类型名称
 * @property {string} icon                  图标 emoji
 * @property {string} color                 颜色
 * @property {boolean} isSystem             是否系统预设
 * @property {string} type                  类型标识：school/class/interest/family/other
 */

module.exports = {
  collections: ['families', 'family_members', 'children', 'activities', 'activity_types', 'activity_attendance'],

  // 推荐索引（在 CloudBase 控制台手动创建）
  indexes: {
    'family_members': [
      { fields: { familyId: 1, openId: 1 }, name: 'idx_family_openId' },
      { fields: { familyId: 1, status: 1 }, name: 'idx_family_status' }
    ],
    'activities': [
      { fields: { familyId: 1, status: 1, startDate: 1 }, name: 'idx_family_status_startDate' }
    ],
    'activity_attendance': [
      { fields: { activityId: 1, date: 1 }, name: 'idx_activity_date' },
      { fields: { familyId: 1, date: 1 }, name: 'idx_family_date' }
    ],
    'children': [
      { fields: { familyId: 1 }, name: 'idx_family' }
    ]
  }
};
