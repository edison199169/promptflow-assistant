import type { PromptFlowPlugin } from '@prompt-flow/core';
import { builtinNodeTypesPlugin, mockExecutorPlugin } from '@prompt-flow/core';

/** 闭环守卫插件：maxIterations / tokenBudget 在 engine.run(options) 中生效，这里做登记与日志 */
export const loopGuardPlugin: PromptFlowPlugin = {
  name: 'loop-guard',
  version: '1.0.0',
  setup(registry) {
    registry.registerTheme({
      '--pf-guard-max-iterations': '64',
      '--pf-guard-token-budget': '200000',
    });
  },
};

/** 轨迹记录插件：演示用，把每次执行镜像到 console，真实场景可写后端 */
export const traceRecorderPlugin: PromptFlowPlugin = {
  name: 'trace-recorder',
  version: '1.0.0',
  setup() {
    // RunLoop 已在 engine 内维护 executionTrace；
    // 插件可在此注册全局追踪导出、遥测或持久化钩子。
    if (typeof window !== 'undefined') {
      (window as unknown as { __PROMPT_FLOW_TRACE_ENABLED__?: boolean }).__PROMPT_FLOW_TRACE_ENABLED__ = true;
    }
  },
};

/** 三端共用的同一份插件清单 —— 插件化 Demo 的主角 */
export const sharedPlugins: PromptFlowPlugin[] = [
  builtinNodeTypesPlugin,
  mockExecutorPlugin,
  loopGuardPlugin,
  traceRecorderPlugin,
];
