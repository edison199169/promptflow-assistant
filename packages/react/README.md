# @prompt-flow/react

React bindings for [PromptFlow](https://github.com/edison199169/promptflow-assistant) — a framework-agnostic, plugin-based prompt-engineering & closed-loop workflow library.

It provides a `usePromptFlow` hook and a ready-made `FlowNodeCard` for [React Flow](https://reactflow.dev/) (`@xyflow/react`). The canvas library only handles interaction; every semantic change (connect / add / remove / data update) is written back through the core `GraphStore`, which stays the single source of truth.

## Install

```bash
npm install @prompt-flow/core @prompt-flow/react @xyflow/react react react-dom
```

`react`, `react-dom` and `@xyflow/react` are peer dependencies — you provide the versions that match your app.

## Usage

```tsx
import { useMemo } from 'react';
import { ReactFlow, type NodeTypes } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { usePromptFlow, FlowNodeCard } from '@prompt-flow/react';
import '@prompt-flow/react/styles.css';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';

export default function App() {
  const pf = usePromptFlow({
    plugins: sharedPlugins,
    graph: structuredClone(demoGraph),
    contracts: demoContracts,
  });

  const nodeTypes = useMemo<NodeTypes>(
    () => ({ prompt: FlowNodeCard, router: FlowNodeCard, tool: FlowNodeCard, output: FlowNodeCard }),
    [],
  );

  return (
    <>
      <ReactFlow
        nodes={pf.nodes as any}
        edges={pf.edges as any}
        nodeTypes={nodeTypes}
        onNodesChange={pf.onNodesChange}
        onEdgesChange={pf.onEdgesChange}
        onConnect={pf.onConnect}
        fitView
      />
      <button disabled={pf.runState.status === 'running'} onClick={() => void pf.startRun()}>
        ▶ 运行闭环
      </button>
    </>
  );
}
```

## API

### `usePromptFlow(options)`

Options: `{ plugins?, graph?, contracts?, query?, maxIterations?, tokenBudget? }`.

Returns the core `engine`, state (`query / setQuery`, `nodes / edges / runState / selectedNode`), selection helpers, React Flow event adapters (`onNodesChange / onEdgesChange / onConnect`), `addNode` and run controls (`startRun / stopRun / resetRun`).

### `FlowNodeCard`

A themed React Flow custom node rendering prompt / router / tool / output nodes with execution state and router ports. Register it for every node type you use.

## License

MIT
