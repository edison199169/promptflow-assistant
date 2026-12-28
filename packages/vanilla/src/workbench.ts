import {
  PromptFlowEngine,
  uid,
  validateConnection,
  type FlowEdge,
  type FlowNode,
  type PromptContract,
  type PromptFlowPlugin,
  type RunSnapshot,
} from '@prompt-flow/core';

export interface WorkbenchOptions {
  graph?: import('@prompt-flow/core').FlowGraph;
  contracts?: PromptContract[];
  plugins?: PromptFlowPlugin[];
  query?: string;
  title?: string;
  /** 紧凑模式：隐藏自带节点库与品牌副标题，适合嵌入插件实验室等外层容器 */
  compact?: boolean;
  /** 注册到 core 的外部执行器等钩子可直接通过 engine 使用 */
  onEngine?: (engine: PromptFlowEngine) => void;
}

const ICONS: Record<string, string> = {
  spark: '✦', branch: '⑂', tool: '⚙', check: '✓', prompt: '✦', router: '⑂', output: '✓',
};

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

interface View { x: number; y: number; k: number }

/**
 * PromptFlowWorkbench —— 框架无关工作台。
 * 不依赖 Vue / React；画布交互为自研轻量实现，图数据唯一权威是 core 的 GraphStore。
 * Vue / React / Vanilla 三端共享同一个类与同一份 DOM 结构。
 */
export class PromptFlowWorkbench {
  readonly engine: PromptFlowEngine;
  private root: HTMLElement;
  private opts: WorkbenchOptions;
  private view: View = { x: 40, y: 30, k: 0.92 };
  private selectedNodeId: string | null = null;
  private selectedEdgeId: string | null = null;
  private inspectorTab: 'contract' | 'io' | 'trace' = 'contract';
  private query: string;
  private unsubEngine?: () => void;
  private unsubGraph?: () => void;
  private raf = 0;
  private drag:
    | { kind: 'node'; id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | { kind: 'connect'; source: string; handle: string; x: number; y: number }
    | null = null;

  constructor(container: HTMLElement, opts: WorkbenchOptions = {}) {
    this.opts = opts;
    this.query = opts.query ?? '我的登录接口偶发 500，帮我排查一下';
    this.engine = new PromptFlowEngine({
      graph: opts.graph,
      contracts: opts.contracts,
      plugins: opts.plugins,
      inputProvider: () => ({ query: this.query, input: this.query }),
    });
    opts.onEngine?.(this.engine);
    this.root = document.createElement('div');
    this.root.className = 'pf-root' + (opts.compact ? ' pf-compact' : '');
    container.appendChild(this.root);
    // 插件通过 registerTheme 注入的 --pf-* 令牌在根元素上生效（后注册覆盖先注册）
    this.engine.registry.getThemes().forEach((tokens) => {
      Object.entries(tokens).forEach(([token, value]) => this.root.style.setProperty(token, value));
    });
    this.renderShell();
    this.bindGlobal();
    this.unsubEngine = this.engine.subscribe(() => this.scheduleRender());
    this.unsubGraph = this.engine.graph.subscribe(() => this.scheduleRender());
    this.render();
    requestAnimationFrame(() => this.fitView());
  }

  /* ---------------- Shell（静态骨架） ---------------- */
  private renderShell() {
    const nodeTypes = this.engine.registry.listNodeTypes().filter((d) => d.palette !== false);
    const plugins = this.engine.registry.listPlugins();
    this.root.innerHTML = `
      <header class="pf-topbar">
        <div class="pf-brand">
          <span class="pf-brand-mark">P</span>
          PromptFlow ${this.opts.compact ? '' : '<small>契约化提示词闭环工程</small>'}
        </div>
        <div class="pf-query">
          <span style="color:var(--pf-text-3)">⌕</span>
          <input data-role="query" value="${esc(this.query)}" placeholder="输入用户问题，驱动整条提示词流程…" />
        </div>
        <div class="pf-top-spacer"></div>
        <button class="pf-icon-btn" data-act="export">导出 JSON</button>
        <button class="pf-icon-btn" data-act="import">导入</button>
        <button class="pf-icon-btn" data-act="reset">重置状态</button>
        <button class="pf-btn-primary" data-act="run">▶ 运行闭环</button>
      </header>

      <aside class="pf-palette" ${this.opts.compact ? 'style="display:none"' : ''}>
        <div class="pf-panel-title">节点库 · Node Palette</div>
        <div data-role="palette-items">
          ${nodeTypes.map((d) => `
            <button class="pf-palette-item" draggable="true" data-palette="${esc(d.type)}">
              <span class="pf-palette-icon">${ICONS[d.icon ?? d.kind] ?? '◆'}</span>
              <span><b>${esc(d.title)}</b><span>${esc(d.description ?? '')}</span></span>
            </button>`).join('')}
        </div>
        <div class="pf-panel-title" style="margin-top:20px">插件 · ${plugins.length}</div>
        <div class="pf-plugin-list">
          ${plugins.map((p) => `<div class="pf-plugin-chip"><span class="pf-dot"></span>${esc(p.name)}<span style="margin-left:auto;color:var(--pf-text-3)">${esc(p.version ?? '')}</span></div>`).join('')}
        </div>
      </aside>

      <main class="pf-canvas-wrap" data-role="canvas-wrap">
        <div class="pf-canvas-surface" data-role="surface" tabindex="0">
          <div class="pf-world" data-role="world">
            <svg class="pf-edges" data-role="edges" width="10000" height="10000" style="left:-5000px;top:-5000px">
              <defs>
                <linearGradient id="pf-flow-gradient" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stop-color="#5ad1ff"/>
                  <stop offset="100%" stop-color="#7c8cff"/>
                </linearGradient>
              </defs>
              <g data-role="edge-layer" transform="translate(5000,5000)"></g>
              <path class="pf-temp-edge" data-role="temp-edge" style="display:none" transform="translate(5000,5000)"/>
            </svg>
            <div data-role="node-layer"></div>
          </div>
        </div>
        <div class="pf-canvas-tools">
          <button class="pf-icon-btn" data-act="zoom-out">−</button>
          <span class="pf-zoom-val" data-role="zoom-val">92%</span>
          <button class="pf-icon-btn" data-act="zoom-in">＋</button>
          <button class="pf-icon-btn" data-act="fit">适配视图</button>
        </div>
        <svg class="pf-minimap" data-role="minimap" viewBox="0 0 168 104" preserveAspectRatio="none"></svg>
        <div class="pf-toast" data-role="toast"></div>
      </main>

      <aside class="pf-inspector">
        <div class="pf-tabs">
          <button class="pf-tab" data-tab="contract">契约</button>
          <button class="pf-tab" data-tab="io">输入 / 输出</button>
          <button class="pf-tab" data-tab="trace">执行轨迹</button>
        </div>
        <div class="pf-inspector-scroll" data-role="inspector"></div>
        <div class="pf-runpanel" data-role="runpanel"></div>
      </aside>
    `;
    this.bindShellEvents();
  }

  private $(sel: string): HTMLElement | null {
    return this.root.querySelector(sel);
  }

  /* ---------------- 事件绑定 ---------------- */
  private bindShellEvents() {
    this.$('[data-role="query"]')?.addEventListener('input', (e) => {
      this.query = (e.target as HTMLInputElement).value;
    });
    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('pointerdown', this.onPointerDown);
    this.root.addEventListener('dblclick', this.onDblClick);
    this.root.addEventListener('input', this.onInspectorInput);
    this.root.addEventListener('change', this.onInspectorChange);
    this.root.addEventListener('keydown', this.onKeyDown);

    // 节点库拖拽到画布
    this.root.querySelectorAll<HTMLElement>('[data-palette]').forEach((el) => {
      el.addEventListener('dragstart', (e: DragEvent) => {
        e.dataTransfer?.setData('text/pf-node-type', el.dataset.palette!);
        e.dataTransfer!.effectAllowed = 'copy';
      });
    });
    const surface = this.$('[data-role="surface"]')!;
    surface.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; });
    surface.addEventListener('drop', (e) => {
      e.preventDefault();
      const type = e.dataTransfer?.getData('text/pf-node-type');
      if (!type) return;
      const p = this.toWorld(e.clientX, e.clientY);
      const node = this.engine.addNodeFromPalette(type, { x: p.x - 124, y: p.y - 30 });
      if (node) { this.selectedNodeId = node.id; this.toast(`已添加节点：${node.data.label}`); }
    });
    surface.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private bindGlobal() {
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.unsubEngine?.();
    this.unsubGraph?.();
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.root.remove();
  }

  /* ---------------- 坐标与视图 ---------------- */
  private rect(): DOMRect {
    return this.$('[data-role="surface"]')!.getBoundingClientRect();
  }
  private toWorld(clientX: number, clientY: number) {
    const r = this.rect();
    return {
      x: (clientX - r.left - this.view.x) / this.view.k,
      y: (clientY - r.top - this.view.y) / this.view.k,
    };
  }
  private applyView() {
    const world = this.$('[data-role="world"]') as HTMLElement;
    world.style.transform = `translate(${this.view.x}px, ${this.view.y}px) scale(${this.view.k})`;
    const z = this.$('[data-role="zoom-val"]');
    if (z) z.textContent = `${Math.round(this.view.k * 100)}%`;
    this.renderMinimap();
  }
  fitView() {
    const nodes = this.engine.graph.getSnapshot().nodes;
    const wrap = this.$('[data-role="canvas-wrap"]')!;
    if (!nodes.length) return;
    const minX = Math.min(...nodes.map((n) => n.position.x)) - 60;
    const minY = Math.min(...nodes.map((n) => n.position.y)) - 60;
    const maxX = Math.max(...nodes.map((n) => n.position.x + 248)) + 60;
    const maxY = Math.max(...nodes.map((n) => n.position.y + 120)) + 60;
    const k = Math.min(wrap.clientWidth / (maxX - minX), wrap.clientHeight / (maxY - minY), 1.1);
    this.view.k = Math.max(0.35, k);
    this.view.x = -minX * this.view.k + 30;
    this.view.y = -minY * this.view.k + 24;
    this.applyView();
  }
  private zoom(factor: number) {
    const wrap = this.$('[data-role="canvas-wrap"]')!;
    const cx = wrap.clientWidth / 2;
    const cy = wrap.clientHeight / 2;
    const next = Math.min(1.8, Math.max(0.3, this.view.k * factor));
    this.view.x = cx - ((cx - this.view.x) / this.view.k) * next;
    this.view.y = cy - ((cy - this.view.y) / this.view.k) * next;
    this.view.k = next;
    this.applyView();
  }

  /* ---------------- 渲染调度 ---------------- */
  private scheduleRender() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }

  render() {
    this.renderNodes();
    this.renderEdges();
    this.renderInspector();
    this.renderRunPanel();
    this.applyView();
  }

  /* ---------------- 节点渲染 ---------------- */
  private renderNodes() {
    const layer = this.$('[data-role="node-layer"]') as HTMLElement;
    const graph = this.engine.graph.getSnapshot();
    const defs = this.engine.registry;
    layer.innerHTML = graph.nodes.map((n) => {
      const def = defs.getNodeType(n.type);
      const inputs = def?.inputs ?? [];
      const outputs = def?.outputs ?? [];
      const state = n.data.executionState ?? 'idle';
      const preview = n.data.kind === 'router'
        ? (n.data.routes ?? []).map((r) => `${r.label ?? r.target} ← ${r.field} ${r.op} ${r.value ?? ''}`).join('  ·  ')
        : this.contractOf(n)?.template ?? n.data.lastError ?? '';
      return `
      <div class="pf-node state-${esc(state)} ${this.selectedNodeId === n.id ? 'selected' : ''}"
           data-node="${n.id}" style="transform:translate(${n.position.x}px,${n.position.y}px)">
        ${inputs.map((p) => `
          <div class="pf-handle in" data-handle-in="${esc(p.id)}" data-node="${n.id}" title="${esc(p.label)}">
            ${inputs.length > 1 ? `<span class="pf-handle-label left">${esc(p.label)}</span>` : ''}
          </div>`).join('')}
        <div class="pf-node-head">
          <span class="pf-node-icon">${ICONS[n.data.kind] ?? '◆'}</span>
          <div style="min-width:0">
            <div class="pf-node-title">${esc(n.data.label)}</div>
            <div class="pf-node-contract">${esc(n.data.contractId)}@${esc(n.data.contractVersion)}</div>
          </div>
        </div>
        <div class="pf-node-body">${esc(preview)}</div>
        <div class="pf-node-foot">
          <span class="pf-state-dot ${esc(state)}"></span>
          <span class="pf-state-text">${esc(state)}</span>
          <span class="pf-node-chip">${n.data.kind === 'router' ? 'ROUTER' : n.data.kind === 'tool' ? 'TOOL' : 'CONTRACT'}</span>
        </div>
        ${outputs.map((p) => `
          <div class="pf-handle out" data-handle-out="${esc(p.id)}" data-node="${n.id}" title="${esc(p.label)}">
            ${outputs.length > 1 ? `<span class="pf-handle-label right">${esc(p.label)}</span>` : ''}
          </div>`).join('')}
      </div>`;
    }).join('');
  }

  private contractOf(n: FlowNode): PromptContract | undefined {
    return this.engine.contracts.get(n.data.contractId, n.data.contractVersion);
  }

  /* ---------------- 边渲染 ---------------- */
  private portPos(nodeId: string, side: 'in' | 'out', handle?: string | null) {
    const n = this.engine.graph.getSnapshot().nodes.find((x) => x.id === nodeId);
    if (!n) return { x: 0, y: 0 };
    const def = this.engine.registry.getNodeType(n.type);
    const list = side === 'in' ? def?.inputs ?? [] : def?.outputs ?? [];
    const idx = Math.max(0, list.findIndex((p) => p.id === handle));
    const count = list.length || 1;
    const y = n.position.y + (side === 'in' ? 46 + (idx + 0.5) * Math.min(40, 64 / count) : 46 + (idx + 0.5) * Math.min(40, 64 / count));
    return { x: n.position.x + (side === 'in' ? 0 : 248), y };
  }

  private edgePath(a: { x: number; y: number }, b: { x: number; y: number }) {
    const dx = Math.max(48, Math.abs(b.x - a.x) * 0.5);
    return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
  }

  private renderEdges() {
    const layer = this.$('[data-role="edge-layer"]') as unknown as SVGGElement | null;
    if (!layer) return;
    const graph = this.engine.graph.getSnapshot();
    const snap = this.engine.getSnapshot();
    const active = new Set(snap.activeNodeIds);
    layer.innerHTML = graph.edges.map((e) => {
      const a = this.portPos(e.source, 'out', e.sourceHandle);
      const b = this.portPos(e.target, 'in', e.targetHandle);
      const d = this.edgePath(a, b);
      const running = active.has(e.source) || active.has(e.target);
      const selected = this.selectedEdgeId === e.id;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      return `
        <g class="pf-edge-group ${running ? 'running' : ''} ${selected ? 'selected' : ''}" data-edge="${e.id}">
          <path class="pf-edge-hit" d="${d}"/>
          <path class="pf-edge-path" d="${d}"/>
          ${e.label ? `<foreignObject x="${mx - 44}" y="${my - 12}" width="88" height="22" style="overflow:visible">
             <div xmlns="http://www.w3.org/1999/xhtml" class="pf-edge-label" style="position:static;transform:none">${esc(e.label)}</div>
           </foreignObject>` : ''}
        </g>`;
    }).join('');
  }

  private renderMinimap() {
    const mm = this.$('[data-role="minimap"]') as SVGSVGElement | null;
    if (!mm) return;
    const nodes = this.engine.graph.getSnapshot().nodes;
    if (!nodes.length) { mm.innerHTML = ''; return; }
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const maxX = Math.max(...nodes.map((n) => n.position.x + 248));
    const maxY = Math.max(...nodes.map((n) => n.position.y + 130));
    const w = Math.max(1, maxX - minX);
    const h = Math.max(1, maxY - minY);
    const sx = 160 / w;
    const sy = 96 / h;
    const s = Math.min(sx, sy);
    const ox = (168 - w * s) / 2 - minX * s;
    const oy = (104 - h * s) / 2 - minY * s;
    const vw = this.rect().width / this.view.k;
    const vh = this.rect().height / this.view.k;
    mm.innerHTML = `
      ${nodes.map((n) => `<rect x="${n.position.x * s + ox}" y="${n.position.y * s + oy}" width="${248 * s}" height="${46 * s + 22}" rx="3"/>`).join('')}
      <rect class="pf-mm-view" x="${(-this.view.x / this.view.k) * s + ox}" y="${(-this.view.y / this.view.k) * s + oy}"
            width="${vw * s}" height="${vh * s}"/>`;
  }

  /* ---------------- Inspector ---------------- */
  private renderInspector() {
    const box = this.$('[data-role="inspector"]');
    if (!box) return;
    const node = this.selectedNodeId ? this.engine.graph.getSnapshot().nodes.find((n) => n.id === this.selectedNodeId) : null;
    if (!node) {
      box.innerHTML = `
        <div class="pf-empty">
          <span class="pf-empty-icon">🧩</span>
          选中画布中的节点以编辑<br/><b style="color:var(--pf-text-2)">PromptContract</b>、模型参数与路由规则<br/><br/>
          从左侧拖入新节点，或点击「运行闭环」查看 RunLoop 状态机、executionTrace 与 token 消耗。
        </div>`;
      return;
    }
    const contract = this.contractOf(node);
    const snap = this.engine.getSnapshot();
    const traces = snap.trace.filter((t) => t.nodeId === node.id);

    const tabs = (['contract', 'io', 'trace'] as const).map((t) =>
      `<button class="pf-tab ${this.inspectorTab === t ? 'active' : ''}" data-tab="${t}" style="padding:11px 4px">${
        t === 'contract' ? '契约' : t === 'io' ? '输入/输出' : `轨迹${traces.length ? ` (${traces.length})` : ''}`
      }</button>`).join('');

    let body = '';
    if (this.inspectorTab === 'contract') {
      if (node.data.kind === 'router') {
        body = `
          <div class="pf-field"><label>节点名称</label><input class="pf-input" data-field="label" value="${esc(node.data.label)}"/></div>
          <div class="pf-field"><label>路由规则（field / op / value / target）</label>
            <div data-role="routes">
              ${(node.data.routes ?? []).map((r, i) => `
                <div class="pf-kv" style="display:grid;grid-template-columns:1fr 64px;gap:6px;margin-bottom:6px;border:0;padding:0">
                  <input class="pf-input" data-route-i="${i}" data-route-k="field" value="${esc(r.field)}" placeholder="field"/>
                  <select class="pf-select" data-route-i="${i}" data-route-k="op">
                    ${['eq', 'neq', 'contains', 'gt', 'lt', 'exists', 'default'].map((op) => `<option ${r.op === op ? 'selected' : ''}>${op}</option>`).join('')}
                  </select>
                  <input class="pf-input" data-route-i="${i}" data-route-k="value" value="${esc(r.value ?? '')}" placeholder="value" style="grid-column:1"/>
                  <input class="pf-input" data-route-i="${i}" data-route-k="target" value="${esc(r.target)}" placeholder="target nodeId"/>
                </div>`).join('')}
            </div>
          </div>`;
      } else {
        body = `
          <div class="pf-field"><label>节点名称</label><input class="pf-input" data-field="label" value="${esc(node.data.label)}"/></div>
          <div class="pf-field"><label>契约 ID @ 版本</label>
            <div style="display:flex;gap:8px">
              <input class="pf-input" data-field="contractId" value="${esc(node.data.contractId)}" style="flex:1"/>
              <input class="pf-input" data-field="contractVersion" value="${esc(node.data.contractVersion)}" style="width:86px"/>
            </div>
          </div>
          ${contract ? `
          <div class="pf-field"><label>角色 Role</label>
            <select class="pf-select" data-contract-field="role">
              ${['system', 'user', 'assistant', 'tool'].map((r) => `<option ${contract.role === r ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </div>
          <div class="pf-field"><label>提示词模板 Template（支持 {{变量}}）</label>
            <textarea class="pf-textarea" data-contract-field="template">${esc(contract.template)}</textarea>
          </div>
          <div class="pf-field" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label>Provider</label><input class="pf-input" data-contract-field="provider" value="${esc(contract.model?.provider ?? 'mock')}"/></div>
            <div><label>Model</label><input class="pf-input" data-contract-field="modelName" value="${esc(contract.model?.name ?? 'mock-model')}"/></div>
          </div>
          <div class="pf-field"><label>输出 Schema（JSON）</label>
            <textarea class="pf-textarea" style="min-height:130px" data-contract-field="outputSchema">${esc(JSON.stringify(contract.outputSchema ?? { type: 'object' }, null, 2))}</textarea>
          </div>
          <div class="pf-kv"><span>重试策略</span><span>${contract.retryPolicy?.maxRetries ?? 0} 次 · ${contract.retryPolicy?.backoffMs ?? 0}ms</span></div>
          <div class="pf-kv"><span>记忆策略</span><span>${contract.memory?.strategy ?? 'full'}${contract.memory?.windowSize ? ` / ${contract.memory.windowSize}` : ''}</span></div>
          ` : `<div class="pf-empty">未找到契约 <span class="pf-mono">${esc(node.data.contractId)}@${esc(node.data.contractVersion)}</span><br/>可在 core 的 ContractStore 中注册，或直接编辑节点字段。</div>`}
        `;
      }
    } else if (this.inspectorTab === 'io') {
      const last = traces[traces.length - 1];
      body = `
        <div class="pf-field"><label>最近输入 Input</label>
          <div class="pf-codeblock">${esc(JSON.stringify(last?.input ?? { 等待运行: '点击右上角「运行闭环」' }, null, 2))}</div>
        </div>
        <div class="pf-field"><label>最近输出 Output</label>
          <div class="pf-codeblock">${last?.output !== undefined ? esc(JSON.stringify(last.output, null, 2)) : '<span style="color:var(--pf-text-3)">尚未执行</span>'}</div>
        </div>
        ${node.data.lastError ? `<div class="pf-field"><label>错误</label><div class="pf-codeblock" style="color:#ff9aa8;border-color:rgba(255,107,129,.35)">${esc(node.data.lastError)}</div></div>` : ''}
        <div class="pf-field"><label>连接信息</label>
          <div class="pf-kv"><span>上游边</span><span>${this.engine.graph.getSnapshot().edges.filter((e) => e.target === node.id).length}</span></div>
          <div class="pf-kv"><span>下游边</span><span>${this.engine.graph.getSnapshot().edges.filter((e) => e.source === node.id).length}</span></div>
        </div>`;
    } else {
      body = traces.length ? traces.map((t) => `
        <div class="pf-field">
          <div class="pf-kv"><span>${esc(t.contractRef)} · 第 ${t.attempts} 次尝试</span><span style="color:var(--pf-state-${t.status === 'success' ? 'success' : t.status === 'failed' ? 'failed' : 'running'})">${esc(t.status)}</span></div>
          <div class="pf-kv"><span>耗时</span><span>${t.durationMs ?? '-'} ms</span></div>
          <div class="pf-kv"><span>Tokens</span><span>${t.tokenUsage?.total ?? '-'}</span></div>
          ${t.error ? `<div class="pf-codeblock" style="margin-top:8px;color:#ff9aa8">${esc(t.error)}</div>` : ''}
        </div>`).join('') : `<div class="pf-empty"><span class="pf-empty-icon">⏱</span>该节点暂无执行轨迹<br/>运行后此处可回放每次 contractId@version 的输入 / 输出 / 校验 / token。</div>`;
    }

    box.innerHTML = `
      <div class="pf-tabs" style="padding:0;margin-bottom:14px">${tabs}</div>
      <div>${body}</div>
      <div style="display:flex;gap:8px;margin-top:18px">
        <button class="pf-icon-btn" data-act="delete-node" style="flex:1;justify-content:center;color:#ff9aa8">删除节点</button>
      </div>`;
  }

  /* ---------------- RunPanel ---------------- */
  private renderRunPanel() {
    const panel = this.$('[data-role="runpanel"]');
    if (!panel) return;
    const s: RunSnapshot = this.engine.getSnapshot();
    const total = this.engine.graph.getSnapshot().nodes.length;
    const done = s.completedNodeIds.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const statusLabel = { idle: '待机', running: '运行中', success: '闭环完成', failed: '执行失败', stopped: '已停止' }[s.status];
    const stateColor = s.status === 'running' ? 'var(--pf-state-running)'
      : s.status === 'success' ? 'var(--pf-state-success)'
      : s.status === 'failed' ? 'var(--pf-state-failed)'
      : s.status === 'stopped' ? 'var(--pf-state-blocked)' : 'var(--pf-state-idle)';
    panel.innerHTML = `
      <div class="pf-run-head">
        <span class="pf-run-status"><span class="pf-state-dot ${s.status === 'running' ? 'running' : s.status === 'success' ? 'success' : s.status === 'failed' ? 'failed' : s.status === 'stopped' ? 'blocked' : ''}"></span>
          <span style="color:${stateColor}">${statusLabel}</span>
        </span>
        <div class="pf-run-metrics">
          <div class="pf-metric"><b>${done}/${total}</b><span>节点</span></div>
          <div class="pf-metric"><b>${s.iteration}</b><span>调度</span></div>
          <div class="pf-metric"><b>${s.tokens}</b><span>Tokens</span></div>
        </div>
        ${s.status === 'running'
          ? `<button class="pf-btn-primary pf-btn-stop" data-act="stop" style="padding:7px 16px">■ 停止</button>`
          : `<button class="pf-btn-primary" data-act="run" style="padding:7px 16px">▶ 运行</button>`}
      </div>
      <div class="pf-progress"><i style="width:${s.status === 'success' ? 100 : pct}%"></i></div>
      <div class="pf-logs">
        ${s.logs.slice(-6).map((l) => `<div class="pf-log ${l.level}"><time>${new Date(l.t).toLocaleTimeString('zh-CN', { hour12: false })}</time><span>${esc(l.message)}</span></div>`).join('')}
      </div>`;
  }

  /* ---------------- 交互：点击 / 拖拽 / 连线 ---------------- */
  private onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    const actEl = target.closest<HTMLElement>('[data-act]');
    if (actEl) {
      const act = actEl.dataset.act!;
      if (act === 'run') void this.run();
      if (act === 'stop') this.engine.stop();
      if (act === 'reset') { this.engine.reset(); this.selectedNodeId = null; this.toast('运行状态已重置，图与契约保留'); }
      if (act === 'fit') this.fitView();
      if (act === 'zoom-in') this.zoom(1.15);
      if (act === 'zoom-out') this.zoom(1 / 1.15);
      if (act === 'export') this.exportJson();
      if (act === 'import') this.importJson();
      if (act === 'delete-node' && this.selectedNodeId) {
        this.engine.graph.removeNode(this.selectedNodeId);
        this.selectedNodeId = null;
        this.toast('节点已删除');
      }
      return;
    }
    const tab = target.closest<HTMLElement>('[data-tab]');
    if (tab && this.root.contains(tab) && tab.closest('.pf-inspector')) {
      this.inspectorTab = tab.dataset.tab as typeof this.inspectorTab;
      this.renderInspector();
      return;
    }
    const edgeG = target.closest<SVGGElement>('[data-edge]');
    if (edgeG) {
      this.selectedEdgeId = edgeG.dataset.edge!;
      this.selectedNodeId = null;
      this.renderEdges();
      return;
    }
    const nodeEl = target.closest<HTMLElement>('[data-node]');
    if (nodeEl && !target.closest('[data-handle-in]') && !target.closest('[data-handle-out]')) {
      this.selectedNodeId = nodeEl.dataset.node!;
      this.selectedEdgeId = null;
      this.render();
      return;
    }
    // 点击画布空白
    if (target.closest('[data-role="surface"]')) {
      this.selectedNodeId = null;
      this.selectedEdgeId = null;
      this.render();
    }
  };

  private onDblClick = (e: MouseEvent) => {
    const nodeEl = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
    if (nodeEl) { this.inspectorTab = 'contract'; this.renderInspector(); }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const inHandle = target.closest<HTMLElement>('[data-handle-in]');
    const outHandle = target.closest<HTMLElement>('[data-handle-out]');
    const nodeEl = target.closest<HTMLElement>('.pf-node');
    const surface = target.closest<HTMLElement>('[data-role="surface"]');

    if (outHandle) {
      e.preventDefault();
      this.drag = { kind: 'connect', source: outHandle.dataset.node!, handle: outHandle.dataset.handleOut!, x: e.clientX, y: e.clientY };
      (outHandle as HTMLElement).classList.add('connecting');
      return;
    }
    if (inHandle) {
      // 从输入端口发起反向连线
      e.preventDefault();
      this.drag = { kind: 'connect', source: '__pending_target__', handle: inHandle.dataset.handleIn!, x: e.clientX, y: e.clientY };
      return;
    }
    if (nodeEl) {
      const id = nodeEl.dataset.node!;
      const n = this.engine.graph.getSnapshot().nodes.find((x) => x.id === id)!;
      this.selectedNodeId = id;
      this.drag = { kind: 'node', id, startX: e.clientX, startY: e.clientY, origX: n.position.x, origY: n.position.y, moved: false };
      return;
    }
    if (surface) {
      this.drag = { kind: 'pan', startX: e.clientX, startY: e.clientY, origX: this.view.x, origY: this.view.y };
      surface.classList.add('panning');
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.drag) return;
    if (this.drag.kind === 'node') {
      const d = this.drag;
      const dx = (e.clientX - d.startX) / this.view.k;
      const dy = (e.clientY - d.startY) / this.view.k;
      if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 3) d.moved = true;
      this.engine.graph.updateNode(d.id, { position: { x: Math.round(d.origX + dx), y: Math.round(d.origY + dy) } });
    } else if (this.drag.kind === 'pan') {
      this.view.x = this.drag.origX + (e.clientX - this.drag.startX);
      this.view.y = this.drag.origY + (e.clientY - this.drag.startY);
      this.applyView();
    } else if (this.drag.kind === 'connect') {
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.renderTempEdge();
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const d = this.drag;
    this.drag = null;
    this.$('[data-role="surface"]')?.classList.remove('panning');
    this.root.querySelectorAll('.pf-handle.connecting').forEach((el) => el.classList.remove('connecting'));
    const temp = this.$('[data-role="temp-edge"]') as SVGPathElement | null;
    if (temp) temp.style.display = 'none';

    if (d?.kind === 'connect') {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const targetIn = el?.closest<HTMLElement>('[data-handle-in]');
      const targetOut = el?.closest<HTMLElement>('[data-handle-out]');
      if (d.source === '__pending_target__') {
        // 从输入端口拖出：需要落在某个输出端口上
        if (targetOut) {
          const inNode = this.root.querySelector<HTMLElement>(`[data-handle-in="${CSS.escape(d.handle)}"]`)?.dataset.node;
          if (inNode) this.createEdge(targetOut.dataset.node!, targetOut.dataset.handleOut ?? 'out', inNode, d.handle);
        }
      } else if (targetIn) {
        this.createEdge(d.source, d.handle, targetIn.dataset.node!, targetIn.dataset.handleIn ?? 'in');
      } else {
        const outOnNode = el?.closest<HTMLElement>('[data-node]')?.querySelector<HTMLElement>('[data-handle-out]');
        if (outOnNode && el?.closest('[data-node]')?.querySelectorAll('[data-handle-out]').length === 1) {
          this.createEdge(d.source, d.handle, outOnNode.dataset.node!, outOnNode.dataset.handleOut ?? 'out');
        }
      }
    }
  };

  private renderTempEdge() {
    const temp = this.$('[data-role="temp-edge"]') as unknown as SVGPathElement | null;
    if (!temp || !this.drag || this.drag.kind !== 'connect') return;
    const p = this.toWorld(this.drag.x, this.drag.y);
    let a;
    if (this.drag.source === '__pending_target__') {
      const nodeEl = this.root.querySelector(`[data-handle-in="${this.drag.handle}"]`) as HTMLElement;
      const nodeId = nodeEl?.dataset.node!;
      a = this.portPos(nodeId, 'in', this.drag.handle);
      temp.setAttribute('d', this.edgePath(p, a));
    } else {
      a = this.portPos(this.drag.source, 'out', this.drag.handle);
      temp.setAttribute('d', this.edgePath(a, p));
    }
    temp.style.display = '';
  }

  private createEdge(source: string, sourceHandle: string, target: string, targetHandle: string) {
    if (!target || source === target) { if (source === target) this.toast('不能连接节点自身'); return; }
    const check = validateConnection(this.engine.graph.getSnapshot(), new Map(this.engine.registry.listNodeTypes().map((d) => [d.type, d])), {
      source, target, sourceHandle, targetHandle,
    });
    if (!check.ok) { this.toast(check.reason ?? '连接不合法'); return; }
    const edge: FlowEdge = { id: uid('e'), source, target, sourceHandle, targetHandle };
    this.engine.graph.addEdge(edge);
    this.toast('连接已建立，类型契约校验通过');
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
    const r = this.rect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const next = Math.min(1.8, Math.max(0.3, this.view.k * factor));
    this.view.x = mx - ((mx - this.view.x) / this.view.k) * next;
    this.view.y = my - ((my - this.view.y) / this.view.k) * next;
    this.view.k = next;
    this.applyView();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedNodeId) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      this.engine.graph.removeNode(this.selectedNodeId);
      this.selectedNodeId = null;
    }
  };

  /* ---------------- Inspector 编辑回写 ---------------- */
  private onInspectorInput = (e: Event) => {
    const el = e.target as HTMLElement;
    if (!this.selectedNodeId) return;
    const node = this.engine.graph.getSnapshot().nodes.find((n) => n.id === this.selectedNodeId);
    if (!node) return;

    const field = (el as HTMLInputElement).dataset.field;
    if (field) {
      this.engine.graph.updateNodeData(node.id, { [field]: (el as HTMLInputElement).value });
      if (field === 'contractId' || field === 'contractVersion') {
        const c = this.engine.contracts.get(node.data.contractId, node.data.contractVersion);
        if (c) this.engine.graph.updateNodeData(node.id, { contractId: c.id, contractVersion: c.version });
      }
      return;
    }
    const routeI = (el as HTMLInputElement).dataset.routeI;
    if (routeI !== undefined) {
      const k = (el as HTMLInputElement).dataset.routeK as keyof NonNullable<typeof node.data.routes>[number];
      const routes = structuredClone(node.data.routes ?? []);
      const i = Number(routeI);
      let v: unknown = (el as HTMLInputElement).value;
      if (k === 'value' && routes[i].op === 'gt' || routes[i].op === 'lt') v = Number(v);
      (routes[i] as unknown as Record<string, unknown>)[k as string] = v;
      this.engine.graph.updateNodeData(node.id, { routes });
      return;
    }
    const cField = (el as HTMLTextAreaElement).dataset.contractField;
    if (cField) this.writeContract(node, cField, (el as HTMLTextAreaElement).value, false);
  };

  private onInspectorChange = (e: Event) => {
    const el = e.target as HTMLElement;
    if (!this.selectedNodeId) return;
    const node = this.engine.graph.getSnapshot().nodes.find((n) => n.id === this.selectedNodeId);
    if (!node) return;
    const cField = (el as HTMLSelectElement).dataset.contractField;
    if (cField) this.writeContract(node, cField, (el as HTMLSelectElement).value, true);
    const routeK = (el as HTMLSelectElement).dataset.routeK;
    if (routeK !== undefined) {
      const routes = structuredClone(node.data.routes ?? []);
      const i = Number((el as HTMLSelectElement).dataset.routeI);
      (routes[i] as unknown as Record<string, unknown>)[routeK] = (el as HTMLSelectElement).value;
      this.engine.graph.updateNodeData(node.id, { routes });
    }
  };

  /** 编辑契约：更新 ContractStore 中的版本化契约（保存即新版本的语义在此简化为原地更新） */
  private writeContract(node: FlowNode, field: string, raw: string, fromSelect: boolean) {
    let c = this.engine.contracts.get(node.data.contractId, node.data.contractVersion);
    if (!c) return;
    c = structuredClone(c);
    if (field === 'template') c.template = raw;
    if (field === 'role') c.role = raw as PromptContract['role'];
    if (field === 'provider') c.model = { ...(c.model ?? { provider: 'mock', name: 'mock-model' }), provider: raw };
    if (field === 'modelName') c.model = { ...(c.model ?? { provider: 'mock', name: 'mock-model' }), name: raw };
    if (field === 'outputSchema') {
      try {
        c.outputSchema = JSON.parse(raw);
      } catch {
        this.toast('输出 Schema 不是合法 JSON，已忽略本次输入');
        return;
      }
    }
    if (fromSelect) this.engine.contracts.add(c);
    else this.engine.contracts.add(c);
    this.engine.graph.updateNodeData(node.id, { contractId: c.id, contractVersion: c.version });
  }

  /* ---------------- 运行 / 导入导出 ---------------- */
  async run() {
    this.inspectorTab = this.selectedNodeId ? this.inspectorTab : 'trace';
    await this.engine.run({ maxIterations: 48, tokenBudget: this.tokenBudget });
  }

  /* ---------------- AI 助手 / 外部桥接 API ---------------- */
  private tokenBudget = 200000;

  /** 更新顶部问题输入框并同步 RunLoop 的 inputProvider */
  setQuery(query: string) {
    this.query = query;
    const input = this.$('[data-role="query"]') as HTMLInputElement | null;
    if (input) input.value = query;
  }

  getQuery() {
    return this.query;
  }

  setTokenBudget(n: number) {
    if (Number.isFinite(n) && n > 0) this.tokenBudget = n;
  }

  /** 应用助手/扩展下发的配置（模型、Token 预算、默认问题等） */
  applyConfig(config: { defaultQuery?: string; tokenBudget?: number; model?: string; baseUrl?: string; apiKey?: string }) {
    if (typeof config.defaultQuery === 'string' && config.defaultQuery) this.setQuery(config.defaultQuery);
    if (config.tokenBudget) this.setTokenBudget(config.tokenBudget);
    // 真实模型接入点：业务侧可用 config.apiKey/baseUrl/model 注册 openai 执行器；
    // Demo 默认仍使用确定性 Mock，保证离线可跑。
    if (config.model || config.baseUrl || config.apiKey) {
      this.engine.registry.registerTheme({ '--pf-assistant-model': config.model ?? '' });
    }
  }

  /** 切换工作台主题令牌 */
  applyTheme(theme: 'aurora' | 'midnight' | 'light' | string) {
    const presets: Record<string, Record<string, string>> = {
      aurora: {
        '--pf-accent': '#34e0a1', '--pf-accent-2': '#5b6bff',
        '--pf-bg': '#0d1330', '--pf-panel': '#141c40', '--pf-text-1': '#eef2ff', '--pf-text-3': '#93a0d0',
      },
      midnight: {
        '--pf-accent': '#7c8cff', '--pf-accent-2': '#38bdf8',
        '--pf-bg': '#070b1c', '--pf-panel': '#101838', '--pf-text-1': '#e6ecff', '--pf-text-3': '#7f8bb8',
      },
      light: {
        '--pf-accent': '#5b6bff', '--pf-accent-2': '#34e0a1',
        '--pf-bg': '#eef1f8', '--pf-panel': '#ffffff', '--pf-text-1': '#1f2430', '--pf-text-3': '#8a92a8',
      },
    };
    const tokens = presets[theme] ?? presets.light;
    Object.entries(tokens).forEach(([k, v]) => this.root.style.setProperty(k, v));
    this.toast(`已切换主题：${theme}`);
  }

  /** 添加节点并选中，返回节点 id */
  addNode(kind: 'prompt' | 'router' | 'tool' | 'output' | string, label?: string) {
    const type = kind === 'prompt' ? 'prompt' : kind;
    const node = this.engine.addNodeFromPalette(type);
    if (node && label) {
      this.engine.graph.updateNodeData(node.id, { label });
    }
    if (node) {
      this.selectedNodeId = node.id;
      this.fitView();
      this.render();
      this.toast(`已添加节点：${label ?? node.data.label}`);
    }
    return node?.id ?? null;
  }

  /** 加载内置模板（与 shared demoGraph 同构的轻量模板集） */
  loadTemplate(template: 'tech-support' | 'billing' | 'empty' | string) {
    if (template === 'empty') {
      this.engine.load({ graph: { nodes: [], edges: [] }, contracts: [] });
      this.selectedNodeId = null;
      this.fitView();
      this.toast('已加载空白流程');
      return;
    }
    if (template === 'billing') {
      this.engine.load(billingTemplate());
    } else {
      this.engine.load(techSupportTemplate());
    }
    this.selectedNodeId = null;
    this.fitView();
    this.toast(`已加载模板：${template}`);
  }

  /** 导出 JSON 文本（不触发下载，供助手在聊天中给出/复制） */
  exportJSON(): string {
    return this.engine.serialize();
  }

  /** 供 AI 助手在聊天中展示的运行摘要 */
  runSummary() {
    const s = this.engine.getSnapshot();
    return {
      status: s.status,
      completed: s.completedNodeIds.length,
      total: this.engine.graph.getSnapshot().nodes.length,
      tokens: s.tokens,
      logs: s.logs.slice(-8).map((l) => l.message),
    };
  }

  private exportJson() {
    const json = this.engine.serialize();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prompt-flow-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.toast('已导出图与契约 JSON');
  }

  private importJson() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        this.engine.load(await file.text());
        this.selectedNodeId = null;
        this.fitView();
        this.toast('导入成功');
      } catch (err) {
        this.toast(`导入失败：${(err as Error).message}`);
      }
    };
    input.click();
  }

  private toast(msg: string) {
    const t = this.$('[data-role="toast"]');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout((t as unknown as { _timer?: number })._timer);
    (t as unknown as { _timer?: number })._timer = window.setTimeout(() => t.classList.remove('show'), 2200);
  }
}

/* ---------------- AI 助手可一键加载的内置流程模板 ---------------- */

function techSupportTemplate(): { graph: import('@prompt-flow/core').FlowGraph; contracts: PromptContract[] } {
  // 复用 shared 演示流程的结构，避免循环依赖：这里内联精简版
  return {
    graph: {
      nodes: [
        { id: 'classify', type: 'prompt', position: { x: 200, y: 200 }, data: { label: '意图分类器', kind: 'prompt', contractId: 'classifier', contractVersion: '1.2.0', executionState: 'idle' } },
        { id: 'router', type: 'router', position: { x: 500, y: 200 }, data: { label: '意图路由', kind: 'router', contractId: 'classifier', contractVersion: '1.2.0', executionState: 'idle', routes: [
          { id: 'r-tech', field: 'intent', op: 'eq' as const, value: 'technical', target: 'tech', label: '技术' },
          { id: 'r-bill', field: 'intent', op: 'eq' as const, value: 'billing', target: 'billing', label: '计费' },
          { id: 'r-gen', field: 'intent', op: 'default' as const, target: 'general', label: '通用' },
        ] } },
        { id: 'tech', type: 'prompt', position: { x: 820, y: 60 }, data: { label: '技术支持专家', kind: 'prompt', contractId: 'tech-answerer', contractVersion: '2.0.1', executionState: 'idle' } },
        { id: 'billing', type: 'prompt', position: { x: 820, y: 220 }, data: { label: '计费顾问', kind: 'prompt', contractId: 'billing-answerer', contractVersion: '1.4.0', executionState: 'idle' } },
        { id: 'general', type: 'prompt', position: { x: 820, y: 380 }, data: { label: '通用助手', kind: 'prompt', contractId: 'general-answerer', contractVersion: '3.1.0', executionState: 'idle' } },
        { id: 'final', type: 'output', position: { x: 1140, y: 220 }, data: { label: '最终答案', kind: 'output', contractId: 'output', contractVersion: '1.0.0', executionState: 'idle' } },
      ],
      edges: [
        { id: 'e1', source: 'classify', target: 'router' },
        { id: 'e2', source: 'router', target: 'tech', sourceHandle: 'technical' },
        { id: 'e3', source: 'router', target: 'billing', sourceHandle: 'billing' },
        { id: 'e4', source: 'router', target: 'general', sourceHandle: 'general' },
        { id: 'e5', source: 'tech', target: 'final' },
        { id: 'e6', source: 'billing', target: 'final' },
        { id: 'e7', source: 'general', target: 'final' },
      ],
    },
    contracts: [
      { id: 'classifier', version: '1.2.0', title: '意图分类器', role: 'system' as const, template: '你是客服意图分类器。判断问题属于 technical / billing / general。用户问题：{{input.query}} 只输出 JSON：{"intent":"...","confidence":0-1}', outputSchema: { type: 'object', properties: { intent: { type: 'string' }, confidence: { type: 'number' } } } },
      { id: 'tech-answerer', version: '2.0.1', title: '技术支持专家', role: 'system' as const, template: '你是资深技术支持工程师，给出可执行排查步骤。问题：{{input.query}} 意图：{{input.intent}}', outputSchema: { type: 'object', properties: { answer: { type: 'string' }, sources: { type: 'array' }, confidence: { type: 'number' } } } },
      { id: 'billing-answerer', version: '1.4.0', title: '计费顾问', role: 'system' as const, template: '你是计费顾问，解释套餐、账单与额度。问题：{{input.query}}', outputSchema: { type: 'object', properties: { answer: { type: 'string' }, sources: { type: 'array' }, confidence: { type: 'number' } } } },
      { id: 'general-answerer', version: '3.1.0', title: '通用助手', role: 'assistant' as const, template: '你是友好的通用 AI 助手。回答：{{input.query}}', outputSchema: { type: 'object', properties: { answer: { type: 'string' }, sources: { type: 'array' }, confidence: { type: 'number' } } } },
      { id: 'output', version: '1.0.0', title: '最终答案', role: 'assistant' as const, template: '{{input.answer}}', outputSchema: { type: 'object' } },
    ],
  };
}

function billingTemplate(): { graph: import('@prompt-flow/core').FlowGraph; contracts: PromptContract[] } {
  const base = techSupportTemplate();
  return {
    graph: {
      nodes: [
        { id: 'bill-classify', type: 'prompt', position: { x: 220, y: 220 }, data: { label: '账单意图识别', kind: 'prompt', contractId: 'classifier', contractVersion: '1.2.0', executionState: 'idle' } },
        { id: 'bill-router', type: 'router', position: { x: 520, y: 220 }, data: { label: '计费路由', kind: 'router', contractId: 'classifier', contractVersion: '1.2.0', executionState: 'idle', routes: [
          { id: 'r-invoice', field: 'intent', op: 'contains' as const, value: '发票', target: 'invoice', label: '发票' },
          { id: 'r-refund', field: 'intent', op: 'default' as const, target: 'billing', label: '账单/退款' },
        ] } },
        { id: 'billing', type: 'prompt', position: { x: 840, y: 140 }, data: { label: '计费顾问', kind: 'prompt', contractId: 'billing-answerer', contractVersion: '1.4.0', executionState: 'idle' } },
        { id: 'invoice', type: 'prompt', position: { x: 840, y: 320 }, data: { label: '发票专员', kind: 'prompt', contractId: 'billing-answerer', contractVersion: '1.4.0', executionState: 'idle' } },
        { id: 'bill-final', type: 'output', position: { x: 1160, y: 220 }, data: { label: '出口', kind: 'output', contractId: 'output', contractVersion: '1.0.0', executionState: 'idle' } },
      ],
      edges: [
        { id: 'be1', source: 'bill-classify', target: 'bill-router' },
        { id: 'be2', source: 'bill-router', target: 'billing' },
        { id: 'be3', source: 'bill-router', target: 'invoice' },
        { id: 'be4', source: 'billing', target: 'bill-final' },
        { id: 'be5', source: 'invoice', target: 'bill-final' },
      ],
    },
    contracts: base.contracts,
  };
}
