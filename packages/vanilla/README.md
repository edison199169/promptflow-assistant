# @prompt-flow/vanilla

PromptFlow 的原生 TypeScript 工作台 UI，框架无关，可在任意页面 / 框架中一键挂载，也提供 `<prompt-flow-workbench>` Web Component。

- 零框架运行时依赖（仅依赖 `@prompt-flow/core`）。
- 内置可视化流程画布、节点配置、契约编辑、运行闭环、Trace 与 Token 统计。
- 暴露命令式桥接 API（`setQuery` / `applyConfig` / `addNode` / `loadTemplate` / `runSummary` 等），便于 AI 助手或外部系统调用。

## 安装

```bash
npm install @prompt-flow/vanilla
```

## 快速开始

```ts
import { createPromptFlow } from '@prompt-flow/vanilla';
import '@prompt-flow/vanilla/styles.css';

const workbench = createPromptFlow('#app', {
  /* WorkbenchOptions */
});

workbench.setQuery('退款一直没到账');
await workbench.run();
console.log(workbench.runSummary());
```

### Web Component

```ts
import { definePromptFlowElement } from '@prompt-flow/vanilla';
import '@prompt-flow/vanilla/styles.css';

definePromptFlowElement();
```

```html
<prompt-flow-workbench></prompt-flow-workbench>
```

## 许可证

MIT
