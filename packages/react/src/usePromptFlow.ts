import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PromptFlowEngine,
  uid,
  validateConnection,
  type FlowEdge,
  type FlowNode,
  type PromptContract,
  type PromptFlowPlugin,
  type RunSnapshot,
  type FlowGraph,
} from '@prompt-flow/core';

export interface UsePromptFlowOptions {
  plugins?: PromptFlowPlugin[];
  graph?: FlowGraph;
  contracts?: PromptContract[];
  query?: string;
  maxIterations?: number;
  tokenBudget?: number;
}

/**
 * React 适配器（薄适配层）：
 * useNodesState/useEdgesState 的等价实现由 core GraphStore 单一权威驱动；
 * RunLoop 快照通过订阅映射为 React state。
 */
export function usePromptFlow(options: UsePromptFlowOptions) {
  const [query, setQuery] = useState(options.query ?? '我的登录接口偶发 500，帮我排查一下');
  const queryRef = useRef(query);
  queryRef.current = query;

  const engine = useMemo(
    () =>
      new PromptFlowEngine({
        plugins: options.plugins,
        graph: options.graph,
        contracts: options.contracts,
        inputProvider: () => ({ query: queryRef.current, input: queryRef.current }),
      }),
    // 引擎仅在挂载时创建一次；plugins/graph/contracts 取初始值。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [nodes, setNodes] = useState<FlowNode[]>(() => structuredClone(engine.graph.getSnapshot().nodes));
  const [edges, setEdges] = useState<FlowEdge[]>(() => structuredClone(engine.graph.getSnapshot().edges));
  const [runState, setRunState] = useState<RunSnapshot>(() => engine.getSnapshot());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    const u1 = engine.graph.subscribe(() => {
      const g = engine.graph.getSnapshot();
      setNodes(g.nodes);
      setEdges(g.edges);
    });
    const u2 = engine.subscribe(() => setRunState({ ...engine.getSnapshot() }));
    return () => { u1(); u2(); engine.dispose(); };
  }, [engine]);

  // React Flow 受控变更：拖拽/选择等高频中间态写回 core（语义变更唯一通道）
  const onNodesChange = (changes: any[]) => {
    for (const c of changes) {
      if (c.type === 'position' && c.position) {
        engine.graph.updateNode(c.id, { position: c.position });
      } else if (c.type === 'remove') {
        engine.graph.removeNode(c.id);
      } else if (c.type === 'select' && c.selected) {
        setSelectedNodeId(c.id);
      }
    }
  };
  const onEdgesChange = (changes: any[]) => {
    for (const c of changes) if (c.type === 'remove') engine.graph.removeEdge(c.id);
  };
  const onConnect = (conn: any) => {
    const check = validateConnection(
      engine.graph.getSnapshot(),
      new Map(engine.registry.listNodeTypes().map((d) => [d.type, d])),
      conn,
    );
    if (!check.ok) {
      window.dispatchEvent(new CustomEvent('pf-toast', { detail: check.reason }));
      return;
    }
    engine.graph.addEdge({
      id: uid('e'),
      source: conn.source,
      target: conn.target,
      sourceHandle: conn.sourceHandle ?? 'out',
      targetHandle: conn.targetHandle ?? 'in',
      label: conn.sourceHandle && conn.sourceHandle !== 'out' ? conn.sourceHandle : undefined,
    });
  };

  const addNode = (type: string, position?: { x: number; y: number }) => {
    const n = engine.addNodeFromPalette(type, position);
    if (n) setSelectedNodeId(n.id);
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;

  const startRun = () =>
    engine.run({
      maxIterations: options.maxIterations ?? 48,
      tokenBudget: options.tokenBudget ?? 200000,
    });

  return {
    engine, query, setQuery,
    nodes, edges, runState, selectedNodeId, setSelectedNodeId, selectedNode,
    onNodesChange, onEdgesChange, onConnect, addNode,
    startRun, stopRun: () => engine.stop(), resetRun: () => engine.reset(),
  };
}

export type UsePromptFlowReturn = ReturnType<typeof usePromptFlow>;
