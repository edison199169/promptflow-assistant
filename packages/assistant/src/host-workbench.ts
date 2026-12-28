import type { PromptFlowWorkbench } from '@prompt-flow/vanilla';
import type { ActionResult, AssistantAction, AssistantConfig, AssistantHost } from './types';
import { AssistantConfigStore } from './config';

/**
 * createWorkbenchHost —— 把 AI 助手的动作桥接到 PromptFlowWorkbench。
 * Demo 与任何嵌入 @prompt-flow/vanilla 工作台的页面都可直接使用；
 * Chrome 扩展 content script 也复用同一 Host（workbench 由扩展注入页面）。
 */
export function createWorkbenchHost(
  getWb: () => PromptFlowWorkbench | null | undefined,
  store: AssistantConfigStore,
): AssistantHost {
  return {
    getConfig: () => store.get(),
    saveConfig: (patch) => store.save(patch),
    openOptions: () => {
      // 扩展环境由外部覆盖；普通 Demo 中滚动/高亮设置卡片
      document.dispatchEvent(new CustomEvent('pf:assistant-open-settings'));
    },
    getStatus: () => {
      const wb = getWb();
      if (!wb) return { running: false, completed: 0, total: 0, tokens: 0 };
      const s = wb.engine.getSnapshot();
      return {
        running: s.status === 'running',
        completed: s.completedNodeIds.length,
        total: wb.engine.graph.getSnapshot().nodes.length,
        tokens: s.tokens,
      };
    },
    async execute(action: AssistantAction): Promise<ActionResult> {
      const wb = getWb();
      const a = action.args ?? {};
      try {
        switch (action.type) {
          case 'set-query': {
            const query = String(a.query ?? '').trim();
            if (!query) return { ok: false, message: '没有识别到要设置的问题内容' };
            wb?.setQuery(query);
            await store.save({ defaultQuery: query });
            return { ok: true, message: `已把运行问题设置为：${query}` };
          }
          case 'run-flow': {
            if (!wb) return { ok: false, message: '工作台尚未挂载' };
            void wb.run();
            // 等待闭环结束（Mock 约 2-5 秒），最多等 20 秒
            const before = Date.now();
            await new Promise<void>((resolve) => {
              const tick = () => {
                const st = wb.engine.getSnapshot().status;
                if (st === 'success' || st === 'failed' || st === 'stopped' || Date.now() - before > 20000) resolve();
                else setTimeout(tick, 250);
              };
              setTimeout(tick, 400);
            });
            const sum = wb.runSummary();
            return {
              ok: sum.status !== 'failed',
              message: `闭环${sum.status === 'success' ? '完成' : '结束'}：${sum.completed}/${sum.total} 节点，${sum.tokens} Tokens`,
              detail: sum.logs.join('\n'),
            };
          }
          case 'reset-flow':
            wb?.engine.reset();
            return { ok: true, message: '运行状态已重置，图与契约保留' };
          case 'fit-view':
            wb?.fitView();
            return { ok: true, message: '已适配画布视图' };
          case 'set-model': {
            const model = String(a.model ?? '').trim();
            if (!model) return { ok: false, message: '缺少模型名' };
            await store.save({ model });
            wb?.applyConfig({ model });
            return { ok: true, message: `已切换模型为 ${model}（真实 LLM 调用时生效）` };
          }
          case 'set-provider': {
            const patch: Partial<AssistantConfig> = { baseUrl: String(a.baseUrl ?? '') };
            if (a.model) patch.model = String(a.model);
            await store.save(patch);
            wb?.applyConfig(patch);
            return { ok: true, message: `已保存服务地址 ${patch.baseUrl}` };
          }
          case 'set-theme': {
            const theme = String(a.theme ?? 'light');
            wb?.applyTheme(theme);
            return { ok: true, message: `主题已切换为 ${theme}` };
          }
          case 'add-node': {
            const id = wb?.addNode(String(a.kind ?? 'prompt'), a.label ? String(a.label) : undefined);
            return { ok: !!id, message: id ? `已添加 ${String(a.kind ?? 'prompt')} 节点` : '节点类型未注册' };
          }
          case 'load-template': {
            wb?.loadTemplate(String(a.template ?? 'tech-support'));
            return { ok: true, message: `模板已加载：${String(a.template ?? 'tech-support')}` };
          }
          case 'export-json': {
            if (!wb) return { ok: false, message: '工作台尚未挂载' };
            const json = wb.exportJSON();
            try {
              await navigator.clipboard.writeText(json);
              return { ok: true, message: '流程 JSON 已复制到剪贴板，也可在下方查看', detail: json };
            } catch {
              return { ok: true, message: '流程 JSON 已生成（浏览器拒绝了剪贴板写入，可手动复制）', detail: json };
            }
          }
          case 'save-config': {
            await store.save(a as Partial<AssistantConfig>);
            return { ok: true, message: '助手配置已保存' };
          }
          case 'open-options':
            this.openOptions?.();
            return { ok: true, message: '正在打开完整配置…' };
          case 'explain':
            return {
              ok: true,
              message:
                'PromptFlow 把提示词工程拆成四层：① 版本化 PromptContract（模板/模型/Schema/重试）；② 有向图 FlowGraph（节点与分支边）；③ RunLoop 状态机按拓扑与端口收集输入并调度，未命中分支显式 skipped；④ executionTrace 记录每次尝试的耗时与 Token。你可以让我「运行闭环」，再到右侧「轨迹」Tab 查看每次执行。',
            };
          default:
            return { ok: true, message: '我在，随时告诉我要怎么调整流程～' };
        }
      } catch (err) {
        return { ok: false, message: `动作执行失败：${(err as Error).message}` };
      }
    },
  };
}
