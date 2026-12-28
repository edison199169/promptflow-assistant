import type { AssistantAction, AssistantConfig } from './types';

/**
 * 意图解析：优先调用 OpenAI 兼容 Chat Completions（可接火山方舟 / OpenAI / 任意网关），
 * 让模型输出严格 JSON 动作计划；无 Key、网络失败或 JSON 非法时，回退到本地规则解析。
 * 所有动作都在白名单内，模型只能选择 action 枚举，无法执行任意代码。
 */

const ACTION_SCHEMA_HINT = `
你是 PromptFlow 提示词流程工作台的内置 AI 助手。把用户的中文/英文指令解析成一个 JSON 对象：
{"reply": "给用户的简短中文回复", "actions": [{"type": "<动作类型>", "label": "动作中文描述", "args": {}}]}
可用动作类型（只能从这里选）：
- set-query: 修改运行问题，args: {"query": string}
- run-flow: 运行闭环（无参数）
- reset-flow: 重置运行状态（无参数）
- fit-view: 适配画布视图（无参数）
- set-model: 切换模型，args: {"model": string}
- set-provider: 切换服务地址，args: {"baseUrl": string, "model"?: string}
- set-theme: 切换主题，args: {"theme": "aurora"|"midnight"|"light"}
- add-node: 添加节点，args: {"kind": "prompt"|"router"|"tool"|"output", "label"?: string}
- load-template: 加载示例流程模板，args: {"template": "tech-support"|"billing"|"empty"}
- export-json: 导出当前流程 JSON（无参数）
- save-config: 保存助手配置，args 为 AssistantConfig 字段子集
- open-options: 打开完整配置页（无参数）
- explain: 解释当前流程/结果，args: {"topic"?: string}
- smalltalk: 闲聊或无法归类（无参数）
规则：
1. 一次可以返回多个动作，例如「把问题改成退款并运行」→ set-query + run-flow。
2. 无法确定时用 explain 或 smalltalk，不要编造参数。
3. 只输出 JSON，不要 Markdown 代码块。`;

/** 组合系统提示词：用户自定义的提示词工程路线优先，内置动作 JSON 契约兜底输出格式。 */
function buildSystemPrompt(config: AssistantConfig): string {
  const custom = config.systemPrompt?.trim();
  if (!custom) return ACTION_SCHEMA_HINT;
  return `${custom}\n\n请在遵守上述自定义路线的前提下，严格按照下面的动作契约输出 JSON：\n${ACTION_SCHEMA_HINT}`;
}

const ALLOWED_TYPES = new Set<AssistantAction['type']>([
  'set-query', 'run-flow', 'reset-flow', 'fit-view', 'set-provider', 'set-model',
  'set-theme', 'add-node', 'load-template', 'export-json', 'save-config',
  'open-options', 'explain', 'smalltalk',
]);

function sanitizeActions(raw: unknown): AssistantAction[] {
  if (!Array.isArray(raw)) return [];
  const out: AssistantAction[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const type = String(a.type ?? '') as AssistantAction['type'];
    if (!ALLOWED_TYPES.has(type)) continue;
    const args = (a.args ?? {}) as Record<string, unknown>;
    const label = typeof a.label === 'string' && a.label.trim() ? a.label : defaultLabel(type, args);
    out.push({ type, label, args });
  }
  return out;
}

function defaultLabel(type: AssistantAction['type'], args?: Record<string, unknown>): string {
  switch (type) {
    case 'set-query': return `把运行问题改为「${String(args?.query ?? '').slice(0, 30)}」`;
    case 'run-flow': return '运行提示词闭环';
    case 'reset-flow': return '重置运行状态';
    case 'fit-view': return '适配画布视图';
    case 'set-model': return `切换模型为 ${String(args?.model ?? '')}`;
    case 'set-provider': return `切换服务地址 ${String(args?.baseUrl ?? '')}`;
    case 'set-theme': return `切换主题为 ${String(args?.theme ?? '')}`;
    case 'add-node': return `添加 ${String(args?.kind ?? 'prompt')} 节点`;
    case 'load-template': return `加载模板 ${String(args?.template ?? '')}`;
    case 'export-json': return '导出流程 JSON';
    case 'save-config': return '保存助手配置';
    case 'open-options': return '打开完整配置页';
    case 'explain': return '解释当前流程';
    default: return '与助手对话';
  }
}

export interface ParseResult {
  reply: string;
  actions: AssistantAction[];
  source: 'llm' | 'local';
}

/** 调用 OpenAI 兼容接口；失败抛错由上层回退 */
export async function parseWithLLM(text: string, config: AssistantConfig): Promise<ParseResult> {
  if (!config.apiKey) throw new Error('missing apiKey');
  const url = config.baseUrl.replace(/\/$/, '') + '/chat/completions';
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model,
      temperature: config.temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt(config) },
        { role: 'user', content: text },
      ],
    }),
  });
  if (!resp.ok) throw new Error(`LLM HTTP ${resp.status}`);
  const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content ?? '{}';
  const parsed = JSON.parse(content) as { reply?: string; actions?: unknown };
  const actions = sanitizeActions(parsed.actions);
  return {
    reply: parsed.reply?.trim() || (actions.length ? '我已为你准备好以下操作：' : '我没解析出可执行动作，换个说法试试？'),
    actions,
    source: 'llm',
  };
}

/** 本地确定性规则解析（无网络 / 无 Key / LLM 失败时的兜底，也保证 Demo 开箱可用） */
export function parseLocally(text: string): ParseResult {
  const t = text.trim();
  const lower = t.toLowerCase();
  const actions: AssistantAction[] = [];
  const has = (...keys: string[]) => keys.some((k) => lower.includes(k.toLowerCase()));

  // 1) 先抽取「把问题/query 改成 X」——非贪婪并在动作连接词（然后/再/，/并）处截止
  const queryMatch = t.match(/(?:问题|query|输入(?:框)?|话术)\s*(?:改(?:成|为)?|设置为|换成|是|：|:)\s*[「"']?([\s\S]*?)(?:」|"|'|$|，|,|。|；|;|\s*(?:然后|接着|随后|并|再|顺便)\s*)/i);
  if (queryMatch && queryMatch[1] && queryMatch[1].trim().length >= 2) {
    const query = queryMatch[1].trim();
    actions.push({ type: 'set-query', label: defaultLabel('set-query', { query }), args: { query } });
  }

  // 2) 模型 / Provider 配置
  const modelMatch = t.match(/(?:模型|model)\s*(?:切(?:换|到|成)?|设置为|换成|改成|是|：|:)\s*([a-zA-Z0-9._\-/]+)/i);
  if (modelMatch && modelMatch[1] && !/^(切换|改成)$/.test(modelMatch[1])) {
    actions.push({ type: 'set-model', label: defaultLabel('set-model', { model: modelMatch[1] }), args: { model: modelMatch[1] } });
  }
  const urlMatch = t.match(/https?:\/\/[^\s，。；;]+/);
  if (has('服务地址', 'baseurl', '接口地址', 'provider', 'endpoint') && urlMatch) {
    actions.push({ type: 'set-provider', label: defaultLabel('set-provider', { baseUrl: urlMatch[0] }), args: { baseUrl: urlMatch[0] } });
  }

  // 3) 主题
  if (has('主题', '换肤', '皮肤', 'theme', '极光')) {
    let theme = 'aurora';
    if (has('午夜', '深色', '暗色', 'midnight', 'dark')) theme = 'midnight';
    if (has('默认', '浅色', 'light', '恢复')) theme = 'light';
    actions.push({ type: 'set-theme', label: defaultLabel('set-theme', { theme }), args: { theme } });
  }

  // 4) 模板 / 新增节点
  if (has('计费模板', 'billing 模板', '账单流程')) {
    actions.push({ type: 'load-template', label: defaultLabel('load-template', { template: 'billing' }), args: { template: 'billing' } });
  } else if (has('空白流程', '清空画布', 'empty template')) {
    actions.push({ type: 'load-template', label: defaultLabel('load-template', { template: 'empty' }), args: { template: 'empty' } });
  } else if (has('技术支持模板', '默认模板', 'tech-support', '示例流程', '重置模板')) {
    actions.push({ type: 'load-template', label: defaultLabel('load-template', { template: 'tech-support' }), args: { template: 'tech-support' } });
  }
  const addMatch = t.match(/(?:添加|新增|加一个|插入)\s*(?:一个)?\s*(提示词|契约|路由|分支|工具|检索|输出|节点)?/);
  if (addMatch && has('添加', '新增', '插入', '加一个')) {
    const word = addMatch[1] ?? '';
    const kind = word.includes('路由') || word.includes('分支') ? 'router'
      : word.includes('工具') || word.includes('检索') ? 'tool'
        : word.includes('输出') ? 'output' : 'prompt';
    actions.push({ type: 'add-node', label: defaultLabel('add-node', { kind }), args: { kind, label: word ? undefined : undefined } });
  }

  // 5) 运行 / 重置 / 适配 / 导出 / 配置页
  if (has('运行闭环', '跑一遍', '跑一下', '执行流程', '运行流程', '开始运行', 'run flow', 'run')) {
    actions.push({ type: 'run-flow', label: defaultLabel('run-flow') });
  }
  if (has('重置状态', '重置运行', 'reset')) {
    actions.push({ type: 'reset-flow', label: defaultLabel('reset-flow') });
  }
  if (has('适配视图', '适应画布', '居中', 'fit view')) {
    actions.push({ type: 'fit-view', label: defaultLabel('fit-view') });
  }
  if (has('导出 json', '导出配置', '导出流程', 'export')) {
    actions.push({ type: 'export-json', label: defaultLabel('export-json') });
  }
  if (has('配置页', '完整设置', '打开设置', 'options', 'api key', 'apikey', '密钥')) {
    actions.push({ type: 'open-options', label: defaultLabel('open-options') });
  }
  if (has('解释', '讲讲', '说明一下', '这是什么', '怎么工作', '流程是什么')) {
    actions.push({ type: 'explain', label: defaultLabel('explain') });
  }

  // 6) 运行类口语但没带 query：若只说「帮我排查」类，补默认 query 运行
  if (actions.length === 0) {
    if (has('你好', 'hello', 'hi', '在吗')) {
      return {
        reply: '你好呀 👋 我是 PromptFlow 助手，可以用自然语言帮你改问题、运行闭环、切模型/主题、增删节点和导出 JSON。试试：「把问题改成退款没到账，然后运行闭环」。',
        actions: [{ type: 'smalltalk', label: '打招呼' }],
        source: 'local',
      };
    }
    if (has('排查', '报错', '500', 'bug', '问题')) {
      actions.push({ type: 'run-flow', label: '用默认技术问题运行闭环' });
      return {
        reply: '收到，我用当前问题跑一遍「分类 → 路由 → 检索 → 专家作答 → 汇聚」闭环，并把每一步的状态与 Token 记录在执行轨迹里。',
        actions,
        source: 'local',
      };
    }
    return {
      reply: '我可以帮你：① 修改运行问题并运行；② 切换模型 / 服务地址 / 主题；③ 加载模板或添加节点；④ 导出 JSON、打开完整配置。试试「运行闭环」或「切换到午夜主题」。',
      actions: [{ type: 'smalltalk', label: '显示帮助' }],
      source: 'local',
    };
  }

  const lead = actions.some((a) => a.type === 'set-query')
    ? '好的，我会先更新运行问题，再按顺序执行下面的动作：'
    : '已解析出这些操作，确认后立即执行：';
  return { reply: lead, actions, source: 'local' };
}

export async function parseIntent(text: string, config: AssistantConfig): Promise<ParseResult> {
  if (config.useLLM && config.apiKey) {
    try {
      return await parseWithLLM(text, config);
    } catch (err) {
      const local = parseLocally(text);
      local.reply = `⚠️ 真实模型调用失败（${(err as Error).message}），已切换本地规则解析。\n\n${local.reply}`;
      local.source = 'local';
      return local;
    }
  }
  return parseLocally(text);
}
