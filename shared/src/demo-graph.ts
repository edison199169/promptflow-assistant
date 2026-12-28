import type { FlowGraph } from '@prompt-flow/core';

/**
 * 三端共享的演示流程：
 * 用户问题 → 意图分类 → 条件路由 ┬─ 知识检索 → 技术专家 ─┐
 *                              ├─ 计费顾问 ──────────────┼→ 最终输出（闭环）
 *                              └─ 通用助手 ──────────────┘
 */
export const demoGraph: FlowGraph = {
  nodes: [
    {
      id: 'classify',
      type: 'prompt',
      position: { x: 280, y: 240 },
      data: {
        label: '意图分类器',
        kind: 'prompt',
        contractId: 'classifier',
        contractVersion: '1.2.0',
        executionState: 'idle',
      },
    },
    {
      id: 'router',
      type: 'router',
      position: { x: 580, y: 240 },
      data: {
        label: '意图路由',
        kind: 'router',
        contractId: 'classifier',
        contractVersion: '1.2.0',
        executionState: 'idle',
        routes: [
          { id: 'r-tech', field: 'intent', op: 'eq', value: 'technical', target: 'knowledge', label: '技术' },
          { id: 'r-bill', field: 'intent', op: 'eq', value: 'billing', target: 'billing', label: '计费' },
          { id: 'r-gen', field: 'intent', op: 'default', target: 'general', label: '通用' },
        ],
      },
    },
    {
      id: 'knowledge',
      type: 'tool',
      position: { x: 880, y: 60 },
      data: {
        label: '知识库检索',
        kind: 'tool',
        contractId: 'tool-knowledge',
        contractVersion: '1.0.0',
        toolName: 'knowledge-search',
        executionState: 'idle',
      },
    },
    {
      id: 'tech',
      type: 'prompt',
      position: { x: 1160, y: 40 },
      data: {
        label: '技术支持专家',
        kind: 'prompt',
        contractId: 'tech-answerer',
        contractVersion: '2.0.1',
        executionState: 'idle',
      },
    },
    {
      id: 'billing',
      type: 'prompt',
      position: { x: 900, y: 250 },
      data: {
        label: '计费顾问',
        kind: 'prompt',
        contractId: 'billing-answerer',
        contractVersion: '1.4.0',
        executionState: 'idle',
      },
    },
    {
      id: 'general',
      type: 'prompt',
      position: { x: 900, y: 430 },
      data: {
        label: '通用助手',
        kind: 'prompt',
        contractId: 'general-answerer',
        contractVersion: '3.1.0',
        executionState: 'idle',
      },
    },
    {
      id: 'final',
      type: 'output',
      position: { x: 1460, y: 250 },
      data: {
        label: '最终答案',
        kind: 'output',
        contractId: 'output',
        contractVersion: '1.0.0',
        executionState: 'idle',
      },
    },
  ],
  edges: [
    { id: 'e-cls-router', source: 'classify', sourceHandle: 'out', target: 'router', targetHandle: 'in', animated: true },
    { id: 'e-router-kb', source: 'router', sourceHandle: 'technical', target: 'knowledge', targetHandle: 'in', label: 'technical' },
    { id: 'e-router-bill', source: 'router', sourceHandle: 'billing', target: 'billing', targetHandle: 'in', label: 'billing' },
    { id: 'e-router-gen', source: 'router', sourceHandle: 'general', target: 'general', targetHandle: 'in', label: 'general' },
    { id: 'e-kb-tech', source: 'knowledge', sourceHandle: 'out', target: 'tech', targetHandle: 'in' },
    { id: 'e-tech-final', source: 'tech', sourceHandle: 'out', target: 'final', targetHandle: 'in' },
    { id: 'e-bill-final', source: 'billing', sourceHandle: 'out', target: 'final', targetHandle: 'in' },
    { id: 'e-gen-final', source: 'general', sourceHandle: 'out', target: 'final', targetHandle: 'in' },
  ],
};
