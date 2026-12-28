import './styles.css';

export { PromptFlowWorkbench } from './workbench';
export type { WorkbenchOptions } from './workbench';
export * from '@prompt-flow/core';

import { PromptFlowWorkbench, type WorkbenchOptions } from './workbench';

/** 框架无关的一键挂载入口 */
export function createPromptFlow(container: HTMLElement | string, options?: WorkbenchOptions) {
  const el = typeof container === 'string' ? document.querySelector<HTMLElement>(container) : container;
  if (!el) throw new Error('[PromptFlow] container not found');
  return new PromptFlowWorkbench(el, options);
}

/** 注册 <prompt-flow-workbench> 自定义元素（Light DOM，便于任何框架/无框架页面使用） */
export class PromptFlowElement extends HTMLElement {
  private wb: PromptFlowWorkbench | null = null;

  connectedCallback() {
    if (this.wb) return;
    const options = (this as unknown as { promptFlowOptions?: WorkbenchOptions }).promptFlowOptions ?? {};
    this.wb = new PromptFlowWorkbench(this, options);
  }

  disconnectedCallback() {
    this.wb?.destroy();
    this.wb = null;
  }
}

export function definePromptFlowElement(tag = 'prompt-flow-workbench') {
  if (!customElements.get(tag)) customElements.define(tag, PromptFlowElement);
  return tag;
}
