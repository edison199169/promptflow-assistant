# @prompt-flow/core

PromptFlow 的框架无关内核：提示词流程契约（`PromptContract`）、流程图模型与 `GraphStore`、`RunLoop` 调度引擎、插件注册表与内置插件。

- 纯 TypeScript，零 UI / 框架依赖，可在浏览器与 Node 中运行。
- 节点即契约：模板、模型参数、输入输出 Schema、重试 / 跳过策略全部版本化。
- 连线即数据流与分支条件；引擎负责调度、重试、跳过未命中分支、Token 统计与完整 `executionTrace`。
- 五个注册口：节点类型、执行器、校验器、渲染器、主题，全部插件化。

## 安装

```bash
npm install @prompt-flow/core
```

## 快速开始

```ts
import { PromptFlowEngine, mockExecutorPlugin } from '@prompt-flow/core';

const engine = new PromptFlowEngine({
  graph, // PromptGraph：节点 + 连线 + 分支条件
  contracts, // PromptContract[]：每个节点的版本化提示词契约
  plugins: [mockExecutorPlugin], // 也可注入真实 LLM Executor
});

const snapshot = await engine.run({ query: '帮我排查一下登录接口偶发超时' });
console.log(snapshot.status, snapshot.totalTokens, snapshot.trace);
```

> 推荐直接使用 `@prompt-flow/vanilla` 的可视化工作台，或参考 `demos/` 中组装好的完整示例。

完整示例见仓库根目录的 `demos/`（Vue / React / Vanilla / Plugins）。

## 许可证

MIT
