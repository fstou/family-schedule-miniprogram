#!/usr/bin/env node
const { spawnSync } = require('child_process');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function splitCsv(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function printUsage() {
  console.log(`
测试数据管理工具

查看 familyId:
  npm run families:list -- --adminSecret xxx
  npm run families:list -- --adminSecret xxx --keyword 测试

生成清理 dry-run 参数:
  npm run cleanup:test -- --familyId family_xxx --adminSecret xxx

生成正式清理参数:
  npm run cleanup:test -- --familyId family_xxx --adminSecret xxx --run

非测试命名家庭需要强制确认:
  npm run cleanup:test -- --familyId family_xxx --adminSecret xxx --run --force

常用参数:
  --copy              将调用参数复制到剪贴板（macOS）
  --adminSecret xxx   对应云函数环境变量 CLEANUP_ADMIN_SECRET
  --keyword xxx       查看 familyId 时按家庭名/id/邀请码过滤
  --limit 100         查看 familyId 每页数量，最大 100
  --offset 0          查看 familyId 分页偏移
`);
}

function copyToClipboard(text) {
  const result = spawnSync('pbcopy', { input: text, encoding: 'utf8' });
  if (result.status === 0) {
    console.log('已复制调用参数到剪贴板。');
  } else {
    console.log('复制失败，请手动复制上方 JSON。');
  }
}

function printPayload(functionName, payload, shouldCopy) {
  const json = JSON.stringify(payload, null, 2);
  console.log(`云函数：${functionName}`);
  console.log('调用参数：');
  console.log(json);
  console.log('\n开发者工具调用示例：');
  console.log(`wx.cloud.callFunction({ name: '${functionName}', data: ${json} })`);
  if (shouldCopy) {
    copyToClipboard(json);
  }
}

function buildListPayload(args) {
  const payload = {
    confirm: 'LIST_FAMILIES'
  };

  if (args.adminSecret) payload.adminSecret = args.adminSecret;
  if (args.keyword) payload.keyword = args.keyword;
  if (args.limit) payload.limit = Number(args.limit);
  if (args.offset) payload.offset = Number(args.offset);

  return payload;
}

function buildCleanupPayload(args) {
  const familyIds = splitCsv(args.familyIds || args.familyId);
  if (familyIds.length === 0) {
    console.error('缺少 familyId。示例：npm run cleanup:test -- --familyId family_xxx');
    process.exit(1);
  }

  const payload = {
    confirm: 'DELETE_TEST_DATA',
    familyIds,
    dryRun: args.run !== true
  };

  if (args.adminSecret) payload.adminSecret = args.adminSecret;
  if (args.force === true) {
    payload.force = true;
    payload.confirmFamilyIds = splitCsv(args.confirmFamilyIds).length > 0
      ? splitCsv(args.confirmFamilyIds)
      : familyIds;
  }

  return payload;
}

function main() {
  const action = process.argv[2];
  const args = parseArgs(process.argv.slice(3));

  if (!action || args.help || args.h) {
    printUsage();
    return;
  }

  if (action === 'families') {
    printPayload('listFamilies', buildListPayload(args), args.copy === true);
    return;
  }

  if (action === 'cleanup') {
    printPayload('cleanupTestData', buildCleanupPayload(args), args.copy === true);
    return;
  }

  console.error(`未知动作：${action}`);
  printUsage();
  process.exit(1);
}

main();
