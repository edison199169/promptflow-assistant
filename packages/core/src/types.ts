/**
 * @prompt-flow/core —— 框架无关的提示词流程内核类型
 * 一份内核，三种宿主（Vue / React / Vanilla）共享。
 */

export type Role = 'system' | 'user' | 'assistant' | 'tool';

/** 极简 JSON Schema 描述（仅保留流程编排需要的子集） */
export interface JsonSchema {
  type?: 'object' | 'string' | 'number' | 'boolean' | 'array';
  title?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  [key: string]: unknown;
}

export interface ModelRef {
  provider: string;
  name: string;
  params?: Record<string, unknown>;
}

export type ValidationResult =
  | { ok: true }
  | { ok: false; errors: string[] };

/**
 * PromptContract：把一段提示词变成可版本化、可校验、可回放的契约。
 * 每次保存生成新版本；RunLoop 执行记录固定引用 contractId@version。
 */
export interface PromptContract {
  id: string;
  version: string;
  title?: string;
  role: Role;
  template: string;
  inputSchema?: JsonSchema;
  outputSchema?: JsonSchema;
  model?: ModelRef;
  memory?: { strategy: 'full' | 'summary' | 'window'; windowSize?: number };
  retryPolicy?: { maxRetries: number; backoffMs?: number };
  timeoutMs?: number;
}

export type NodeKind = 'prompt' | 'tool' | 'router' | 'output';
export type ExecutionState = 'idle' | 'queued' | 'running' | 'success' | 'failed' | 'blocked' | 'stopped';

/** 节点 data：语义字段的唯一权威结构（画布库的 Node.data 必须符合它） */
export interface PromptNodeData {
  label: string;
  kind: NodeKind;
  contractId: string;
  contractVersion: string;
  /** 输入端口名 -> 上游 "nodeId.port" */
  inputBindings?: Record<string, string>;
  /** router 节点的分支条件 */
  routes?: RouteRule[];
  /** tool 节点引用的执行器名称 */
  toolName?: string;
  executionState?: ExecutionState;
  lastOutput?: unknown;
  lastError?: string;
  [key: string]: unknown;
}

export interface RouteRule {
  id: string;
  /** 输出字段路径，如 "intent" 或 "score" */
  field: string;
  op: 'eq' | 'neq' | 'contains' | 'gt' | 'lt' | 'exists' | 'default';
  value?: unknown;
  target: string;
  label?: string;
}

export interface FlowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: PromptNodeData;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
  data?: Record<string, unknown>;
}

export interface FlowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface PortDescriptor {
  id: string;
  label: string;
  schema?: JsonSchema;
}

export interface NodeTypeDefinition {
  type: string;
  kind: NodeKind;
  title: string;
  description?: string;
  icon?: string;
  defaultContract?: PromptContract;
  inputs: PortDescriptor[];
  outputs: PortDescriptor[];
  /** 该类型节点是否允许出现在画布上 */
  palette?: boolean;
}

export interface ExecContext {
  runId: string;
  nodeId: string;
  signal: { stopped: boolean };
  trace: TraceEntry[];
}

export interface RunResult {
  output: unknown;
  raw?: unknown;
  tokenUsage?: { prompt: number; completion: number; total: number };
}

export type Executor = (
  contract: PromptContract,
  input: Record<string, unknown>,
  ctx: ExecContext,
) => Promise<RunResult>;

export type Validator = (
  output: unknown,
  schema: JsonSchema | undefined,
  contract: PromptContract,
) => Promise<ValidationResult> | ValidationResult;

export interface TraceEntry {
  runId: string;
  nodeId: string;
  nodeLabel: string;
  contractRef: string;
  status: ExecutionState;
  input: unknown;
  output?: unknown;
  error?: string;
  attempts: number;
  tokenUsage?: RunResult['tokenUsage'];
  startedAt: number;
  finishedAt?: number;
  durationMs?: number;
}

export interface RunOptions {
  entryIds?: string[];
  maxIterations?: number;
  tokenBudget?: number;
}

export interface RunSnapshot {
  runId: string | null;
  status: 'idle' | 'running' | 'success' | 'failed' | 'stopped';
  activeNodeIds: string[];
  completedNodeIds: string[];
  failedNodeId: string | null;
  iteration: number;
  tokens: number;
  trace: TraceEntry[];
  startedAt: number | null;
  finishedAt: number | null;
  logs: LogLine[];
}

export interface LogLine {
  t: number;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

/** 框架相关的渲染器描述符，core 不解释其内容 */
export type RendererDescriptor =
  | { framework: 'vue'; component: unknown }
  | { framework: 'react'; component: unknown }
  | { framework: 'vanilla'; tag: string };

export interface ThemeTokens {
  [token: string]: string;
}

export interface PromptFlowPlugin {
  name: string;
  version?: string;
  setup: (registry: PluginRegistry) => void | (() => void);
}

export interface PluginRegistry {
  registerNodeType: (definition: NodeTypeDefinition) => void;
  registerExecutor: (kind: string, executor: Executor) => void;
  registerValidator: (kind: string, validator: Validator) => void;
  registerNodeRenderer: (type: string, renderer: RendererDescriptor) => void;
  registerTheme: (theme: ThemeTokens) => void;
  getNodeType: (type: string) => NodeTypeDefinition | undefined;
  listNodeTypes: () => NodeTypeDefinition[];
  getExecutor: (kind: string) => Executor | undefined;
  getValidator: (kind: string) => Validator | undefined;
  getRenderer: (type: string) => RendererDescriptor | undefined;
  getThemes: () => ThemeTokens[];
  listPlugins: () => PromptFlowPlugin[];
}
