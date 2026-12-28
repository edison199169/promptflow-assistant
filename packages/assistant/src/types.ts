/**
 * @prompt-flow/assistant —— 框架无关 AI 助手的契约类型。
 * 助手是「配置的自然语言入口」：解析用户意图 → 产出可执行动作 →
 * 通过 AssistantHost 驱动 PromptFlowWorkbench / Engine，或经 Chrome 扩展桥接。
 */

/** 助手可调用的配置项（与扩展 Options 页、工作台设置共用同一份结构） */
export interface AssistantConfig {
  /** OpenAI 兼容服务地址，如 https://ark.cn-beijing.volces.com/api/v3 */
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 采样温度 */
  temperature: number;
  /** 是否优先使用真实 LLM；无 apiKey 或请求失败时自动回退本地解析 */
  useLLM: boolean;
  /** 运行闭环时的默认问题 */
  defaultQuery: string;
  /** 闭环 Token 预算 */
  tokenBudget: number;
  /** 助手面板语言 */
  locale: 'zh-CN' | 'en-US';
  /**
   * 自定义提示词工程路线：注入到系统提示词中的用户指令。
   * 非空时会前置/追加到内置动作契约之前，约束助手的角色、边界与执行路线；
   * 但动作仍只能从白名单 JSON 契约中选择，无法越权执行任意代码。
   */
  systemPrompt: string;
}

export const DEFAULT_CONFIG: AssistantConfig = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  useLLM: true,
  defaultQuery: '我的登录接口偶发 500，帮我排查一下',
  tokenBudget: 200000,
  locale: 'zh-CN',
  systemPrompt: '',
};

export type AssistantActionType =
  | 'set-query'
  | 'run-flow'
  | 'reset-flow'
  | 'fit-view'
  | 'set-provider'
  | 'set-model'
  | 'set-theme'
  | 'add-node'
  | 'load-template'
  | 'export-json'
  | 'save-config'
  | 'open-options'
  | 'explain'
  | 'smalltalk';

export interface AssistantAction {
  type: AssistantActionType;
  /** 给用户看的动作描述 */
  label: string;
  /** 动作参数，结构随 type 变化 */
  args?: Record<string, unknown>;
  /** 是否需要用户确认（写配置 / 真实调用等敏感动作） */
  requiresConfirm?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  at: number;
  actions?: AssistantAction[];
  /** 本条消息是否由本地兜底解析产生 */
  fallback?: boolean;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  /** 动作执行后可附带的数据，如导出的 JSON 文本、运行摘要 */
  detail?: string;
}

/** 助手对宿主（工作台 / 扩展 content script）的依赖倒置接口 */
export interface AssistantHost {
  /** 读取当前配置 */
  getConfig(): AssistantConfig;
  /** 持久化配置（chrome.storage / localStorage） */
  saveConfig(patch: Partial<AssistantConfig>): Promise<AssistantConfig>;
  /** 执行一个已解析动作 */
  execute(action: AssistantAction): Promise<ActionResult>;
  /** 可选：打开完整配置页（Chrome 扩展 Options / 内嵌设置） */
  openOptions?(): void;
  /** 可选：运行状态探测 */
  getStatus?(): { running: boolean; completed: number; total: number; tokens: number };
}

export interface AssistantOptions {
  host?: AssistantHost;
  config?: Partial<AssistantConfig>;
  /** 配置持久化 key（非扩展环境使用 localStorage） */
  storageKey?: string;
  /** 面板初始是否打开 */
  open?: boolean;
  /** 挂载标题 */
  title?: string;
}
