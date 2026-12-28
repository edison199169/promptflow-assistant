import { validateJsonSchema, type Executor, type PromptFlowPlugin, type Validator } from '@prompt-flow/core';

/**
 * 插件化配置 Demo —— 这里的三个插件均为普通对象，不依赖任何 UI 框架。
 * 同一份清单可被 Vue / React / Vanilla 三端的注册表加载。
 */

/** 插件 A：自定义执行器 —— 把提示词交给一个“确定性回声 + 评分”假提供方 */
export const echoExecutorPlugin: PromptFlowPlugin = {
  name: 'echo-executor',
  version: '1.0.0',
  setup(registry) {
    const echo: Executor = async (contract, input) => {
      const q = String((input as Record<string, unknown>)?.query ?? (input as Record<string, unknown>)?.input ?? '');
      await new Promise((r) => setTimeout(r, 260));
      return {
        output: {
          answer: `[echo:${contract.id}@${contract.version}] 已收到「${q}」。这是由 echo-executor 插件提供的确定性执行结果，用于演示 registerExecutor 注册口。`,
          intent: 'general',
          confidence: 1,
          sources: ['plugin://echo-executor'],
        },
        tokenUsage: { prompt: 64 + q.length, completion: 48, total: 112 + q.length },
      };
    };
    registry.registerExecutor('echo', echo);
  },
};

/** 插件 B：自定义校验器 —— 面向答案类契约增强校验：
 *  仅当契约 outputSchema 声明了 answer 字段时，额外要求 answer 为非空字符串，
 *  否则（如分类器输出 intent）只走基础 JSON Schema 校验。失败会触发 RunLoop 重试。 */
export const answerRequiredValidatorPlugin: PromptFlowPlugin = {
  name: 'answer-required-validator',
  version: '1.1.1',
  setup(registry) {
    const v: Validator = async (output, _schema, contract) => {
      const hasAnswerField = !!contract?.outputSchema?.properties && 'answer' in (contract.outputSchema.properties as Record<string, unknown>);
      if (!hasAnswerField) return { ok: true };
      const answer = (output as Record<string, unknown> | null)?.answer;
      return typeof answer === 'string' && answer.trim().length > 0
        ? { ok: true }
        : { ok: false, errors: ['插件校验器：output.answer 必须是非空字符串'] };
    };
    registry.registerValidator('answer-required', v);
    // 增强默认 json-schema 校验口，演示插件可包装核心能力（先基础 schema，再插件规则）
    registry.registerValidator('json-schema', async (output, schema, contract) => {
      const base = validateJsonSchema(output, schema);
      if (!base.ok) return base;
      return v(output, schema, contract);
    });
  },
};

/** 插件 C：品牌主题令牌 —— 通过 registerTheme 注入，三端共享 */
export const auroraThemePlugin: PromptFlowPlugin = {
  name: 'aurora-theme',
  version: '2.0.0',
  setup(registry) {
    registry.registerTheme({
      '--pf-accent': '#34e0a1',
      '--pf-accent-2': '#5ad1ff',
      '--pf-accent-strong': '#12b886',
      '--pf-accent-muted': 'rgba(52, 224, 161, 0.16)',
    });
  },
};

/** 插件 D：自定义节点类型 —— “人工审核”节点（语义节点注册口） */
export const approvalNodePlugin: PromptFlowPlugin = {
  name: 'approval-node',
  version: '0.3.0',
  setup(registry) {
    registry.registerNodeType({
      type: 'approval',
      kind: 'output',
      title: '人工审核（插件节点）',
      description: '由 approval-node 插件注册的语义节点：闭环前增加人工确认卡口',
      icon: 'check',
      inputs: [{ id: 'in', label: '待审答案', schema: { type: 'object' } }],
      outputs: [],
      defaultContract: {
        id: 'approval-gate',
        version: '0.3.0',
        title: '人工审核卡口',
        role: 'system',
        template: '审核以下答案并放行：{{input.answer}}',
        model: { provider: 'approval', name: 'human-in-the-loop' },
        retryPolicy: { maxRetries: 0, backoffMs: 0 },
      },
    });
    registry.registerExecutor('approval', async (contract, input) => ({
      output: {
        ...(typeof input.input === 'object' ? (input.input as object) : {}),
        approved: true,
        reviewer: 'plugin-demo',
        contract: `${contract.id}@${contract.version}`,
      },
      tokenUsage: { prompt: 10, completion: 4, total: 14 },
    }));
  },
};

/** 三端共用的完整插件清单（与 shared/src/plugins.ts 同源形态） */
export const pluginLabList = [
  { id: 'builtin', label: '内置语义节点', description: 'prompt / router / tool / output 与 JSON Schema 校验', source: "import { builtinNodeTypesPlugin } from '@prompt-flow/core'" },
  { id: 'mock', label: 'Mock 执行器', description: '无真实 LLM 跑通完整 RunLoop 闭环', source: "registry.registerExecutor('openai', mockExecutor)" },
  { id: 'echo', label: 'Echo 执行器插件', description: 'registerExecutor：确定性自定义 Provider', source: "registry.registerExecutor('echo', executor)" },
  { id: 'validator', label: '答案校验插件', description: 'registerValidator：输出契约 + 失败重试', source: "registry.registerValidator('answer-required', validator)" },
  { id: 'theme', label: '极光主题插件', description: 'registerTheme：注入 --pf-* 设计令牌', source: "registry.registerTheme({ '--pf-accent': '#34e0a1' })" },
  { id: 'approval', label: '审核节点插件', description: 'registerNodeType：新增语义节点与执行器', source: "registry.registerNodeType({ type: 'approval', ... })" },
] as const;

export type PluginId = (typeof pluginLabList)[number]['id'];
