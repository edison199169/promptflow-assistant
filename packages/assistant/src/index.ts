import './styles.css';

export { PromptAssistant } from './assistant';
export { AssistantConfigStore, hasChromeStorage } from './config';
export { parseIntent, parseLocally, parseWithLLM } from './parser';
export { createWorkbenchHost } from './host-workbench';
export {
  DEFAULT_CONFIG,
  type AssistantConfig,
  type AssistantAction,
  type AssistantActionType,
  type AssistantHost,
  type AssistantOptions,
  type ChatMessage,
  type ActionResult,
} from './types';

import { PromptAssistant } from './assistant';
import type { AssistantOptions } from './types';

/** 一键挂载悬浮 AI 助手到任意容器（默认 body） */
export function createAssistant(container?: HTMLElement | string, options?: AssistantOptions) {
  return new PromptAssistant(container ?? document.body, options);
}
