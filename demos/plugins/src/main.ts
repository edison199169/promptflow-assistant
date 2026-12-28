import '@prompt-flow/vanilla/styles.css';
import './plugin-lab.css';
import { PromptFlowWorkbench, type PromptFlowPlugin } from '@prompt-flow/vanilla';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';
import {
  echoExecutorPlugin,
  answerRequiredValidatorPlugin,
  auroraThemePlugin,
  approvalNodePlugin,
  pluginLabList,
  type PluginId,
} from './plugin-samples';

/**
 * 插件化配置 Demo（插件实验室）
 * -------------------------------------------------------------
 * 左侧勾选插件 → 右侧用“选中的插件清单”重新挂载同一个
 * PromptFlowWorkbench，加载同一份 demoGraph / demoContracts。
 * 这正是“框架无关 + 插件化配置”的运行时演示：
 * 插件只是普通对象，通过 registry 的五个注册口扩展内核。
 */

// 内置插件始终启用（否则没有节点类型与 mock 执行器，流程无法运行）
const builtinAlwaysOn: PromptFlowPlugin[] = sharedPlugins;

const optionalPlugins: Record<Exclude<PluginId, 'builtin' | 'mock'>, PromptFlowPlugin> = {
  echo: echoExecutorPlugin,
  validator: answerRequiredValidatorPlugin,
  theme: auroraThemePlugin,
  approval: approvalNodePlugin,
};

// 内置卡片对应的插件已在 sharedPlugins 中；mock 同样由 sharedPlugins 提供
const alwaysEnabled = new Set<PluginId>(['builtin', 'mock']);
const selected = new Set<PluginId>(pluginLabList.map((p) => p.id));

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <div id="lab">
    <header class="lab-topbar">
      <div class="lab-brand">
        <span class="lab-brand-mark">P</span>
        <div>
          PromptFlow 插件实验室
          <small>PLUGIN-DRIVEN · FRAMEWORK-AGNOSTIC · ONE CORE</small>
        </div>
      </div>
      <div class="lab-top-actions">
        <button class="lab-btn" data-lab="toggle-all">全选插件</button>
        <button class="lab-btn lab-btn-primary" data-lab="rerun">↻ 应用并重新挂载</button>
      </div>
    </header>
    <main class="lab-body">
      <aside class="lab-console">
        <div class="lab-section-title">插件注册口 · Plugin Registry</div>
        <p class="lab-hint">
          勾选要启用的插件，点击右上角「应用并重新挂载」。右侧工作台会用新的插件清单重建内核，
          同一份流程图与版本化契约保持不变。
        </p>
        <div data-role="plugin-list"></div>
        <div class="lab-status" data-role="status"></div>
      </aside>
      <section class="lab-stage">
        <div id="workbench-host"></div>
      </section>
    </main>
    <div class="lab-toast" data-role="toast"></div>
  </div>
`;

const listEl = app.querySelector<HTMLDivElement>('[data-role="plugin-list"]')!;
const statusEl = app.querySelector<HTMLDivElement>('[data-role="status"]')!;
const hostEl = app.querySelector<HTMLDivElement>('#workbench-host')!;
const toastEl = app.querySelector<HTMLDivElement>('[data-role="toast"]')!;

let workbench: PromptFlowWorkbench | null = null;
let toastTimer = 0;

function showToast(message: string) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function renderCards() {
  listEl.innerHTML = pluginLabList
    .map((p) => {
      const on = selected.has(p.id);
      const locked = alwaysEnabled.has(p.id);
      return `
        <button class="plugin-card ${on ? 'on' : ''}" data-plugin="${p.id}" aria-pressed="${on}">
          <span class="plugin-check">${on ? '✓' : ''}</span>
          <span class="plugin-card-head">
            <span class="plugin-card-name">${p.label}</span>
            ${locked ? '<span class="plugin-card-ver">CORE</span>' : `<span class="plugin-card-ver">${p.id}</span>`}
          </span>
          <span class="plugin-card-desc">${p.description}</span>
          <span class="plugin-card-source">${p.source}</span>
        </button>
      `;
    })
    .join('');

  listEl.querySelectorAll<HTMLButtonElement>('[data-plugin]').forEach((card) => {
    card.addEventListener('click', () => {
      const id = card.dataset.plugin as PluginId;
      if (alwaysEnabled.has(id)) {
        showToast('内置节点与 Mock 执行器为内核基线插件，始终启用');
        return;
      }
      if (selected.has(id)) selected.delete(id);
      else selected.add(id);
      renderCards();
      renderStatus();
    });
  });
}

function activePlugins(): PromptFlowPlugin[] {
  const extras = (Object.keys(optionalPlugins) as Array<keyof typeof optionalPlugins>)
    .filter((id) => selected.has(id as PluginId))
    .map((id) => optionalPlugins[id]);
  return [...builtinAlwaysOn, ...extras];
}

function renderStatus(mounted = false, pluginCount = activePlugins().length) {
  const extras = (Object.keys(optionalPlugins) as Array<keyof typeof optionalPlugins>).filter((id) =>
    selected.has(id as PluginId),
  );
  statusEl.innerHTML = `
    当前启用 <b>${pluginCount}</b> 个插件：基线 <span class="ok">builtin + mock + guard + trace</span>${
      extras.length ? `，扩展 <b>${extras.join(' / ')}</b>` : '，未启用扩展插件'
    }<br/>
    ${mounted ? '<span class="ok">● 工作台已按当前插件清单挂载</span>' : '调整勾选后点击「应用并重新挂载」生效'}
  `;
}

function mountWorkbench() {
  const plugins = activePlugins();
  workbench?.destroy();
  hostEl.innerHTML = '';
  workbench = new PromptFlowWorkbench(hostEl, {
    graph: structuredClone(demoGraph),
    contracts: demoContracts,
    plugins,
    query: '我的登录接口偶发 500，帮我排查一下',
    title: '插件化配置 Demo',
    compact: true,
  });
  // 让工作台填满舞台
  const root = hostEl.querySelector<HTMLElement>('.pf-root');
  if (root) root.style.height = '100%';
  renderStatus(true, plugins.length);
  showToast(`已挂载 ${plugins.length} 个插件`);
}

app.querySelector<HTMLButtonElement>('[data-lab="rerun"]')!.addEventListener('click', mountWorkbench);
app.querySelector<HTMLButtonElement>('[data-lab="toggle-all"]')!.addEventListener('click', (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  const allOptionalOn = (Object.keys(optionalPlugins) as PluginId[]).every((id) => selected.has(id));
  if (allOptionalOn) {
    (Object.keys(optionalPlugins) as PluginId[]).forEach((id) => selected.delete(id));
    btn.textContent = '全选插件';
  } else {
    pluginLabList.forEach((p) => selected.add(p.id));
    btn.textContent = '清空扩展';
  }
  renderCards();
  renderStatus();
});

renderCards();
mountWorkbench();
