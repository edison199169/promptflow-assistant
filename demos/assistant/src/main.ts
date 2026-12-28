import '@prompt-flow/vanilla/styles.css';
import { PromptFlowWorkbench } from '@prompt-flow/vanilla';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';
import {
  AssistantConfigStore,
  createAssistant,
  createWorkbenchHost,
} from '@prompt-flow/assistant';
import '@prompt-flow/assistant/styles.css';

const app = document.querySelector<HTMLDivElement>('#app')!;

// 1) 挂载框架无关工作台（与 Vanilla Demo 同一套引擎 / 图 / 契约 / 插件）
const workbench = new PromptFlowWorkbench(app, {
  title: 'PromptFlow · AI 助手驱动',
  graph: demoGraph,
  contracts: demoContracts,
  plugins: sharedPlugins,
  query: '用户登录后访问订单中心偶发 500，帮我排查可能原因并给出处理建议',
});

// 暴露给 Chrome 扩展 content script / 自动化测试
declare global {
  interface Window {
    __PROMPT_FLOW_WORKBENCH__?: PromptFlowWorkbench;
    __PROMPT_FLOW_STORE__?: AssistantConfigStore;
  }
}
window.__PROMPT_FLOW_WORKBENCH__ = workbench;

// 2) 助手配置（扩展中由 chrome.storage.local 提供同一份 schema）
const store = new AssistantConfigStore(undefined, 'promptflow.assistant.config');
window.__PROMPT_FLOW_STORE__ = store;

// 3) 用工作台 Host 挂载悬浮 AI 助手
const host = createWorkbenchHost(() => window.__PROMPT_FLOW_WORKBENCH__, store);
const assistant = createAssistant(document.body, { host, storageKey: 'promptflow.assistant.config' });

// 扩展/调试钩子
(window as unknown as { __PROMPT_FLOW_ASSISTANT__?: typeof assistant }).__PROMPT_FLOW_ASSISTANT__ = assistant;

// 配置变化时同步 token 预算等到工作台
void store.load().then((cfg) => {
  workbench.applyConfig(cfg);
  store.subscribe((next) => workbench.applyConfig(next));
});
