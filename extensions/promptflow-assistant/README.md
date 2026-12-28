# PromptFlow AI 助手 · Chrome Extension（MV3）

把 **PromptFlow 框架无关 AI 助手** 装进 Chrome：在任意网页吊起悬浮助手，用自然语言驱动当前页面中的 PromptFlow 工作台；
独立 Options 配置页管理 OpenAI 兼容模型服务（OpenAI / 火山方舟 ARK / DeepSeek / Moonshot / 自建网关）。

## 目录结构

```text
promptflow-assistant/
├── manifest.json                 # MV3 清单：storage / activeTab / scripting
├── background/service-worker.js  # 安装默认配置、打开 Options、动态注入兜底
├── content/content.js            # 消息桥：PF_TOGGLE_ASSISTANT / PF_PING / PF_GET_STATUS
├── popup/                        # 工具栏弹窗：配置摘要 + 一键吊起
├── options/                      # 完整配置页：Base URL / Key / Model / 预算 / 连接测试
├── src/content-entry.ts          # IIFE 打包入口（挂载 @prompt-flow/assistant + vanilla）
├── vendor/assistant.js|css       # 构建产物（npm run build:extension 生成）
├── icons/                        # 16/48/128 PNG（scripts/make-icons.mjs 零依赖生成）
└── vite.extension.config.ts      # Library(IIFE) 构建配置
```

## 一、构建 vendor（加载前必须先构建一次）

扩展的 `vendor/assistant.js` 与 `vendor/assistant.css` 是由 `@prompt-flow/assistant` 打包出的 IIFE 产物，**不随 Git 提交**，加载已解压扩展前需在仓库根目录构建：

```bash
npm install
npm run build:extension
# 仅重新生成图标：node extensions/promptflow-assistant/scripts/make-icons.mjs
```

> 不想本地构建？可直接从 GitHub Releases 下载已打包好的 `promptflow-assistant-extension-v*.zip`，解压后加载该目录。

## 二、加载已解压扩展

> 提示：Chrome 137+ 的 Google 官方版本已禁止 `--load-extension` 命令行参数（自动化测试可使用 Edge/Chromium，或在 `chrome://extensions` 手动加载）。

1. Chrome 打开 `chrome://extensions/`（Edge 为 `edge://extensions/`）；
2. 右上角开启 **开发者模式**；
3. 点击 **加载已解压的扩展程序**，选择本目录 `extensions/promptflow-assistant`；
4. 安装后会自动打开配置页（也可右键扩展图标 →「选项」，或在扩展详情中点「扩展程序选项」）；
5. 填写：
   - **服务地址 Base URL**：例如 `https://ark.cn-beijing.volces.com/api/v3`（OpenAI 兼容 `/chat/completions`）；
   - **API Key**：仅保存在 `chrome.storage.local`；
   - **模型**：例如 `doubao-pro-32k` / `gpt-4o-mini`；
   - 不填 Key 也能用：助手自动回退到内置**本地规则解析**，仍可驱动工作台。
6. 点击扩展图标 → **🪄 吊起 AI 助手**，或直接点击网页右下角 🤖 悬浮球。

> 安装扩展前已经打开的标签没有 content script，Popup 会通过 `chrome.scripting` 动态注入；
> `chrome://`、Chrome 网上应用店等受限页面浏览器禁止注入，属正常安全限制。

## 三、在 Demo 页面体验完整联动（推荐验证路径）

```bash
npm run dev:assistant     # http://localhost:5185
```

打开 `http://localhost:5185`，页面本身已挂载完整 `PromptFlowWorkbench` 与助手；
在扩展 Popup 中点击「吊起 AI 助手」会再确保一个助手实例（同 key 配置共享）。
可尝试：

- 「把问题改成退款一直没到账，然后运行闭环」→ 自动改 query、跑 RunLoop，billing 分支与最终汇聚节点依次执行；
- 「把模型改成 doubao-pro-32k」→ 写入共享配置；
- 「切换到午夜主题 / 极光主题」→ 实时换肤；
- 「导出流程 JSON」→ 复制包含运行结果的完整图与契约；
- 「解释一下整条流程」→ 输出四层提示词工程架构说明。

页面通过 `window.__PROMPT_FLOW_WORKBENCH__` 暴露工作台实例，扩展 content script 会自动桥接；
没有该实例的普通网页上，助手以「配置 + 解释 + 动作记录」模式运行。

## 四、配置如何被三处共享

配置 schema 与 `@prompt-flow/assistant` 的 `AssistantConfig` 完全一致，存储 key 为：

```text
promptflow.assistant.config
```

- **Options 页**：表单读写 + 连接测试；
- **Popup**：只读摘要 + `chrome.storage.onChanged` 实时刷新；
- **页面助手**：`AssistantConfigStore` 监听 `chrome.storage.onChanged`，Popup/Options 修改即时同步。

## 五、消息协议

| 方向 | 类型 | 说明 |
| --- | --- | --- |
| Popup → Content | `PF_PING` | 探测注入与开合状态 |
| Popup → Content | `PF_TOGGLE_ASSISTANT` `{open?}` | 挂载/显隐助手 |
| Popup → SW | `PF_LAUNCH_ASSISTANT` | content 缺失时动态注入并吊起 |
| 助手页面 → SW | `PF_OPEN_OPTIONS` | 打开 Options 配置页 |
| Popup → Content | `PF_GET_STATUS` | 读取工作台运行状态 |

## 六、隐私

Key 与配置仅存于本机 `chrome.storage.local`；模型请求由浏览器直接发往用户填写的 Base URL，
扩展不包含任何统计/上报域名。`host_permissions: http(s)://*/*` 仅用于向普通网页注入悬浮 UI。
