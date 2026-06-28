# 测试数据清理说明

本工具用于按 `familyId` 清理测试数据，并提供查看当前所有 `familyId` 的能力。

## 1. 部署云函数

在微信开发者工具中上传并部署：

- `listFamilies`
- `cleanupTestData`

建议给这两个云函数配置至少一个环境变量：

- `CLEANUP_ADMIN_SECRET`: 管理密钥，调用时通过 `adminSecret` 传入。
- 或 `CLEANUP_ADMIN_OPENIDS`: 允许操作的 OpenID，多个用英文逗号分隔。

## 2. 查看当前 familyId

生成调用参数：

```bash
npm run families:list -- --adminSecret xxx
```

如果当前终端没有 `npm`，可直接执行：

```bash
node scripts/manage-test-data.js families --adminSecret xxx
```

按关键字过滤：

```bash
npm run families:list -- --adminSecret xxx --keyword 测试
```

复制调用参数到剪贴板：

```bash
npm run families:list -- --adminSecret xxx --copy
```

将输出的 JSON 粘贴到微信开发者工具的 `listFamilies` 云函数测试参数中执行。

## 3. 清理前预览

默认是 dry-run，不会删除任何数据：

```bash
npm run cleanup:test -- --familyId family_xxx --adminSecret xxx
```

无 `npm` 时可直接执行：

```bash
node scripts/manage-test-data.js cleanup --familyId family_xxx --adminSecret xxx
```

多个家庭：

```bash
npm run cleanup:test -- --familyIds family_a,family_b --adminSecret xxx
```

## 4. 正式删除

确认 dry-run 数量无误后，增加 `--run`：

```bash
npm run cleanup:test -- --familyId family_xxx --adminSecret xxx --run
```

如果家庭名称不包含 `测试`、`test`、`demo`、`debug`、`调测`、`临时`、`tmp`，云函数会拒绝删除。确认要删时需要强制参数：

```bash
npm run cleanup:test -- --familyId family_xxx --adminSecret xxx --run --force
```

## 5. 清理范围

按如下顺序删除：

- `activity_attendance`
- `activity_types`
- `activities`
- `children`
- `family_members`
- `families`

`activity_attendance` 会同时按 `familyId` 和关联 `activityId` 清理，兼容旧数据中缺少 `familyId` 的记录。
