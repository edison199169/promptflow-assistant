/**
 * content script 包入口（被 vite.extension.config.ts 打成 IIFE）。
 * 暴露到 window.PromptFlowAssistant，供 content/content.js 在隔离世界中调用；
 * 同时也可被普通页面直接 <script> 引用做独立调试。
 */
import '@prompt-flow/assistant/styles.css';
import {
  PromptAssistant,
  AssistantConfigStore,
  createWorkbenchHost,
  parseIntent,
  type AssistantHost,
} from '@prompt-flow/assistant';
import { PromptFlowWorkbench } from '@prompt-flow/vanilla';
import '@prompt-flow/vanilla/styles.css';
import { createDomHost, pageHasOwnAssistant, togglePageAssistant } from './dom-host';

export {
  PromptAssistant,
  AssistantConfigStore,
  createWorkbenchHost,
  createDomHost,
  pageHasOwnAssistant,
  togglePageAssistant,
  parseIntent,
  PromptFlowWorkbench,
  type AssistantHost,
};

/** 在当前页面挂载助手；主世界有工作台实例时走 JS 桥接，否则降级 DOM Host */
export function mountAssistant(): PromptAssistant {
  const wb = (window as unknown as { __PROMPT_FLOW_WORKBENCH__?: PromptFlowWorkbench }).__PROMPT_FLOW_WORKBENCH__;
  const store = new AssistantConfigStore(undefined, 'promptflow.assistant.config');
  const host: AssistantHost = wb
    ? createWorkbenchHost(() => {
        // 每次动作执行时重新读取，兼容工作台晚于助手挂载的页面
        return (window as unknown as { __PROMPT_FLOW_WORKBENCH__?: PromptFlowWorkbench }).__PROMPT_FLOW_WORKBENCH__ ?? wb ?? null;
      }, store)
    : createDomHost(store);
  const assistant = new PromptAssistant(document.body, { host, storageKey: 'promptflow.assistant.config' });
  void store.load();
  (window as unknown as { __PROMPT_FLOW_ASSISTANT__?: PromptAssistant }).__PROMPT_FLOW_ASSISTANT__ = assistant;
  return assistant;
}

declare global {
  interface Window {
    PromptFlowAssistant?: {
      mountAssistant: typeof mountAssistant;
      PromptAssistant: typeof PromptAssistant;
      AssistantConfigStore: typeof AssistantConfigStore;
      createWorkbenchHost: typeof createWorkbenchHost;
      PromptFlowWorkbench: typeof PromptFlowWorkbench;
    };
  }
}

// IIFE 名称 PromptFlowAssistant 会挂到 globalThis；额外保证 window 上可用
if (typeof window !== 'undefined') {
  window.PromptFlowAssistant = {
    mountAssistant,
    PromptAssistant,
    AssistantConfigStore,
    createWorkbenchHost,
    PromptFlowWorkbench,
  };
}
