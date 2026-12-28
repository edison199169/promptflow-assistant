import { renderTemplate, validateJsonSchema, CONTRACT_KEY } from './contracts';
import { GraphStore, uid } from './graph';
import { Registry } from './registry';
import type {
  ExecContext,
  Executor,
  FlowEdge,
  FlowGraph,
  FlowNode,
  LogLine,
  PromptContract,
  PromptFlowPlugin,
  RouteRule,
  RunOptions,
  RunResult,
  RunSnapshot,
  TraceEntry,
} from './types';

type Listener = () => void;

export class ContractStore {
  private map = new Map<string, PromptContract>();
  constructor(contracts: PromptContract[] = []) {
    contracts.forEach((c) => this.add(c));
  }
  add(c: PromptContract) {
    this.map.set(CONTRACT_KEY(c.id, c.version), c);
    this.map.set(c.id, c); // 最新版别名
  }
  get(id: string, version?: string): PromptContract | undefined {
    if (version && version !== 'latest') {
      return this.map.get(CONTRACT_KEY(id, version)) ?? this.map.get(id);
    }
    return this.map.get(id);
  }
  list(): PromptContract[] {
    return [...new Set([...this.map.values()])].filter((c, i, arr) => arr.findIndex((x) => x.id === c.id && x.version === c.version) === i);
  }
}

const idleSnapshot = (): RunSnapshot => ({
  runId: null,
  status: 'idle',
  activeNodeIds: [],
  completedNodeIds: [],
  failedNodeId: null,
  iteration: 0,
  tokens: 0,
  trace: [],
  startedAt: null,
  finishedAt: null,
  logs: [],
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 内置 mock 执行器：不接真实 LLM 也能跑通完整闭环 */
export const mockExecutor: Executor = async (contract, input, ctx) => {
  await sleep(420 + Math.random() * 420);
  if (ctx.signal.stopped) throw new Error('RUN_STOPPED');

  const rendered = renderTemplate(contract.template, { ...input, input });
  // 演示用意图识别：依据输入关键词产出结构化结果
  const text = JSON.stringify(input).toLowerCase();
  let output: unknown;
  if (contract.id.includes('classif')) {
    const intent = /bug|报错|错误|异常|修复|issue|error|fail|5\d{2}|timeout|超时|崩溃|宕机|登录|接口|api|排查|not ?work|无法|连不上|掉库|报错码/.test(text)
      ? 'technical'
      : /价格|计费|多少钱|套餐|续费|账单|发票|price|billing|charge|refund|退款/.test(text)
        ? 'billing'
        : 'general';
    output = { intent, confidence: 0.86 + Math.random() * 0.12, reason: `基于关键词与模板「${rendered.slice(0, 24)}…」的 mock 分类` };
  } else if (contract.outputSchema?.type === 'object') {
    output = {
      answer: `【${contract.title ?? contract.id}】已基于契约 ${contract.id}@${contract.version} 生成：${rendered.slice(0, 120)}`,
      intent: input.intent ?? 'general',
      sources: ['contract://' + contract.id + '@' + contract.version],
      confidence: 0.9,
    };
  } else {
    output = rendered;
  }
  return { output, tokenUsage: { prompt: 120 + rendered.length, completion: 80, total: 200 + rendered.length } };
};

export interface PromptFlowConfig {
  plugins?: PromptFlowPlugin[];
  graph?: FlowGraph;
  contracts?: PromptContract[];
  /** 起始节点的输入提供器：RunLoop 组装无上游节点输入时调用（如用户问题输入框） */
  inputProvider?: (node: FlowNode) => Record<string, unknown> | undefined;
}

/**
 * PromptFlowEngine —— core 层唯一门面。
 * GraphStore 是图数据唯一权威；RunLoop 只读写节点 executionState 与 trace。
 */
export class PromptFlowEngine {
  readonly registry = new Registry();
  readonly graph: GraphStore;
  readonly contracts: ContractStore;
  private snapshot: RunSnapshot = idleSnapshot();
  private listeners = new Set<Listener>();
  private stopFlag = { stopped: false };
  private running = false;
  inputProvider?: PromptFlowConfig['inputProvider'];

  constructor(config: PromptFlowConfig = {}) {
    this.contracts = new ContractStore(config.contracts ?? []);
    this.graph = new GraphStore(config.graph);
    this.inputProvider = config.inputProvider;
    config.plugins?.forEach((p) => this.registry.use(p));
  }

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): RunSnapshot => this.snapshot;

  private patch(p: Partial<RunSnapshot>) {
    this.snapshot = { ...this.snapshot, ...p };
    this.listeners.forEach((fn) => fn());
  }

  private log(level: LogLine['level'], message: string) {
    this.patch({ logs: [...this.snapshot.logs, { t: Date.now(), level, message }] });
  }

  stop() {
    this.stopFlag.stopped = true;
    this.log('warn', '已请求停止，RunLoop 将在当前节点结束后中止');
  }

  reset() {
    if (this.running) this.stop();
    const nodes = this.graph.getSnapshot().nodes.map((n) => ({
      ...n,
      data: { ...n.data, executionState: 'idle' as const, lastError: undefined },
    }));
    this.graph.setGraph({ ...this.graph.getSnapshot(), nodes });
    this.patch(idleSnapshot());
  }

  /** 从节点面板创建节点：类型定义提供默认契约与端口 */
  addNodeFromPalette(type: string, position?: { x: number; y: number }): FlowNode | null {
    const def = this.registry.getNodeType(type);
    if (!def) return null;
    if (def.defaultContract) this.contracts.add(def.defaultContract);
    const node: FlowNode = {
      id: uid(type),
      type,
      position: position ?? { x: 120 + Math.random() * 260, y: 80 + Math.random() * 200 },
      data: {
        label: def.title,
        kind: def.kind,
        contractId: def.defaultContract?.id ?? `custom-${type}`,
        contractVersion: def.defaultContract?.version ?? '1.0.0',
        toolName: def.kind === 'tool' ? type : undefined,
        executionState: 'idle',
        inputBindings: {},
      },
    };
    this.graph.addNode(node);
    return node;
  }

  serialize(): string {
    return JSON.stringify(
      { graph: this.graph.getSnapshot(), contracts: this.contracts.list() },
      null,
      2,
    );
  }

  load(json: string | { graph: FlowGraph; contracts?: PromptContract[] }) {
    const parsed = typeof json === 'string' ? JSON.parse(json) : json;
    if (parsed.contracts) parsed.contracts.forEach((c: PromptContract) => this.contracts.add(c));
    this.graph.setGraph(parsed.graph);
    this.reset();
  }

  dispose() {
    this.stop();
    this.registry.dispose();
    this.listeners.clear();
  }

  /**
   * 递归标记未命中分支上的独占子树为 skipped。
   * 遇到汇聚节点（存在来自命中分支目标的入边）时停止，避免误杀汇聚出口。
   */
  private skipDeadBranch(
    startId: string,
    selectedTargets: string[],
    completed: Set<string>,
    skipped: Set<string>,
    setNodeState: (id: string, state: 'idle') => void,
  ) {
    const graph = this.graph.getSnapshot();
    const stack = [startId];
    const guard = new Set<string>();
    while (stack.length) {
      const id = stack.pop()!;
      if (guard.has(id) || completed.has(id) || skipped.has(id)) continue;
      guard.add(id);
      // 汇聚判定：若该节点已有来自其他命中分支节点的入边，则保留给正常调度
      const incoming = graph.edges.filter((e) => e.target === id);
      const isJoin = incoming.some((e) => selectedTargets.includes(e.source));
      if (isJoin) continue;
      skipped.add(id);
      const node = graph.nodes.find((n) => n.id === id);
      if (node) {
        setNodeState(id, 'idle');
        this.log('info', `分支未命中，跳过「${node.data.label}」`);
      }
      graph.edges.filter((e) => e.source === id).forEach((e) => stack.push(e.target));
    }
  }

  /** 闭环主入口：拓扑调度 + 动态分支 + 重试 + 轨迹 */
  async run(options: RunOptions = {}): Promise<RunSnapshot> {
    if (this.running) return this.snapshot;
    this.running = true;
    this.stopFlag = { stopped: false };

    const runId = uid('run');
    const startedAt = Date.now();
    const maxIterations = options.maxIterations ?? 64;
    const tokenBudget = options.tokenBudget ?? 200000;

    // 重置节点状态
    const g0 = this.graph.getSnapshot();
    this.graph.setGraph({
      ...g0,
      nodes: g0.nodes.map((n) => ({ ...n, data: { ...n.data, executionState: 'idle' as const, lastError: undefined } })),
    });

    const trace: TraceEntry[] = [];
    const completed = new Set<string>();
    const skipped = new Set<string>();
    const selectedEdges = new Set<string>();
    let tokens = 0;
    let iteration = 0;

    // 运行级初始上下文：起始节点输入（如用户 query）沿整条流程对所有节点可见，
    // 避免 query 在分类/路由之后丢失。
    const runContext: Record<string, unknown> = {};
    g0.nodes
      .filter((n) => !g0.edges.some((e) => e.target === n.id))
      .forEach((n) => {
        const provided = this.inputProvider?.(n);
        if (provided) {
          Object.entries(provided).forEach(([k, v]) => {
            if (k !== 'input' && runContext[k] === undefined) runContext[k] = v;
          });
        }
      });

    this.patch({
      ...idleSnapshot(),
      runId,
      status: 'running',
      startedAt,
      trace,
    });
    this.log('info', `RunLoop 启动 ${runId} · 节点 ${g0.nodes.length} 个 / 连线 ${g0.edges.length} 条`);

    const entryIds = options.entryIds?.length
      ? options.entryIds
      : g0.nodes.filter((n) => !g0.edges.some((e) => e.target === n.id)).map((n) => n.id);
    const queue = [...entryIds];
    const queued = new Set(queue);

    const setNodeState = (id: string, state: FlowNode['data']['executionState'], extra: Partial<FlowNode['data']> = {}) => {
      this.graph.updateNodeData(id, { executionState: state, ...extra });
    };

    const evaluateRoutes = (node: FlowNode, output: unknown): string[] => {
      const rules: RouteRule[] = node.data.routes ?? [];
      const out = (output ?? {}) as Record<string, unknown>;
      const targets: string[] = [];
      for (const rule of rules) {
        const v = rule.field.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), out);
        let hit = false;
        switch (rule.op) {
          case 'eq': hit = v === rule.value; break;
          case 'neq': hit = v !== rule.value; break;
          case 'contains': hit = typeof v === 'string' && typeof rule.value === 'string' && v.includes(rule.value); break;
          case 'gt': hit = Number(v) > Number(rule.value); break;
          case 'lt': hit = Number(v) < Number(rule.value); break;
          case 'exists': hit = v !== undefined && v !== null; break;
          case 'default': hit = targets.length === 0; break;
        }
        if (hit) targets.push(rule.target);
      }
      return targets;
    };

    const resolveInput = (node: FlowNode): Record<string, unknown> => {
      // 上下文顶层字段（供路由规则直接读 intent、模板读 query/hits 等）
      const ctx: Record<string, unknown> = {};
      // 按目标端口收集的原始值（in / technical / billing ...），多入边汇聚为数组
      const ports: Record<string, unknown> = {};

      const promote = (value: unknown) => {
        // 上游结构化输出（如 { intent, query, hits }）字段提升到上下文顶层。
        // 保留 input 键作为“模板命名空间”，最后统一重建，避免被上游回传的 input 覆盖。
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (k === 'input') continue;
            if (ctx[k] === undefined) ctx[k] = v;
          }
        }
      };

      for (const edge of this.graph.incomingFor(node.id)) {
        const up = edge.upstream;
        if (!up) continue;
        const port = edge.edge.targetHandle || 'input';
        const sourceHandle = edge.edge.sourceHandle || 'out';
        const out = up.data.lastOutput;
        let value: unknown = out;
        if (out && typeof out === 'object' && sourceHandle !== 'out') {
          value = (out as Record<string, unknown>)[sourceHandle] ?? out;
        }
        if (value === undefined) continue;
        // 同一端口多条入边（final 汇聚三分支）收集为数组，避免覆盖
        if (ports[port] === undefined) ports[port] = value;
        else if (Array.isArray(ports[port])) (ports[port] as unknown[]).push(value);
        else ports[port] = [ports[port], value];
        if (port === 'in' || port === 'input') {
          if (Array.isArray(value)) value.forEach(promote);
          else promote(value);
        }
      }

      // 无上游的起始节点：使用外部输入提供器（如用户问题）
      if (Object.keys(ports).length === 0 && this.inputProvider) {
        const provided = this.inputProvider(node);
        if (provided) {
          Object.assign(ctx, provided);
          promote(provided);
        }
      }

      // 组装执行输入：运行级初始上下文（query 等）+ 端口值 + 提升后的上游字段。
      // 上游字段优先于初始上下文，保证意图/检索结果等以最新值为准。
      const merged: Record<string, unknown> = { ...runContext, ...ports, ...ctx };
      const input: Record<string, unknown> = { ...merged };
      // 模板命名空间 {{input.xxx}} 指向完整上下文（不含自引用，避免循环）
      const namespace: Record<string, unknown> = { ...merged };
      delete namespace.input;
      input.input = namespace;
      return input;
    };

    try {
      while (queue.length) {
        if (this.stopFlag.stopped) {
          this.log('warn', '运行被用户停止，轨迹已保留');
          break;
        }
        if (iteration >= maxIterations) {
          this.log('error', `达到 maxIterations=${maxIterations}，触发闭环守卫并停止`);
          this.patch({ status: 'failed', failedNodeId: null });
          break;
        }
        if (tokens >= tokenBudget) {
          this.log('error', `达到 tokenBudget=${tokenBudget}，触发预算守卫并停止`);
          this.patch({ status: 'failed' });
          break;
        }

        const nodeId = queue.shift()!;
        queued.delete(nodeId);
        if (completed.has(nodeId) || skipped.has(nodeId)) continue;
        const node = this.graph.getSnapshot().nodes.find((n) => n.id === nodeId);
        if (!node) continue;

        // —— 就绪判定：所有前驱均已了结（completed 成功 / skipped 未命中分支）。
        // 汇聚节点（如 output）会连接多个互斥分支，未命中分支的上游已被标记 skipped，
        // 因此 skipped 也算满足，汇聚节点才能继续执行。
        const incoming = this.graph.getSnapshot().edges.filter((e) => e.target === nodeId);
        const unmet = incoming.filter((e) => !completed.has(e.source) && !skipped.has(e.source));
        if (unmet.length) {
          // 前驱仍在队列中，稍后由完成事件重新入队；此处直接放回队尾
          if (!queued.has(nodeId)) {
            queue.push(nodeId);
            queued.add(nodeId);
            await sleep(12);
          }
          continue;
        }
        const deadBranch = incoming.some((e) => {
          const src = this.graph.getSnapshot().nodes.find((n) => n.id === e.source);
          return src?.data.kind === 'router' && !selectedEdges.has(e.id);
        });
        if (deadBranch) {
          skipped.add(nodeId);
          setNodeState(nodeId, 'idle');
          this.log('info', `分支未命中，跳过节点 ${node.data.label}`);
          continue;
        }

        iteration += 1;
        setNodeState(nodeId, 'running');
        this.patch({ activeNodeIds: [nodeId], iteration, status: 'running' });

        const contract = this.contracts.get(node.data.contractId, node.data.contractVersion);
        const entry: TraceEntry = {
          runId,
          nodeId,
          nodeLabel: node.data.label,
          contractRef: contract ? CONTRACT_KEY(contract.id, contract.version) : `${node.data.contractId}@${node.data.contractVersion}`,
          status: 'running',
          input: null,
          attempts: 0,
          startedAt: Date.now(),
        };

        const input = resolveInput(node);
        entry.input = input;
        const ctx: ExecContext = { runId, nodeId, signal: this.stopFlag, trace };

        let result: RunResult | null = null;
        let lastError: string | undefined;
        const maxRetries = contract?.retryPolicy?.maxRetries ?? 1;

        for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
          entry.attempts = attempt;
          try {
            if (node.data.kind === 'router') {
              // 纯规则路由：不再调用 LLM/mock 重新分类，
              // 直接透传上游结构化输出，由 evaluateRoutes 对其字段求值。
              result = { output: { ...input } };
            } else if (node.data.kind === 'output') {
              // 汇聚节点：优先选择对象形态的分支答案（同端口多入边可能是数组）
              const candidates = [input.input, input.in, input];
              const picked =
                candidates.find((v) => v && typeof v === 'object' && !Array.isArray(v) && ('answer' in (v as object) || 'approved' in (v as object))) ??
                (Array.isArray(input.in) ? input.in.find((v) => v && typeof v === 'object') : undefined) ??
                input.input ??
                input;
              result = { output: picked };
            } else {
              const provider = contract?.model?.provider ?? 'mock';
              const executor =
                (node.data.kind === 'tool' && this.registry.getExecutor(`tool:${node.data.toolName}`)) ||
                this.registry.getExecutor(provider) ||
                this.registry.getExecutor('mock') ||
                mockExecutor;
              result = await executor(contract ?? this.fallbackContract(node), input, ctx);
            }

            // 输出校验
            if (contract?.outputSchema) {
              const v = this.registry.getValidator('json-schema');
              const vr = v ? await v(result.output, contract.outputSchema, contract) : validateJsonSchema(result.output, contract.outputSchema);
              if (!vr.ok) {
                lastError = `输出校验失败：${vr.errors.join('; ')}`;
                if (attempt <= maxRetries) {
                  this.log('warn', `「${node.data.label}」${lastError}，第 ${attempt} 次重试`);
                  await sleep(contract.retryPolicy?.backoffMs ?? 200);
                  continue;
                }
                throw new Error(lastError);
              }
            }
            lastError = undefined;
            break;
          } catch (err) {
            lastError = err instanceof Error ? err.message : String(err);
            if (lastError === 'RUN_STOPPED' || this.stopFlag.stopped) break;
            if (attempt <= maxRetries) {
              this.log('warn', `「${node.data.label}」执行异常：${lastError}，重试 ${attempt}/${maxRetries}`);
              await sleep(contract?.retryPolicy?.backoffMs ?? 250);
            }
          }
        }

        entry.finishedAt = Date.now();
        entry.durationMs = entry.finishedAt - entry.startedAt;

        if (this.stopFlag.stopped && lastError === 'RUN_STOPPED') {
          entry.status = 'stopped';
          entry.error = 'stopped by user';
          trace.push({ ...entry });
          setNodeState(nodeId, 'stopped');
          this.patch({ trace: [...trace], status: 'stopped', finishedAt: Date.now() });
          break;
        }

        if (!result || lastError) {
          entry.status = 'failed';
          entry.error = lastError;
          trace.push({ ...entry });
          setNodeState(nodeId, 'failed', { lastError });
          this.patch({ trace: [...trace], status: 'failed', failedNodeId: nodeId, finishedAt: Date.now() });
          this.log('error', `节点「${node.data.label}」失败：${lastError}`);
          break;
        }

        // 成功：写回节点 output（作为下游上下文唯一来源）
        entry.status = 'success';
        entry.output = result.output;
        entry.tokenUsage = result.tokenUsage;
        trace.push({ ...entry });
        tokens += result.tokenUsage?.total ?? 0;
        setNodeState(nodeId, 'success', { lastOutput: result.output, lastError: undefined });
        completed.add(nodeId);
        this.patch({ trace: [...trace], completedNodeIds: [...completed], tokens, activeNodeIds: [] });
        this.log('success', `「${node.data.label}」完成 · ${entry.durationMs}ms · +${result.tokenUsage?.total ?? 0} tokens`);

        // —— 调度后继 ——
        const outEdges = this.graph.getSnapshot().edges.filter((e) => e.source === nodeId);
        if (node.data.kind === 'router') {
          const targets = evaluateRoutes(node, result.output);
          outEdges.forEach((e) => {
            if (targets.includes(e.target)) {
              selectedEdges.add(e.id);
              if (!queued.has(e.target) && !completed.has(e.target) && !skipped.has(e.target)) {
                queue.push(e.target);
                queued.add(e.target);
              }
            } else if (!skipped.has(e.target) && !completed.has(e.target)) {
              // 未命中分支：把目标节点及其独占的下游子树整体标记 skipped，
              // 遇到跨分支汇聚节点（有来自已选中分支的入边）时停止，保证汇聚仍可执行。
              this.skipDeadBranch(e.target, targets, completed, skipped, setNodeState);
            }
          });
          this.patch({ trace: [...trace], completedNodeIds: [...completed] });
          this.log('info', `路由分支命中：${targets.join(', ') || '（无匹配，走 default）'}`);
        } else {
          outEdges.forEach((e) => {
            selectedEdges.add(e.id);
            if (!queued.has(e.target) && !completed.has(e.target) && !skipped.has(e.target)) {
              queue.push(e.target);
              queued.add(e.target);
            }
          });
        }
      }

      const finalStatus = this.snapshot.status === 'running'
        ? (this.stopFlag.stopped ? 'stopped' : 'success')
        : this.snapshot.status;
      this.patch({
        status: finalStatus,
        activeNodeIds: [],
        finishedAt: Date.now(),
        completedNodeIds: [...completed],
      });
      this.log(finalStatus === 'success' ? 'success' : 'warn', `RunLoop 结束：${finalStatus} · 共 ${trace.length} 次节点执行 · ${tokens} tokens`);
      return this.snapshot;
    } finally {
      this.running = false;
    }
  }

  private fallbackContract(node: FlowNode): PromptContract {
    return {
      id: node.data.contractId,
      version: node.data.contractVersion,
      title: node.data.label,
      role: 'system',
      template: `处理输入：{{input}}`,
      retryPolicy: { maxRetries: 1, backoffMs: 200 },
    };
  }
}

/** 供适配器使用的图连接命令（保证只有 core 能改图） */
export function connectCommand(engine: PromptFlowEngine, edge: Omit<FlowEdge, 'id'> & { id?: string }): boolean {
  return engine.graph.addEdge({ id: edge.id ?? uid('e'), ...edge } as FlowEdge);
}
