import { AssistantConfigStore } from './config';
import { parseIntent } from './parser';
import type { ActionResult, AssistantAction, AssistantHost, AssistantOptions, ChatMessage } from './types';

const uid = () => `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/**
 * PromptAssistant —— 框架无关的悬浮 AI 助手。
 * 只依赖 DOM + AssistantHost；在 Vue/React/Vanilla 页面与 Chrome 扩展 content script 中表现一致。
 */
export class PromptAssistant {
  private host: AssistantHost;
  private store: AssistantConfigStore;
  private root: HTMLElement;
  private panel: HTMLElement | null = null;
  private open = false;
  private busy = false;
  private messages: ChatMessage[] = [];
  private title: string;
  private unsubConfig?: () => void;

  constructor(container: HTMLElement | string, options: AssistantOptions = {}) {
    const el = typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
    if (!el) throw new Error('[PromptAssistant] container not found');
    this.root = document.createElement('div');
    this.root.className = 'pfa-root';
    el.appendChild(this.root);

    this.store = options.host
      ? new AssistantConfigStore(options.config, options.storageKey)
      : new AssistantConfigStore(options.config, options.storageKey);
    this.host = options.host ?? this.createFallbackHost();
    this.title = options.title ?? 'PromptFlow AI 助手';
    this.open = options.open ?? false;

    this.messages.push({
      id: uid(),
      role: 'assistant',
      at: Date.now(),
      text: '你好，我是 PromptFlow AI 助手 🧠 可以用自然语言帮你改问题、运行闭环、切换模型/主题、增删节点、导出 JSON。\n\n试试：「把问题改成退款没到账，然后运行闭环」',
    });
    void this.store.load().then(() => {
      this.unsubConfig = this.store.subscribe(() => this.renderSettings());
    });
    this.renderFab();
    if (this.open) this.toggle(true);
  }

  /** 未注入 workbench 时的兜底 Host：只保存配置 + 本地解析说明 */
  private createFallbackHost(): AssistantHost {
    return {
      getConfig: () => this.store.get(),
      saveConfig: (patch) => this.store.save(patch),
      async execute(action: AssistantAction): Promise<ActionResult> {
        return { ok: true, message: `（未连接工作台）已记录动作：${action.label}` };
      },
      openOptions: () => this.openSettings(),
    };
  }

  /* ---------------- 外壳 ---------------- */
  private renderFab() {
    const fab = document.createElement('button');
    fab.className = 'pfa-fab';
    fab.innerHTML = '<span class="pfa-fab-ic">🤖</span><span class="pfa-fab-tip">AI 助手</span>';
    fab.addEventListener('click', () => this.toggle());
    this.root.appendChild(fab);
  }

  toggle(force?: boolean) {
    this.open = force ?? !this.open;
    if (this.open && !this.panel) this.mountPanel();
    if (this.panel) this.panel.classList.toggle('pfa-open', this.open);
    if (this.open) {
      setTimeout(() => this.panel?.querySelector<HTMLTextAreaElement>('.pfa-input')?.focus(), 120);
      this.scrollMessages();
    }
  }

  destroy() {
    this.unsubConfig?.();
    this.root.remove();
  }

  /* ---------------- 面板 ---------------- */
  private mountPanel() {
    const panel = document.createElement('section');
    panel.className = 'pfa-panel';
    panel.innerHTML = `
      <header class="pfa-head">
        <div class="pfa-head-l"><span class="pfa-logo">P</span>
          <div><b>${esc(this.title)}</b><small data-role="cfg-state">本地规则模式</small></div>
        </div>
        <div class="pfa-head-r">
          <button class="pfa-icon" data-pfa="settings" title="助手配置">⚙️</button>
          <button class="pfa-icon" data-pfa="close" title="收起">✕</button>
        </div>
      </header>
      <div class="pfa-body" data-role="messages"></div>
      <div class="pfa-settings" data-role="settings" hidden></div>
      <footer class="pfa-foot">
        <div class="pfa-quick">
          <button data-quick="运行闭环">▶ 运行闭环</button>
          <button data-quick="解释一下整条流程">❓ 解释流程</button>
          <button data-quick="切换到极光主题">🎨 极光主题</button>
          <button data-quick="导出 JSON">⬇ 导出</button>
        </div>
        <div class="pfa-input-row">
          <textarea class="pfa-input" rows="1" placeholder="告诉助手要怎么调整流程…（Enter 发送，Shift+Enter 换行）"></textarea>
          <button class="pfa-send" data-pfa="send" title="发送">➤</button>
        </div>
      </footer>`;
    this.root.appendChild(panel);
    this.panel = panel;

    panel.querySelector('[data-pfa="close"]')!.addEventListener('click', () => this.toggle(false));
    panel.querySelector('[data-pfa="settings"]')!.addEventListener('click', () => this.openSettings());
    panel.querySelector('[data-pfa="send"]')!.addEventListener('click', () => void this.onSend());
    panel.querySelector<HTMLTextAreaElement>('.pfa-input')!.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void this.onSend(); }
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-quick]').forEach((b) =>
      b.addEventListener('click', () => {
        const input = panel.querySelector<HTMLTextAreaElement>('.pfa-input')!;
        input.value = b.dataset.quick!;
        void this.onSend();
      }),
    );
    this.renderMessages();
    this.renderSettings();
  }

  /* ---------------- 消息流 ---------------- */
  private renderMessages() {
    const box = this.panel?.querySelector<HTMLElement>('[data-role="messages"]');
    if (!box) return;
    box.innerHTML = this.messages.map((m) => this.messageHTML(m)).join('');
    box.querySelectorAll<HTMLButtonElement>('[data-action-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const msgId = btn.closest<HTMLElement>('[data-msg-id]')?.dataset.msgId!;
        const idx = Number(btn.dataset.actionIdx);
        const msg = this.messages.find((x) => x.id === msgId);
        const action = msg?.actions?.[idx];
        if (!action) return;
        btn.disabled = true;
        btn.textContent = '执行中…';
        const result = await this.host.execute(action);
        this.pushAssistant(`${result.ok ? '✅' : '⚠️'} ${result.message}${result.detail ? `\n\n\`\`\`json\n${truncate(result.detail, 2400)}\n\`\`\`` : ''}`);
      });
    });
    this.scrollMessages();
  }

  private messageHTML(m: ChatMessage): string {
    if (m.role === 'user') {
      return `<div class="pfa-msg user" data-msg-id="${m.id}"><div class="pfa-bubble user">${renderRich(m.text)}</div></div>`;
    }
    const actions = (m.actions ?? []).map((a, i) =>
      `<button class="pfa-action" data-action-idx="${i}">${a.requiresConfirm ? '⚠️ ' : '▶ '}${esc(a.label)}</button>`).join('');
    const tag = m.fallback ? '<span class="pfa-tag">本地解析</span>' : '<span class="pfa-tag llm">LLM</span>';
    return `<div class="pfa-msg assistant" data-msg-id="${m.id}">
      <div class="pfa-avatar">🤖</div>
      <div class="pfa-bubble assistant">${renderRich(m.text)}
        ${actions ? `<div class="pfa-actions">${actions}</div>` : ''}
        <div class="pfa-meta">${tag}<time>${new Date(m.at).toLocaleTimeString('zh-CN', { hour12: false })}</time></div>
      </div></div>`;
  }

  private scrollMessages() {
    const box = this.panel?.querySelector<HTMLElement>('[data-role="messages"]');
    if (box) box.scrollTop = box.scrollHeight;
  }

  private pushAssistant(text: string, actions?: AssistantAction[], fallback = false) {
    this.messages.push({ id: uid(), role: 'assistant', text, actions, fallback, at: Date.now() });
    this.renderMessages();
  }

  /* ---------------- 发送与解析 ---------------- */
  private async onSend() {
    if (this.busy) return;
    const input = this.panel?.querySelector<HTMLTextAreaElement>('.pfa-input');
    const text = input?.value.trim();
    if (!text || !input) return;
    input.value = '';
    input.style.height = 'auto';
    this.messages.push({ id: uid(), role: 'user', text, at: Date.now() });
    this.renderMessages();
    this.setBusy(true);

    try {
      const config = this.host.getConfig();
      const result = await parseIntent(text, config);
      this.pushAssistant(result.reply, result.actions, result.source === 'local');
      // 无副作用的常用动作（改问题 / 运行 / 重置 / 适配 / 解释 / 切换主题与模型）按序自动执行；
      // 导出、加节点、加载模板、打开配置页等会改变结构或产生下载/跳转的动作保留确认卡片，避免误操作。
      const auto = result.actions.filter((a) => AUTO_TYPES.has(a.type));
      for (const action of auto) {
        const r = await this.host.execute(action);
        this.pushAssistant(`${r.ok ? '✅' : '⚠️'} ${r.message}${r.detail ? `\n\n\`\`\`json\n${truncate(r.detail, 2400)}\n\`\`\`` : ''}`);
      }
    } catch (err) {
      this.pushAssistant(`解析失败：${(err as Error).message}。你仍可点击快捷按钮运行闭环。`);
    } finally {
      this.setBusy(false);
    }
  }

  private setBusy(b: boolean) {
    this.busy = b;
    const btn = this.panel?.querySelector<HTMLButtonElement>('[data-pfa="send"]');
    if (btn) { btn.disabled = b; btn.textContent = b ? '…' : '➤'; }
    let typing = this.panel?.querySelector<HTMLElement>('.pfa-typing');
    const box = this.panel?.querySelector<HTMLElement>('[data-role="messages"]');
    if (b && box && !typing) {
      typing = document.createElement('div');
      typing.className = 'pfa-msg assistant pfa-typing';
      typing.innerHTML = '<div class="pfa-avatar">🤖</div><div class="pfa-bubble assistant"><span class="pfa-dots"><i></i><i></i><i></i></span></div>';
      box.appendChild(typing);
      this.scrollMessages();
    } else if (!b) {
      typing?.remove();
    }
  }

  /* ---------------- 配置面板 ---------------- */
  openSettings() {
    if (!this.panel) this.toggle(true);
    const box = this.panel?.querySelector<HTMLElement>('[data-role="settings"]');
    const msg = this.panel?.querySelector<HTMLElement>('[data-role="messages"]');
    if (box) { box.hidden = false; msg?.setAttribute('hidden', ''); this.renderSettings(); }
  }

  closeSettings() {
    const box = this.panel?.querySelector<HTMLElement>('[data-role="settings"]');
    const msg = this.panel?.querySelector<HTMLElement>('[data-role="messages"]');
    if (box) box.hidden = true;
    msg?.removeAttribute('hidden');
  }

  private renderSettings() {
    const box = this.panel?.querySelector<HTMLElement>('[data-role="settings"]');
    const state = this.panel?.querySelector<HTMLElement>('[data-role="cfg-state"]');
    if (!box) return;
    const c = this.host.getConfig();
    if (state) state.textContent = c.apiKey && c.useLLM ? `LLM · ${c.model}` : '本地规则模式';
    box.innerHTML = `
      <div class="pfa-set-head"><b>助手配置</b><button class="pfa-icon" data-cfg="back" title="返回对话">←</button></div>
      <label class="pfa-field"><span>服务地址（OpenAI 兼容）</span>
        <input data-cfg="baseUrl" value="${esc(c.baseUrl)}" placeholder="https://ark.cn-beijing.volces.com/api/v3"/></label>
      <label class="pfa-field"><span>API Key</span>
        <input data-cfg="apiKey" type="password" value="${esc(c.apiKey)}" placeholder="sk-...（仅存于本地 / chrome.storage）"/></label>
      <label class="pfa-field"><span>模型</span>
        <input data-cfg="model" value="${esc(c.model)}" placeholder="doubao-pro / gpt-4o-mini"/></label>
      <div class="pfa-row2">
        <label class="pfa-field"><span>温度</span>
          <input data-cfg="temperature" type="number" step="0.1" min="0" max="2" value="${c.temperature}"/></label>
        <label class="pfa-field"><span>Token 预算</span>
          <input data-cfg="tokenBudget" type="number" step="10000" min="1000" value="${c.tokenBudget}"/></label>
      </div>
      <label class="pfa-field"><span>默认运行问题</span>
        <textarea data-cfg="defaultQuery" rows="2">${esc(c.defaultQuery)}</textarea></label>
      <label class="pfa-field"><span>🧭 自定义提示词工程路线（系统提示词）</span>
        <textarea data-cfg="systemPrompt" rows="4" placeholder="例如：你是严谨的客服流程编排专家；只允许沿技术支持/退款两条路线推进；每次运行前先校验问题分类，输出需给出节点命中原因……">${esc(c.systemPrompt ?? '')}</textarea>
        <small class="pfa-hint">保存后，该路线会作为最高优先级指令注入助手；动作仍受白名单约束。</small></label>
      <label class="pfa-check"><input data-cfg="useLLM" type="checkbox" ${c.useLLM ? 'checked' : ''}/> <span>优先调用真实 LLM（失败自动回退本地解析）</span></label>
      <div class="pfa-set-actions">
        <button class="pfa-primary" data-cfg="save">💾 保存配置</button>
        <button class="pfa-ghost" data-cfg="options">🧩 完整扩展配置页</button>
      </div>
      <p class="pfa-note">配置保存在浏览器 localStorage（扩展中为 chrome.storage.local），不会上传到任何第三方服务器；请求直接发往你填写的模型服务。</p>`;

    box.querySelector('[data-cfg="back"]')?.addEventListener('click', () => this.closeSettings());
    box.querySelector('[data-cfg="save"]')?.addEventListener('click', async () => {
      const get = (k: string) => box.querySelector<HTMLInputElement>(`[data-cfg="${k}"]`)?.value ?? '';
      const patch = {
        baseUrl: get('baseUrl').trim(),
        apiKey: get('apiKey').trim(),
        model: get('model').trim(),
        temperature: Number(get('temperature')) || 0.2,
        tokenBudget: Number(get('tokenBudget')) || 200000,
        defaultQuery: get('defaultQuery').trim(),
        systemPrompt: get('systemPrompt').trim(),
        useLLM: box.querySelector<HTMLInputElement>('[data-cfg="useLLM"]')!.checked,
      };
      await this.host.saveConfig(patch);
      (this.host as AssistantHost & { applyRuntimeConfig?: (p: typeof patch) => void }).applyRuntimeConfig?.(patch);
      this.closeSettings();
      this.pushAssistant('✅ 配置已保存。现在可以让我「运行闭环」或「切换模型」了。');
    });
    box.querySelector('[data-cfg="options"]')?.addEventListener('click', () => this.host.openOptions?.());
  }
}

const AUTO_TYPES = new Set(['set-query', 'run-flow', 'reset-flow', 'fit-view', 'explain', 'smalltalk', 'set-theme', 'set-model']);

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + '\n…（已截断）' : s;
}

/** 极简 Markdown 渲染：转义后支持 ``` 代码块、行内 `code`、换行 */
function renderRich(text: string): string {
  const parts = esc(text).split(/```(?:json)?\n?([\s\S]*?)```/g);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 1) {
      out += `<pre class="pfa-code">${parts[i].replace(/\n$/, '')}</pre>`;
    } else {
      out += parts[i]
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\n/g, '<br/>');
    }
  }
  return out;
}
