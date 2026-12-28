# @prompt-flow/vue

Vue 3 bindings for [PromptFlow](https://github.com/edison199169/promptflow-assistant) — a framework-agnostic, plugin-based prompt-engineering & closed-loop workflow library.

It provides a reactive `usePromptFlow` composable and a ready-made `FlowNodeCard` for [Vue Flow](https://vueflow.dev/) (`@xyflow/vue`). The canvas library only handles interaction; every semantic change (connect / add / remove / data update) is written back through the core `GraphStore`, which stays the single source of truth.

## Install

```bash
npm install @prompt-flow/core @prompt-flow/vue @xyflow/vue vue
```

`vue` and `@xyflow/vue` are peer dependencies — you provide the versions that match your app.

## Usage

```vue
<script setup lang="ts">
import { VueFlow } from '@xyflow/vue';
import '@xyflow/vue/dist/style.css';
import { usePromptFlow, FlowNodeCard } from '@prompt-flow/vue';
import '@prompt-flow/vue/styles.css';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';

const {
  nodes, edges, runState, selectedNode,
  onNodesChange, onEdgesChange, onConnect, addNode,
  startRun, stopRun, resetRun,
} = usePromptFlow({
  plugins: sharedPlugins,
  graph: structuredClone(demoGraph),
  contracts: demoContracts,
});

const nodeTypes = { prompt: FlowNodeCard, router: FlowNodeCard, tool: FlowNodeCard, output: FlowNodeCard };
</script>

<template>
  <VueFlow
    :nodes="nodes"
    :edges="edges"
    :node-types="nodeTypes"
    @nodes-change="onNodesChange"
    @edges-change="onEdgesChange"
    @connect="onConnect"
  />
  <button :disabled="runState.status === 'running'" @click="startRun">▶ 运行闭环</button>
</template>
```

## API

### `usePromptFlow(options)`

Options: `{ plugins?, graph?, contracts?, query?, maxIterations?, tokenBudget? }`.

Returns the core `engine`, reactive `query / nodes / edges / runState / selectedNode`, Vue Flow event adapters (`onNodesChange / onEdgesChange / onConnect`), commands (`addNode / updateNodeData / selectNode`) and run controls (`startRun / stopRun / resetRun`).

### `FlowNodeCard`

A themed Vue Flow custom node rendering prompt / router / tool / output nodes with execution state and router ports. Register it for every node type you use.

## License

MIT
