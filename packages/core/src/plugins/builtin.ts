import { validateJsonSchema } from '../contracts';
import { mockExecutor } from '../engine';
import type { PromptFlowPlugin } from '../types';

/** 内置语义节点定义：prompt / router / tool / output */
export const builtinNodeTypesPlugin: PromptFlowPlugin = {
  name: 'builtin-node-types',
  version: '1.1.0',
  setup(registry) {
    registry.registerNodeType({
      type: 'prompt',
      kind: 'prompt',
      title: '提示词契约节点',
      description: '绑定版本化 PromptContract，模板变量、模型参数与输入输出校验',
      icon: 'spark',
      inputs: [{ id: 'in', label: '输入', schema: { type: 'object' } }],
      outputs: [{ id: 'out', label: '结构化输出', schema: { type: 'object' } }],
    });
    registry.registerNodeType({
      type: 'router',
      kind: 'router',
      title: '条件路由',
      description: '按上游输出字段进行分支，驱动提示词流程闭环',
      icon: 'branch',
      inputs: [{ id: 'in', label: '分类结果', schema: { type: 'object' } }],
      outputs: [
        { id: 'technical', label: '技术问题', schema: { type: 'object' } },
        { id: 'billing', label: '计费问题', schema: { type: 'object' } },
        { id: 'general', label: '通用', schema: { type: 'object' } },
      ],
    });
    registry.registerNodeType({
      type: 'tool',
      kind: 'tool',
      title: '工具调用',
      description: '注册式 Executor：HTTP / 检索 / 代码执行等',
      icon: 'tool',
      inputs: [{ id: 'in', label: '参数', schema: { type: 'object' } }],
      outputs: [{ id: 'out', label: '工具结果', schema: { type: 'object' } }],
    });
    registry.registerNodeType({
      type: 'output',
      kind: 'output',
      title: '最终输出',
      description: '汇聚分支结果，形成闭环出口',
      icon: 'check',
      inputs: [{ id: 'in', label: '结果', schema: { type: 'object' } }],
      outputs: [],
    });

    registry.registerValidator('json-schema', async (output, schema) => validateJsonSchema(output, schema));
  },
};

/** 内置 mock 执行器插件（无真实 LLM 也可运行） */
export const mockExecutorPlugin: PromptFlowPlugin = {
  name: 'mock-executor',
  version: '1.1.0',
  setup(registry) {
    registry.registerExecutor('mock', mockExecutor);
    registry.registerExecutor('openai', mockExecutor);
    registry.registerExecutor('anthropic', mockExecutor);
    registry.registerExecutor('tool:knowledge-search', async (_contract, input) => {
      const ctx = input as Record<string, unknown>;
      const q = String(ctx?.query ?? (ctx?.input as Record<string, unknown> | undefined)?.query ?? ctx?.input ?? '');
      const intent = String(ctx?.intent ?? (ctx?.input as Record<string, unknown> | undefined)?.intent ?? 'technical');
      await new Promise((r) => setTimeout(r, 300));
      return {
        output: {
          query: q,
          intent,
          hits: [
            { title: `《${q || '提示词工程'} 最佳实践》`, snippet: '契约化提示词、版本回放与闭环 RunLoop 是可控 AI 流程的三大支柱。', score: 0.97 },
            { title: 'RunLoop 状态机参考', snippet: 'idle → preparing → executing → validating → success/retrying/failed/stopped', score: 0.91 },
          ],
        },
      };
    });
  },
};
