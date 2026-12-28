import { createPromptFlow } from '@prompt-flow/vanilla';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';

// 框架无关：无 Vue / React 运行时，直接把同一份 graph / contracts / plugins
// 交给 @prompt-flow/vanilla 的 createPromptFlow 一键挂载。
createPromptFlow('#app', {
  graph: structuredClone(demoGraph),
  contracts: demoContracts,
  plugins: sharedPlugins,
  query: '我的登录接口偶发 500，帮我排查一下',
});
