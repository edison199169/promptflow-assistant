import type { FlowEdge, FlowGraph, FlowNode, NodeTypeDefinition } from './types';

let seq = 0;
export const uid = (prefix = 'n'): string =>
  `${prefix}_${Date.now().toString(36)}_${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export class GraphStore {
  private graph: FlowGraph;
  private listeners = new Set<() => void>();

  constructor(initial?: FlowGraph) {
    this.graph = initial
      ? structuredClone(initial)
      : { nodes: [], edges: [] };
  }

  getSnapshot = (): FlowGraph => this.graph;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  setGraph(next: FlowGraph) {
    this.graph = next;
    this.emit();
  }

  updateNode(id: string, patch: Partial<FlowNode> | ((n: FlowNode) => Partial<FlowNode>)) {
    this.graph = {
      ...this.graph,
      nodes: this.graph.nodes.map((n) => {
        if (n.id !== id) return n;
        const p = typeof patch === 'function' ? patch(n) : patch;
        return { ...n, ...p, data: { ...n.data, ...(p.data ?? {}) } };
      }),
    };
    this.emit();
  }

  updateNodeData(id: string, dataPatch: Partial<FlowNode['data']>) {
    this.updateNode(id, (n) => ({ data: { ...n.data, ...dataPatch } }));
  }

  addNode(node: FlowNode) {
    this.graph = { ...this.graph, nodes: [...this.graph.nodes, node] };
    this.emit();
  }

  removeNode(id: string) {
    this.graph = {
      nodes: this.graph.nodes.filter((n) => n.id !== id),
      edges: this.graph.edges.filter((e) => e.source !== id && e.target !== id),
    };
    this.emit();
  }

  addEdge(edge: FlowEdge): boolean {
    if (this.graph.edges.some((e) => e.source === edge.source && e.target === edge.target && e.sourceHandle === edge.sourceHandle && e.targetHandle === edge.targetHandle)) {
      return false;
    }
    this.graph = { ...this.graph, edges: [...this.graph.edges, edge] };
    this.emit();
    return true;
  }

  removeEdge(id: string) {
    this.graph = { ...this.graph, edges: this.graph.edges.filter((e) => e.id !== id) };
    this.emit();
  }

  /** 由目标节点的 targetHandle 解析它绑定的上游输出 "nodeId.port" */
  incomingFor(nodeId: string): Array<{ edge: FlowEdge; upstream: FlowNode | undefined; port: string }> {
    return this.graph.edges
      .filter((e) => e.target === nodeId)
      .map((edge) => ({
        edge,
        upstream: this.graph.nodes.find((n) => n.id === edge.source),
        port: edge.sourceHandle || 'out',
      }));
  }
}

/** 连接合法性：同节点禁止自环；outputSchema 与 inputSchema 类型兼容；禁止环 */
export function validateConnection(
  graph: FlowGraph,
  defs: Map<string, NodeTypeDefinition>,
  conn: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null },
): { ok: boolean; reason?: string } {
  if (conn.source === conn.target) return { ok: false, reason: '不能连接节点自身' };

  const sourceNode = graph.nodes.find((n) => n.id === conn.source);
  const targetNode = graph.nodes.find((n) => n.id === conn.target);
  if (!sourceNode || !targetNode) return { ok: false, reason: '节点不存在' };

  const sDef = defs.get(sourceNode.type);
  const tDef = defs.get(targetNode.type);
  const outPort = sDef?.outputs.find((p) => p.id === (conn.sourceHandle || 'out'));
  const inPort = tDef?.inputs.find((p) => p.id === (conn.targetHandle || 'in'));

  if (outPort?.schema && inPort?.schema?.type && outPort.schema.type !== inPort.schema.type) {
    // object 对 object 放行（契约可自定义字段），基础类型严格匹配
    if (inPort.schema.type !== 'object') {
      return { ok: false, reason: `端口类型不兼容：${outPort.schema.type} → ${inPort.schema.type}` };
    }
  }

  // 环检测：从 target 沿出边可达 source 则会形成环
  const adjacency = new Map<string, string[]>();
  graph.edges.forEach((e) => {
    adjacency.set(e.source, [...(adjacency.get(e.source) ?? []), e.target]);
  });
  const stack = [conn.target];
  const seen = new Set<string>();
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === conn.source) return { ok: false, reason: '不允许形成环路，流程需保持 DAG 闭环回路由 RunLoop 重试承担' };
    if (seen.has(cur)) continue;
    seen.add(cur);
    (adjacency.get(cur) ?? []).forEach((n) => stack.push(n));
  }
  return { ok: true };
}
