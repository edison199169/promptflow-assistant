import type { PromptContract } from '@prompt-flow/core';

/** 三端共享的版本化提示词契约库 */
export const demoContracts: PromptContract[] = [
  {
    id: 'classifier',
    version: '1.2.0',
    title: '意图分类器',
    role: 'system',
    template:
      '你是客服意图分类器。请判断用户问题属于 technical（技术故障）、billing（计费套餐）还是 general（通用咨询）。\n用户问题：{{input.query}}\n只输出 JSON：{"intent":"technical|billing|general","confidence":0-1,"reason":"..."}',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: '用户原始问题' } },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', enum: ['technical', 'billing', 'general'] },
        confidence: { type: 'number' },
        reason: { type: 'string' },
      },
      required: ['intent', 'confidence'],
    },
    model: { provider: 'openai', name: 'doubao-pro', params: { temperature: 0.1, response_format: { type: 'json_object' } } },
    retryPolicy: { maxRetries: 2, backoffMs: 200 },
  },
  {
    id: 'tech-answerer',
    version: '2.0.1',
    title: '技术支持专家',
    role: 'system',
    template:
      '你是资深技术支持工程师。基于用户问题与检索到的知识库片段，给出可执行的排查步骤，并引用来源。\n问题：{{input.query}}\n意图：{{input.intent}}\n知识片段：{{input.hits}}\n输出 JSON：{"answer":"分步解答","sources":["..."],"confidence":0-1}',
    inputSchema: { type: 'object' },
    outputSchema: {
      type: 'object',
      properties: { answer: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, confidence: { type: 'number' } },
      required: ['answer'],
    },
    model: { provider: 'anthropic', name: 'doubao-pro', params: { temperature: 0.3 } },
    memory: { strategy: 'window', windowSize: 6 },
    retryPolicy: { maxRetries: 2, backoffMs: 250 },
  },
  {
    id: 'billing-answerer',
    version: '1.4.0',
    title: '计费顾问',
    role: 'system',
    template:
      '你是计费顾问。依据用户的计费问题与账户上下文，清晰解释套餐、账单与额度，给出下一步操作。\n问题：{{input.query}}\n输出 JSON：{"answer":"...","sources":["billing-policy"],"confidence":0-1}',
    outputSchema: {
      type: 'object',
      properties: { answer: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, confidence: { type: 'number' } },
      required: ['answer'],
    },
    model: { provider: 'openai', name: 'doubao-pro', params: { temperature: 0.2 } },
    retryPolicy: { maxRetries: 1, backoffMs: 200 },
  },
  {
    id: 'general-answerer',
    version: '3.1.0',
    title: '通用助手',
    role: 'assistant',
    template:
      '你是友好的通用 AI 助手。回答用户：{{input.query}}。保持简洁、准确、有条理。\n输出 JSON：{"answer":"...","sources":[],"confidence":0-1}',
    outputSchema: {
      type: 'object',
      properties: { answer: { type: 'string' }, sources: { type: 'array', items: { type: 'string' } }, confidence: { type: 'number' } },
      required: ['answer'],
    },
    model: { provider: 'openai', name: 'doubao-lite', params: { temperature: 0.7 } },
  },
];
