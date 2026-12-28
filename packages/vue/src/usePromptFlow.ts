import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue';
import type { Node as XYNode, Edge as XYEdge } from '@xyflow/vue';
import {
  PromptFlowEngine,
  uid,
  validateConnection,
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
 * Vue 适配器（薄适配层）：
 * 持有 core 的 PromptFlowEngine，把 GraphStore 投影为 Vue 响应式节点/边，
 * 把 RunLoop 快照映射为响应式 runState。
 * 画布库（@xyflow/vue）只负责交互；语义变更一律经命令回写 core GraphStore。
 */
export function usePromptFlow(options: UsePromptFlowOptions) {
  const query = ref(options.query ?? '我的登录接口偶发 500，帮我排查一下');
  const engine = new PromptFlowEngine({
    plugins: options.plugins,
    graph: options.graph,
    contracts: options.contracts,
    inputProvider: () => ({ query: query.value, input: query.value }),
  });

  // 投影为 xyflow Vue 泛型兼容类型（core FlowNode.data 为开放结构，运行时完全兼容）
  const nodes = shallowRef<XYNode[]>(structuredClone(engine.graph.getSnapshot().nodes) as unknown as XYNode[]);
  const edges = shallowRef<XYEdge[]>(structuredClone(engine.graph.getSnapshot().edges) as unknown as XYEdge[]);
  const runState = reactive<RunSnapshot>({ ...engine.getSnapshot() });
  const selectedNodeId = ref<string | null>(null);

  const syncGraph = () => {
    const g = engine.graph.getSnapshot();
    nodes.value = g.nodes as unknown as XYNode[];
    edges.value = g.edges as unknown as XYEdge[];
  };
  const unsubGraph = engine.graph.subscribe(syncGraph);
  const unsubRun = engine.subscribe(() => Object.assign(runState, engine.getSnapshot()));

  // —— VueFlow v-model 同步：画布拖拽中间态经 applyNodeChanges 后提交到 core ——
  function onNodesChange(changes: any[]) {
    let mutated = false;
    const next = engine.graph.getSnapshot().nodes.map((n) => ({ ...n }));
    for (const c of changes) {
      if (c.type === 'position' && c.position) {
        const n = next.find((x) => x.id === c.id);
        if (n) { n.position = c.position; mutated = true; }
      } else if (c.type === 'remove') {
        engine.graph.removeNode(c.id);
        mutated = false;
      } else if (c.type === 'select') {
        if (c.selected) selectedNodeId.value = c.id;
      }
    }
    if (mutated) engine.graph.setGraph({ ...engine.graph.getSnapshot(), nodes: next });
  }
  function onEdgesChange(changes: any[]) {
    for (const c of changes) {
      if (c.type === 'remove') engine.graph.removeEdge(c.id);
    }
  }
  function onConnect(conn: any) {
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
  }

  function addNode(type: string, position?: { x: number; y: number }) {
    const n = engine.addNodeFromPalette(type, position);
    if (n) selectedNodeId.value = n.id;
  }
  function updateNodeData(id: string, patch: Record<string, unknown>) {
    engine.graph.updateNodeData(id, patch);
  }
  function selectNode(id: string | null) { selectedNodeId.value = id; }

  const selectedNode = computed<FlowNode | null>(
    () => engine.graph.getSnapshot().nodes.find((n) => n.id === selectedNodeId.value) ?? null,
  );

  async function startRun() {
    await engine.run({
      maxIterations: options.maxIterations ?? 48,
      tokenBudget: options.tokenBudget ?? 200000,
    });
  }
  function stopRun() { engine.stop(); }
  function resetRun() { engine.reset(); }

  onBeforeUnmount(() => { unsubGraph(); unsubRun(); engine.dispose(); });

  return {
    engine, query, nodes, edges, runState, selectedNodeId, selectedNode,
    onNodesChange, onEdgesChange, onConnect, addNode, updateNodeData, selectNode,
    startRun, stopRun, resetRun,
  };
}

export type UsePromptFlowReturn = ReturnType<typeof usePromptFlow>;
