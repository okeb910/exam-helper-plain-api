const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const scriptPath = path.join(root, 'exam-helper.user.js');
const readmePath = path.join(root, 'README.md');
const source = fs.readFileSync(scriptPath, 'utf8');
const readme = fs.readFileSync(readmePath, 'utf8');

test('用户脚本语法有效', () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: scriptPath }));
});

test('版本和元数据正确', () => {
  assert.match(source, /^\/\/ @version\s+3\.1\.0$/m);
  assert.match(source, /^\/\/ @grant\s+none$/m);
  assert.match(source, /^\/\/ @match\s+\*:\/\/\*\/\*$/m);
});

test('公开文件使用占位网站配置', () => {
  assert.match(source, /your-target-site\.com/);
  assert.match(source, /your-api\.example\.com/);
});

test('公开说明不使用特定机构表述', () => {
  assert.doesNotMatch(source + readme, new RegExp('\\u5b66\\u6821'));
});
