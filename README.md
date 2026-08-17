# 在线答题助手（明文 API 配置版）

一个可配置的 Tampermonkey 用户脚本，用于研究目标网站中的网络请求拦截、明文题库数据读取、选项匹配和页面自动化。

使用者需要填写目标网站域名、API 来源地址和接口路径关键字。脚本只在配置的目标网站中运行，并读取兼容接口返回的题目和答案。

> 仅在你拥有管理权限、测试权限或明确使用授权的网站中使用。请遵守目标网站的使用规则和当地法律。

## 功能

- 按配置限制目标网站，不影响其他页面
- 拦截 `fetch` 和 `XMLHttpRequest`
- 读取接口返回的明文题目和答案
- 多次捕获时继续追加不同接口或分类的题库
- 支持单选和多选
- 按选项文本匹配，不依赖接口题目顺序
- 捕获结果保存到当前网站的 `localStorage`
- 可拖拽悬浮按钮
- 单击开始或停止，双击清空缓存
- 支持下一题导航和可选自动提交

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)。
2. 打开 Tampermonkey 管理面板，选择“添加新脚本”。
3. 删除默认内容。
4. 粘贴 [exam-helper.user.js](./exam-helper.user.js) 的完整内容。
5. 修改脚本顶部的 `CONFIG` 配置区。
6. 保存并刷新目标网站。

## 必填配置

```javascript
const CONFIG = {
    pageDomains: ['your-target-site.com'],
    apiBaseUrl: 'https://your-api.example.com',
    apiKeyword: '/templateQuestion/questions/'
};
```

### `pageDomains`

目标网站域名，不要填写 `https://` 和路径。支持多个域名：

```javascript
pageDomains: ['quiz.example.com', 'practice.example.com']
```

### `apiBaseUrl`

题库接口的来源地址，只填写协议和域名：

```javascript
apiBaseUrl: 'https://api.example.com'
```

### `apiKeyword`

题库请求 URL 中稳定存在的路径片段：

```javascript
apiKeyword: '/templateQuestion/questions/'
```

## 可选配置

```javascript
const CONFIG = {
    activePaths: [
        '/templateQuestion/questions/exam',
        '/templateQuestion/questions/simulated'
    ],
    tokenStorageKey: 'token',
    optionSelector: '.van-cell.topic-item',
    optionTextSelector: '.van-cell__title span',
    nextButtonTexts: ['下一题'],
    submitButtonTexts: ['交卷', '提交'],
    autoSubmit: true,
    answerDelay: 200
};
```

- `activePaths`：没有被动捕获数据时，主动尝试的题库接口路径；不需要时设为 `[]`。
- `tokenStorageKey`：目标网站保存登录令牌的 `localStorage` 键名；不需要时设为空字符串。
- `optionSelector`：页面中每个选项的选择器。
- `optionTextSelector`：选项内部文字元素的选择器。
- `nextButtonTexts`：下一题按钮可能包含的文字。
- `submitButtonTexts`：提交按钮可能包含的文字。
- `autoSubmit`：完成后是否自动点击提交按钮。
- `answerDelay`：每题之间的最短等待时间，单位毫秒。

## 如何查找配置

1. 打开目标答题页面。
2. 按 `F12` 打开开发者工具。
3. 进入 Network（网络）面板。
4. 刷新页面并打开一道题。
5. 找到返回题目数据的请求。
6. 从请求 URL 中提取页面域名、API 来源地址和稳定路径片段。
7. 在 Preview/Response 中确认数据包含题目、选项和答案字段。

详细步骤见[适配指南](./docs/适配指南.md)。

## 使用

1. 登录目标网站并进入答题页面。
2. 等待页面正常请求题目数据。
3. 右下角出现蓝色“答”按钮。
4. 单击开始处理；运行中单击可以停止。
5. 双击按钮清空本地题库缓存。

## 支持的数据结构

默认识别以下结构：

```text
data.questions[]
├─ title
├─ options[]
│  └─ text
└─ correctAnswer 或 topicIsTrue
```

如果目标接口字段不同，需要在脚本中的 `isQuestionData()` 和 `normalizeQuestion()` 中进行映射。

## 项目结构

```text
拦截api明文/
├─ README.md
├─ LICENSE
├─ CHANGELOG.md
├─ exam-helper.user.js
├─ docs/
│  ├─ 适配指南.md
│  └─ 排错指南.md
├─ release/
│  └─ v3.1.0/
│     └─ exam-helper.user.js
├─ tests/
│  └─ static.test.js
└─ package.json
```

## 本地检查

项目没有第三方运行时依赖，只需要 Node.js：

```powershell
npm test
npm run check
```

## 隐私与安全

- 脚本不包含真实网站域名、账号或令牌。
- 主动获取只会把读取到的令牌发送到你配置的 `apiBaseUrl`。
- 不要将真实 Cookie、Token、请求头或个人信息提交到公开仓库。
- 题库缓存保存在当前目标网站的 `localStorage`。

## 许可证

本项目使用 [MIT License](./LICENSE)。

## 免责声明

本项目按“原样”提供，不保证兼容任意网站。使用者应自行确认拥有测试或使用授权，并承担使用产生的全部责任。
