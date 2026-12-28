/**
 * createDomHost —— Chrome 扩展 content script 运行在 ISOLATED 世界，
 * 读不到页面主世界的 window.__PROMPT_FLOW_WORKBENCH__。
 * 此 Host 退化为真实 DOM 操作：通过 data-role / data-act 驱动 vanilla Workbench，
 * 并从 DOM 文本轮询运行结果。对任何包含 PromptFlowWorkbench DOM 的页面生效。
 */
import type { ActionResult, AssistantAction, AssistantConfig, AssistantHost } from '@prompt-flow/assistant';
import type { AssistantConfigStore } from '@prompt-flow/assistant';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function q<T extends HTMLElement = HTMLElement>(sel: string): T | null {
  return document.querySelector<T>(sel);
}

function clickAct(act: string): boolean {
  const el = q<HTMLButtonElement>(`[data-act="${act}"]`);
  if (!el) return false;
  el.click();
  return true;
}

function readQuery(): string {
  return q<HTMLTextAreaElement | HTMLInputElement>('[data-role="query"]')?.value ?? '';
}

function setQueryDom(value: string): boolean {
  const el = q<HTMLTextAreaElement | HTMLInputElement>('[data-role="query"]');
  if (!el) return false;
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** 从工作台 DOM 读取状态：状态栏文本 + 节点完成数 */
function readDomStatus(): { running: boolean; completed: number; total: number; tokens: number; statusText: string } {
  const statusText = q('[data-role="status"]')?.textContent?.trim()
    ?? q('.pf-status, .pf-run-status')?.textContent?.trim()
    ?? '';
  const total = document.querySelectorAll('.pf-node, [data-node-id]').length;
  const completed = document.querySelectorAll('.pf-node.is-success, .pf-node[data-state="success"], [data-node-state="success"]').length;
  const tokenMatch = (q('[data-role="tokens"]')?.textContent ?? statusText).match(/(\d[\d,]*)\s*(?:Tokens?|tokens?|Token)/);
  const tokens = tokenMatch ? Number(tokenMatch[1].replace(/,/g, '')) : 0;
  const running = /运行中|执行中|Running|running/i.test(statusText);
  return { running, completed, total, tokens, statusText };
}

async function waitSettled(timeout = 20000): Promise<ReturnType<typeof readDomStatus>> {
  const start = Date.now();
  // 先等 running 出现（点击后状态更新有一帧延迟）
  await sleep(300);
  let s = readDomStatus();
  while (Date.now() - start < timeout) {
    if (!s.running && /成功|完成|success|failed|失败|stopped|停止/i.test(s.statusText)) return s;
    if (!s.running && Date.now() - start > 2500 && s.completed > 0) return s;
    await sleep(300);
    s = readDomStatus();
  }
  return s;
}

export function createDomHost(store: AssistantConfigStore): AssistantHost {
  return {
    getConfig: () => store.get(),
    saveConfig: (patch) => store.save(patch),
    openOptions: () => {
      // content.js 监听该事件并转发 chrome.runtime.openOptionsPage
      document.dispatchEvent(new CustomEvent('pf:assistant-open-settings'));
    },
    getStatus: () => {
      const s = readDomStatus();
      return { running: s.running, completed: s.completed, total: s.total, tokens: s.tokens };
    },
    async execute(action: AssistantAction): Promise<ActionResult> {
      const a = action.args ?? {};
      switch (action.type) {
        case 'set-query': {
          const query = String(a.query ?? '').trim();
          if (!query) return { ok: false, message: '没有识别到要设置的问题内容' };
          const ok = setQueryDom(query);
          await store.save({ defaultQuery: query });
          return ok
            ? { ok: true, message: `已把运行问题设置为：${query}` }
            : { ok: false, message: '当前页面没有找到 PromptFlow 工作台输入框' };
        }
        case 'run-flow': {
          if (!q('[data-act="run"]')) return { ok: false, message: '当前页面未检测到 PromptFlow 工作台（需要包含 [data-act=run]）' };
          clickAct('run');
          const s = await waitSettled();
          return {
            ok: true,
            message: s.statusText
              ? `闭环结束：${s.completed}/${s.total} 节点，${s.tokens || '—'} Tokens（${s.statusText.slice(0, 40)}）`
              : '已触发闭环运行，可在画布查看实时进度',
          };
        }
        case 'reset-flow':
          return clickAct('reset')
            ? { ok: true, message: '已点击重置，图与契约保留' }
            : { ok: false, message: '未找到重置按钮' };
        case 'fit-view':
          return clickAct('fit')
            ? { ok: true, message: '已适配画布视图' }
            : { ok: false, message: '未找到视图适配按钮' };
        case 'set-model': {
          const model = String(a.model ?? '').trim();
          if (!model) return { ok: false, message: '缺少模型名' };
          await store.save({ model });
          // 若工作台有模型选择/输入控件，尝试同步
          const modelInput = q<HTMLInputElement>('[data-role="model"]');
          if (modelInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            setter?.call(modelInput, model);
            modelInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
          return { ok: true, message: `已保存模型为 ${model}（扩展配置即时共享）` };
        }
        case 'set-provider': {
          const patch: Partial<AssistantConfig> = { baseUrl: String(a.baseUrl ?? '') };
          if (a.model) patch.model = String(a.model);
          await store.save(patch);
          return { ok: true, message: `已保存服务地址 ${patch.baseUrl}` };
        }
        case 'set-theme': {
          // 主题是页面主世界状态，隔离世界无法直接调 applyTheme；
          // 尝试点击主题切换控件，否则仅保存偏好。
          const theme = String(a.theme ?? 'light');
          const btn = q<HTMLButtonElement>(`[data-theme="${theme}"], [data-act="theme"][data-value="${theme}"]`);
          if (btn) btn.click();
          await store.save({ locale: store.get().locale });
          document.documentElement.setAttribute('data-pf-theme', theme);
          return { ok: true, message: btn ? `主题已切换为 ${theme}` : `已记录主题偏好 ${theme}（当前页面主题控件不支持外部直接切换）` };
        }
        case 'export-json': {
          // 隔离世界拿不到 engine 实例：尝试点击导出按钮并读剪贴板
          if (clickAct('export')) {
            await sleep(500);
            return { ok: true, message: '已点击工作台「导出 JSON」，若页面支持复制则 JSON 已在剪贴板' };
          }
          return { ok: false, message: '当前页面未提供导出入口' };
        }
        case 'add-node':
        case 'load-template':
          return { ok: false, message: '该操作需要工作台 JS 实例；请在 PromptFlow Demo 主世界中使用页面自带助手' };
        case 'save-config':
          await store.save(a as Partial<AssistantConfig>);
          return { ok: true, message: '助手配置已保存' };
        case 'open-options':
          this.openOptions?.();
          return { ok: true, message: '正在打开完整配置…' };
        case 'explain':
          return {
            ok: true,
            message:
              'PromptFlow 把提示词工程拆成四层：① 版本化 PromptContract（模板/模型/Schema/重试）；② 有向图 FlowGraph（节点与分支边）；③ RunLoop 状态机按拓扑与端口收集输入并调度，未命中分支显式 skipped；④ executionTrace 记录每次尝试的耗时与 Token。在 PromptFlow Demo 页可直接让我「运行闭环」。',
          };
        default:
          return { ok: true, message: '我在，随时告诉我要怎么调整流程～' };
      }
    },
  };
}

/** 页面是否已经存在主世界挂载的助手悬浮球（Demo 场景） */
export function pageHasOwnAssistant(): boolean {
  return !!document.querySelector('.pfa-fab, .pfa-root');
}

/** 复用页面主世界助手：模拟点击其悬浮球进行开合 */
export function togglePageAssistant(open?: boolean): boolean {
  const fab = q<HTMLButtonElement>('.pfa-fab');
  if (!fab) return false;
  const panel = q('.pfa-panel');
  const isOpen = !!panel && panel.classList.contains('open');
  if (open === undefined || open !== isOpen) fab.click();
  return true;
}
