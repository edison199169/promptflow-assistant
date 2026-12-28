# PromptFlow · 提示词流程闭环工程库

> 自定义提示词工程 → 版本化契约 → 可视化 Flow 编排 → RunLoop 状态机闭环 → 插件化扩展。
> **一份框架无关内核（`@prompt-flow/core`），四种可运行交付：Vue、React、Vanilla（框架无关）、Plugins（插件化配置实验室）。**

PromptFlow 把「喂给 AI 的自定义提示词路线」沉淀为一张**可编辑、可校验、可执行、可回放**的流程图：
每个节点绑定版本化的 `PromptContract`（模板 / 模型参数 / 输入输出 Schema / 重试策略），
节点之间的连线就是数据流与分支条件；内置 `RunLoop` 负责调度、重试、跳过未命中分支、
Token 统计与完整 `executionTrace`，并通过五个注册口把节点类型、执行器、校验器、渲染器、主题全部插件化。

---

## ✨ 核心特性

- **框架无关内核**：纯 TypeScript，零 UI 依赖。GraphStore 是图数据的**唯一权威**，Vue Flow / React Flow / 自研 SVG 画布都只是手势与渲染层。
- **PromptContract 版本化契约**：`id@version` 绑定到节点，模板变量 `{{input.query}}`、JSON Schema 输入输出校验、模型引用、记忆与重试策略全部声明式。
- **Flow 闭环编排**：`prompt / router / tool / output` 四类语义节点 + 多端口分支（eq / neq / contains / gt / lt / exists / default），支持汇聚节点多入边数组收集。
- **RunLoop 状态机**：`idle → queued → running → success / failed / blocked / stopped`，带迭代上限、Token 预算、失败重试、停止信号、分支跳过与结构化日志。
- **五个插件注册口**：`registerNodeType` / `registerExecutor` / `registerValidator` / `registerNodeRenderer` / `registerTheme`，插件就是普通对象，三端共享同一份清单。
- **统一现代设计系统**：深色玻璃拟态三栏 AI 工作台（顶栏 + 节点库 + 画布 + 检查器 + 运行面板），`--pf-*` 设计令牌，主题插件可实时换肤。
- **四端 Demo 全部实测通过**：技术支持分支完整闭环 5/7 节点、5 次调度、885 tokens，无 console error。

```mermaid
flowchart LR
  Q[用户问题 query] --> C[意图分类器<br/>classifier@1.2.0]
  C --> R{意图路由<br/>router}
  R -->|intent eq technical| K[知识库检索<br/>tool]
  R -->|intent eq billing| B[计费顾问]
  R -->|default| G[通用助手]
  K --> T[技术支持专家<br/>tech-answerer@2.0.1]
  T --> F[最终答案 output]
  B --> F
  G --> F
```

---

## 🚀 快速开始

要求 Node.js ≥ 18（开发环境为 Node 22 + npm 10）。

```bash
npm install

# 四个 Demo 任选其一（同时启动多个会分别占用 5181-5184）
npm run dev:vue       # http://localhost:5181  Vue 3 + @xyflow/vue
npm run dev:react     # http://localhost:5182  React 18 + @xyflow/react
npm run dev:vanilla   # http://localhost:5183  框架无关 TS + 自研 SVG/DOM 画布
npm run dev:plugins   # http://localhost:5184  插件化配置实验室（勾选插件 → 重建内核）

# 一次性构建全部四端（输出到各 demos/*/dist）
npm run build:all

# 全量严格类型检查（tsc + vue-tsc，覆盖 Vue SFC）
npm run typecheck

# Vue / React 绑定包单元测试（Vitest + jsdom + @vue/test-utils + Testing Library）
npm test
npm run typecheck:tests   # 额外对 *.spec/*.test 做类型检查

# 也可单独构建 / 预览
npm run build:vue && npm run preview:vue   # preview 默认 :4173（React 4174 / Vanilla 4175 / Plugins 4176）
```

打开任意 Demo 后点击右上角 **「▶ 运行闭环」**，即可看到：分类 → 路由命中 `knowledge` →
知识库检索 → 技术专家作答 → 最终答案汇聚的完整执行过程，右侧检查器可查看契约、节点输入输出与执行轨迹。

### 🤖 AI 助手与 Chrome 扩展

```bash
npm run dev:assistant      # http://localhost:5185  工作台 + 可对话 AI 助手
npm run build:extension    # 构建 MV3 扩展运行时到 extensions/.../vendor
```

- AI 助手支持在面板或扩展 Options 页配置 **自定义提示词工程路线（系统提示词）**、模型、Base URL 与 API Key；自然语言被解析为白名单动作来驱动工作台（改问题、运行闭环、切主题/模型、加载模板、导出 JSON 等）。
- Chrome MV3 扩展位于 [`extensions/promptflow-assistant`](./extensions/promptflow-assistant)，提供 Popup、完整配置页、内容脚本注入与 DOM 兜底宿主；加载前需先执行 `npm run build:extension`，或直接从 [GitHub Releases](https://github.com/edison199169/promptflow-assistant/releases) 下载打包好的 ZIP。

### 📦 npm 包

| 包 | 说明 |
| --- | --- |
| `@prompt-flow/core` | 框架无关内核：契约、流程图、RunLoop 引擎、插件注册表 |
| `@prompt-flow/vanilla` | 原生 TS 工作台 UI + Web Component |
| `@prompt-flow/assistant` | AI 助手（提示词配置 / 意图解析 / 悬浮聊天 UI / 工作台桥接） |
| `@prompt-flow/vue` | Vue 3 绑定：`usePromptFlow` 组合式函数 + `FlowNodeCard`（基于 Vue Flow，peer 依赖 `vue` / `@xyflow/vue`） |
| `@prompt-flow/react` | React 绑定：`usePromptFlow` Hook + `FlowNodeCard`（基于 React Flow，peer 依赖 `react` / `@xyflow/react`） |

```bash
npm i @prompt-flow/core @prompt-flow/vanilla @prompt-flow/assistant
# 或按框架选择绑定层（宿主需自行安装 vue / @xyflow/vue 或 react / @xyflow/react）
npm i @prompt-flow/core @prompt-flow/vue vue @xyflow/vue
npm i @prompt-flow/core @prompt-flow/react react react-dom @xyflow/react

npm run build:libs     # 输出各 packages/*/dist（ESM + .d.ts + CSS）
npm run publish:npm    # 本地按依赖顺序发布（需先 npm login，且拥有 @prompt-flow scope）
```

### 🔁 CI / 发布（GitHub Actions）

- **CI**（`.github/workflows/ci.yml`）：push / PR 到 `main` 时执行 `npm ci` → `typecheck` → `build:all`（含库、五个 Demo、扩展）→ 扩展校验 → 上传扩展 ZIP 工件。
- **Release**（`.github/workflows/release.yml`）：推送 `v*` 标签时自动构建、创建 GitHub Release 并附带扩展 ZIP，同时按 `core → vanilla → assistant → vue → react` 顺序发布五个包到 npm。
- npm 自动发布需要在仓库 **Settings → Secrets and variables → Actions** 配置 `NPM_TOKEN`（具备发布权限的 Automation Token）。
- 发布示例：

```bash
git tag v1.0.0
git push origin v1.0.0
```

> 仓库按要求**不包含 `article/` 目录**（公众号文章与配图仅保留在本地）。

---

## 📦 仓库结构

```text
.
├── packages/
│   ├── core/                     # @prompt-flow/core —— 框架无关无头内核
│   │   └── src/
│   │       ├── types.ts          # PromptContract / FlowGraph / Plugin 等全部类型
│   │       ├── graph.ts          # GraphStore：图数据唯一权威 + 校验
│   │       ├── contracts.ts      # ContractStore、模板渲染、JSON Schema 校验、版本号
│   │       ├── registry.ts       # Registry：五个插件注册口
│   │       ├── engine.ts         # PromptFlowEngine + RunLoop 调度状态机
│   │       └── plugins/builtin.ts# 内置节点类型 + mock/openai/anthropic 执行器
│   └── vanilla/                  # @prompt-flow/vanilla —— 框架无关工作台
│       └── src/
│           ├── workbench.ts      # PromptFlowWorkbench 类（自研 SVG 画布 / Inspector / RunPanel）
│           ├── styles.css         # --pf-* 设计令牌 + 全套玻璃拟态样式（三端共享）
│           └── index.ts          # createPromptFlow() + <prompt-flow-workbench> Custom Element
├── shared/                       # @prompt-flow/shared —— Demo 共享资产
│   └── src/
│       ├── contracts.ts          # 4 份版本化示例契约（classifier / tech / billing / general）
│       ├── demo-graph.ts         # 7 节点 8 连线演示图（含 router 三分支与汇聚）
│       └── plugins.ts            # 基线插件清单（builtin + mock + loop-guard + trace）
└── demos/
    ├── vue/                      # Vue 3 + @xyflow/vue 适配 Demo
    ├── react/                    # React 18 + @xyflow/react 适配 Demo
    ├── vanilla/                  # 直接挂载 PromptFlowWorkbench 的框架无关 Demo
    └── plugins/                  # 插件化配置实验室：勾选/取消插件并销毁重建工作台
```

各 Demo 的 Vite 配置通过 alias 直接引用 `packages/*/src` 与 `shared/src` 的 **TS 源码**，
因此无需预先构建内核，HMR 会覆盖内核改动；生产构建同样直接打包源码。

---

## 🧠 架构与数据流

### 分层铁律

```text
┌─────────────────────────── 视图层（可替换） ───────────────────────────┐
│  Vue Flow 适配      React Flow 适配       Vanilla 自研画布 / WebComponent │
│  demos/vue          demos/react          packages/vanilla                │
└───────────────┬──────────────────┬──────────────────────┬─────────────┘
                │  只做手势/渲染     │                      │
                ▼                  ▼                      ▼
┌────────────────────────── @prompt-flow/core ───────────────────────────┐
│  PromptFlowEngine（门面）                                                │
│   ├─ GraphStore      图数据唯一权威：addNode/addEdge/remove/move/订阅     │
│   ├─ ContractStore   PromptContract 版本库                               │
│   ├─ Registry        节点类型 / Executor / Validator / Renderer / Theme  │
│   └─ RunLoop         调度、合并输入、重试、分支跳过、trace、tokens、stop    │
└─────────────────────────────────────────────────────────────────────────┘
```

- **图的唯一权威是 `engine.graph`（GraphStore）**。xyflow 等库只负责把拖拽/连线手势转成对 GraphStore 的命令，再由订阅驱动视图刷新；不允许在组件 state 里私藏图数据。
- **RunLoop 只写节点的 `executionState / lastOutput / lastError` 与 `snapshot.trace / logs`**，不修改拓扑。
- **契约与图分离**：节点只存 `contractId + contractVersion`，提示词正文、模型、Schema 都在 `ContractStore` 中版本化，保存即生成新版本。

### 一次 RunLoop 如何组装节点输入

`engine.run()` 从无入边的起始节点开始，按拓扑 + 分支选择调度。每个节点的输入由三层合并而成（后者覆盖前者同名键）：

1. `runContext`：run 启动时对所有起始节点调用 `inputProvider` 得到的初始字段（如 `query`），对全 run 可见；
2. `ports`：按 `targetHandle` 收集的上游端口值，同一端口有多条入边时收集为**数组**（汇聚节点需要）；
3. `ctx`：上游输出对象的字段提升（跳过 `input` 自引用命名空间）。

最后生成不含自引用的 `input` 命名空间，供模板使用：

```text
{{input.query}}  →  用户原始问题（贯穿分类 → 路由 → 检索 → 专家答案）
{{input.intent}} →  分类器输出
{{input.hits}}   →  知识库结果数组，渲染为编号可读列表
```

router 节点是**纯规则执行**：不再调用 LLM 重新分类，只读取上游字段匹配 `routes`；
命中的出边入队，**未命中分支的目标节点显式标记为 skipped/idle**，因此汇聚节点不会等待永不执行的前驱。

### 状态机与可观测性

- 节点状态：`idle / queued / running / success / failed / blocked / stopped`
- Run 快照：`status / activeNodeIds / completedNodeIds / iteration / tokens / trace[] / logs[]`，通过 `engine.subscribe()` 推送。
- 每条 `TraceEntry` 固定记录 `contractRef（id@version）、attempts、input、output、error、tokenUsage、durationMs`，支持执行轨迹面板与事后回放。

---

## 🧩 插件体系（五个注册口）

插件就是一个实现了 `setup(registry)` 的普通对象，**不依赖任何 UI 框架**，同一份插件清单可被四端加载。
完整可运行示例见 [plugin-samples.ts](./demos/plugins/src/plugin-samples.ts)。

```ts
import type { PromptFlowPlugin, Executor, Validator } from '@prompt-flow/core';

// 1) registerExecutor —— 新增/覆盖模型 Provider（真实接入 LLM 的位置）
export const echoExecutorPlugin: PromptFlowPlugin = {
  name: 'echo-executor',
  version: '1.0.0',
  setup(registry) {
    const echo: Executor = async (contract, input, ctx) => ({
      output: { answer: `已收到：${String(input.query ?? '')}`, confidence: 1 },
      tokenUsage: { prompt: 64, completion: 48, total: 112 },
    });
    registry.registerExecutor('echo', echo);
  },
};

// 2) registerValidator —— 输出契约校验，失败会触发 RunLoop 重试
export const answerValidatorPlugin: PromptFlowPlugin = {
  name: 'answer-required',
  setup(registry) {
    const v: Validator = (output, _schema, contract) => {
      const props = contract.outputSchema?.properties;
      if (!props || !('answer' in props)) return { ok: true }; // 只约束答案类契约
      const answer = (output as { answer?: unknown })?.answer;
      return typeof answer === 'string' && answer.trim()
        ? { ok: true }
        : { ok: false, errors: ['answer 必须是非空字符串'] };
    };
    // 包装内置 json-schema 口：先基础 Schema 校验，再跑插件增强规则
    registry.registerValidator('json-schema', async (out, schema, contract) => {
      const base = validateJsonSchema(out, schema);
      return base.ok ? v(out, schema, contract) : base;
    });
  },
};

// 3) registerNodeType —— 新增语义节点（节点库 + 默认契约 + 端口 + 执行器一体化）
export const approvalNodePlugin: PromptFlowPlugin = {
  name: 'approval-node',
  setup(registry) {
    registry.registerNodeType({
      type: 'approval',
      kind: 'prompt',
      title: '人工审核',
      icon: 'check',
      inputs: [{ id: 'in', label: '入' }],
      outputs: [{ id: 'out', label: '出' }],
      defaultContract: {
        id: 'approval-gate', version: '1.0.0', role: 'assistant',
        template: '审核：{{input.answer}}',
        model: { provider: 'approval', name: 'human' },
        maxRetries: 0,
      } as PromptContract,
    });
    registry.registerExecutor('approval', async (contract, input) => ({
      output: { approved: true, reviewer: 'demo-reviewer', ...input },
    }));
  },
};

// 4) registerTheme —— 注入 --pf-* 设计令牌（宿主决定如何应用到 DOM）
export const auroraThemePlugin: PromptFlowPlugin = {
  name: 'aurora-theme',
  setup(registry) {
    registry.registerTheme({ '--pf-accent': '#34e0a1', '--pf-accent-2': '#5ad1ff' });
  },
};

// 5) registerNodeRenderer —— 注册框架专属渲染描述符（core 不解释内容）
registry.registerNodeRenderer('approval', { framework: 'react', component: ApprovalCard });
```

在引擎中装配：

```ts
import { PromptFlowEngine } from '@prompt-flow/core';
import { builtinNodeTypesPlugin, mockExecutorPlugin } from '@prompt-flow/core';

const engine = new PromptFlowEngine({
  plugins: [builtinNodeTypesPlugin, mockExecutorPlugin, echoExecutorPlugin],
  graph: demoGraph,
  contracts: demoContracts,
  inputProvider: () => ({ query: queryInput.value }),
});

await engine.run({ maxIterations: 48, tokenBudget: 200_000 });
console.log(engine.getSnapshot().status, engine.getSnapshot().trace);
```

> **插件去重**：`registry.use(plugin)` 按 `name` 去重；主题只负责存放 token 数组，
> 由宿主（如 `PromptFlowWorkbench` 构造函数）遍历 `engine.registry.getThemes()` 写入
> `root.style.setProperty(token, value)`。Vue/React 自研外壳可照此在 `onEngine` 钩子里应用。

### 接入真实 LLM

所有 `openai / anthropic` Provider 当前都映射到**确定性 mockExecutor**（无需 API Key 即可跑通闭环）。
生产接入只需用真实 HTTP Executor 覆盖同名注册口：

```ts
registry.registerExecutor('openai', async (contract, input) => {
  const res = await fetch('https://api.openai.com/v1/chat/completions', { /* ... */ });
  const json = await res.json();
  return {
    output: JSON.parse(json.choices[0].message.content),
    raw: json,
    tokenUsage: { prompt: json.usage.prompt_tokens, completion: json.usage.completion_tokens, total: json.usage.total_tokens },
  };
});
```

---

## 🖥️ 三种宿主接入方式

### 1. Vanilla / 任意页面（含 Web Component）

```ts
import { createPromptFlow } from '@prompt-flow/vanilla';
import '@prompt-flow/vanilla/styles.css';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';

const workbench = createPromptFlow('#app', {
  graph: structuredClone(demoGraph),
  contracts: demoContracts,
  plugins: sharedPlugins,
  // compact: true, // 嵌入外部控制台时隐藏自带节点库/副标题
  onEngine: (engine) => { /* 可在此注册主题/执行器等 */ },
});
```

或使用 Custom Element（Light DOM）：

```html
<script type="module">
  import { definePromptFlowElement } from '@prompt-flow/vanilla';
  definePromptFlowElement();
</script>
<prompt-flow-workbench></prompt-flow-workbench>
```

### 2. Vue 3

参考 [demos/vue/src/usePromptFlow.ts](./demos/vue/src/usePromptFlow.ts)：
`engine.graph.subscribe` → 映射为响应式 `nodes/edges`；`engine.subscribe` → `runState`；
`@xyflow/vue` 的 `onConnect` 经 `validateConnection` 校验后调用 `engine.graph.addEdge(...)`。
节点卡片使用共享的 `.pf-node` 样式 + `@xyflow/vue` 的 `Handle`。

### 3. React 18

参考 [demos/react/src/usePromptFlow.ts](./demos/react/src/usePromptFlow.ts) 与 [App.tsx](./demos/react/src/App.tsx)：
同样的订阅桥接，React Flow 受控 `nodes/edges` 由 GraphStore 单一权威驱动。

> **xyflow 样式注意**：共享 `.pf-node { position:absolute }` 是为 Vanilla 自研画布准备的；
> 在 React/Vue Flow 中必须用宿主主题覆盖为 `.react-flow__node .pf-node { position:relative; width:100% }`
> （见 [react-theme.css](./demos/react/src/react-theme.css) 与 [vue-theme.css](./demos/vue/src/vue-theme.css)），
> 否则节点包装层高度坍缩为 0、Handle 无法测量，边会被 xyflow 静默丢弃。

---

## 🧪 验证情况

- 单元测试：`npm test` 运行 Vitest（jsdom），覆盖 `@prompt-flow/vue` 与 `@prompt-flow/react` 两个绑定包共 **25 个用例**——
  hook/composable 的状态投影、节点/边变更回写 core、选择、连接校验（含自环拒绝与 `pf-toast`）、增删节点、运行/重置/卸载销毁，
  以及 `FlowNodeCard` 的 router/tool/output/prompt 渲染、端口数量与执行态样式；`npm run typecheck:tests` 对测试本身做严格类型检查，0 错误。
- `npm run build:all`：Vue 46 模块 / React 74 / Vanilla 18 / Plugins 19，**四端构建全部成功**。
- 严格类型检查：`npm run typecheck`（根 [tsconfig.check.json](./tsconfig.check.json) + [tsconfig.vue-check.json](./tsconfig.vue-check.json)），
  `tsc --strict` 覆盖 core / vanilla / shared / plugins / vanilla / React 入口，`vue-tsc` 覆盖全部 Vue SFC，**0 错误**。
- 生产产物验证：`npm run build:vue && npm run preview:vue` 后 `:4173` 实测 7 节点 / 8 边、闭环 `5/7 · 5 · 885`、无 pageerror。
- 浏览器实测（Chromium + Playwright）：
  - Vue `:5181`、React `:5182`、Vanilla `:5183`、Plugins `:5184` 四端均渲染 7 节点 / 8 连线（含分支标签）。
  - 四端点击「运行闭环」均得到 `闭环完成 · 5/7 节点 · 5 调度 · 885 tokens`，日志依次为
    「跳过通用助手 → 路由命中 knowledge → 知识库检索 → 技术支持专家 → 最终答案 → RunLoop success」。
  - 插件实验室实测：取消「极光主题」后 `--pf-accent` 由 `#34e0a1` 回落为 `#7c8cff`；
    取消「审核节点」并重挂后节点库中 approval 消失；「全选插件」恢复 8 插件与主题。
  - 全程无 `pageerror` / console error。

---

## 🧷 当前边界（有意简化）

- 图校验禁止成环；所谓「闭环」由**分支汇聚 + 重试 + 状态机 + trace 回放**承担，而非图拓扑环。
- `memory.strategy` 目前是契约元数据，尚未在 RunLoop 中做真实历史裁剪。
- 路由的 `re-plan` 回退到上游节点未实现；未命中分支按 skip 处理。
- 内置 Provider 均为确定性 mock；真实模型请用 `registerExecutor` 覆盖（见上）。
- Demo 由 Vite/esbuild 转译（不做构建期类型检查）；根目录提供 `npm run typecheck` 做全量 `tsc --strict` + `vue-tsc` 校验，配置见 `tsconfig.check.json` / `tsconfig.vue-check.json`。

---

## 🗺️ 后续可扩展方向

- 把 `executionTrace` 接成可视化「时间旅行」回放与单步调试；
- 真实 LLM Executor 包（OpenAI / Anthropic / 火山方舟）与流式 token；
- 契约 Diff / 版本迁移 UI 与导入导出 JSON 的工程文件；
- 子流程节点（把一张 FlowGraph 注册为另一个图的节点）与并行分支；
- `@prompt-flow/vue`、`@prompt-flow/react` 已提供 `usePromptFlow` 与 `FlowNodeCard` 绑定层，后续可补充 Inspector/RunPanel 等开箱组件与更多主题。

---

## 📄 License

MIT
