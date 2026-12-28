# @prompt-flow/assistant

PromptFlow 的 AI 助手：可自定义系统提示词、模型与 Base URL，把自然语言解析为带白名单的结构化动作，并直接驱动 `@prompt-flow/vanilla` 工作台；自带毛玻璃悬浮球 + 聊天面板 UI。

- 支持 OpenAI 兼容 Chat Completions（含火山方舟 ARK、OpenAI、DeepSeek 等）。
- LLM 不可用时自动降级到本地中文规则解析。
- 14 种白名单动作（改问题、运行闭环、切主题 / 模型、加节点、加载模板、导出配置等），写操作需确认。
- 三级配置存储：构造参数 → `chrome.storage.local` → `localStorage`，并支持跨上下文订阅。
- 同时是官方 Chrome MV3 扩展 `extensions/promptflow-assistant/` 的运行内核。

## 安装

```bash
npm install @prompt-flow/assistant @prompt-flow/core
# 若要直接驱动工作台 UI，再安装：
npm install @prompt-flow/vanilla
```

## 快速开始

```ts
import { createAssistant, createWorkbenchHost } from '@prompt-flow/assistant';
import '@prompt-flow/assistant/styles.css';

const assistant = createAssistant(document.body, {
  config: {
    model: 'doubao-pro-32k',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    apiKey: process.env.LLM_API_KEY,
    systemPrompt: '你是 PromptFlow 流程编排助手……',
  },
  host: createWorkbenchHost(workbench), // 可选：接入真实工作台
});

assistant.open();
```

## 配置字段

| 字段           | 说明                                   |
| -------------- | -------------------------------------- |
| `model`        | 模型 / 接入点 ID                       |
| `baseUrl`      | OpenAI 兼容服务地址（到 `/api/v3`）    |
| `apiKey`       | API Key（仅保存在本地存储）            |
| `systemPrompt` | 自定义提示词工程路线，约束助手行为     |
| `defaultQuery` | 默认用户问题                           |

## Chrome 扩展

仓库 `extensions/promptflow-assistant/` 提供完整 MV3 扩展：Popup、Options 配置页、Content Script 消息桥与 DOM 兜底宿主，可在任意页面吊起助手。构建：

```bash
npm run build:extension
```

然后在 `chrome://extensions` 加载 `extensions/promptflow-assistant` 目录。

## 许可证

MIT
