/* PromptFlow content script（MV3，普通脚本，运行在 ISOLATED 世界）
 * 职责：
 *  1) 接收 popup / background 的 PF_TOGGLE_ASSISTANT 消息，挂载并显隐悬浮助手；
 *  2) 转发配置变更；监听页面内助手的 open-options 事件，交由 background 打开 Options。
 * 真正的 UI/解析/Host 全部来自 vendor/assistant.js（window.PromptFlowAssistant）。
 */
(() => {
  'use strict';
  // 同时兼容 manifest 自动注入与 popup/background 的 scripting 动态注入
  if (window.__PF_CONTENT_LOADED__) {
    // 若已存在监听，直接返回；重复 executeScript 不应重复注册
    return;
  }
  window.__PF_CONTENT_LOADED__ = true;

  let assistant = null;
  let mounted = false;

  function isOpen() {
    return !!document.querySelector('.pfa-panel.pfa-open')
      || !!document.querySelector('.pfa-panel.open');
  }

  /**
   * Demo 页面主世界已挂载助手时，直接复用其悬浮球（避免双实例与世界隔离问题）。
   * 注意：ISOLATED 世界读不到主世界的 JS 实例，但可以操作同一个 DOM。
   */
  function togglePageOwned(force) {
    const api = window.PromptFlowAssistant;
    if (api && typeof api.togglePageAssistant === 'function' && api.pageHasOwnAssistant()) {
      const next = typeof force === 'boolean' ? force : !isOpen();
      const acted = api.togglePageAssistant(next);
      if (acted) return { ok: true, open: next, reused: 'page' };
    }
    // vendor API 未加载时的纯 DOM 兜底
    const fab = document.querySelector('.pfa-fab');
    if (fab) {
      const next = typeof force === 'boolean' ? force : !isOpen();
      const openNow = isOpen();
      if (next !== openNow) fab.click();
      return { ok: true, open: next, reused: 'dom' };
    }
    return null;
  }

  function ensureAssistant() {
    if (mounted && assistant) return assistant;
    const api = window.PromptFlowAssistant;
    if (!api || typeof api.mountAssistant !== 'function') {
      console.warn('[PromptFlow] vendor/assistant.js 未加载，无法吊起助手');
      return null;
    }
    try {
      assistant = api.mountAssistant();
      mounted = true;
      return assistant;
    } catch (err) {
      console.error('[PromptFlow] 挂载助手失败', err);
      return null;
    }
  }

  function toggleAssistant(force) {
    // 1) 优先复用页面自身助手（Demo 主世界实例，功能最完整）
    const reused = togglePageOwned(force);
    if (reused) return reused;
    // 2) 否则由扩展挂载隔离世界助手（DOM Host 驱动页面工作台）
    const a = ensureAssistant();
    if (!a) return { ok: false, error: 'vendor-not-ready' };
    const next = typeof force === 'boolean' ? force : !isOpen();
    if (typeof a.toggle === 'function') a.toggle(next);
    else if (next) a.open?.();
    else a.close?.();
    return { ok: true, open: next, reused: 'extension' };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;
    if (msg.type === 'PF_TOGGLE_ASSISTANT') {
      sendResponse(toggleAssistant(msg.open));
      return false;
    }
    if (msg.type === 'PF_PING') {
      sendResponse({
        ok: true,
        mounted,
        open: isOpen(),
        hasApi: !!window.PromptFlowAssistant,
        ownFab: !!document.querySelector('.pfa-fab'),
      });
      return false;
    }
    if (msg.type === 'PF_GET_STATUS') {
      // ISOLATED 世界读不到主世界实例，用 DOM 状态兜底
      const statusText = document.querySelector('[data-role="status"]')?.textContent?.trim() ?? '';
      sendResponse({
        ok: true,
        workbench: !!document.querySelector('[data-act="run"]'),
        statusText,
        nodes: document.querySelectorAll('.pf-node, [data-node-id]').length,
      });
      return false;
    }
    return false;
  });

  // 页面内助手点击「完整扩展配置页」时，通过自定义事件桥接到 background
  window.addEventListener('pf:assistant-open-settings', () => {
    try { chrome.runtime.sendMessage({ type: 'PF_OPEN_OPTIONS' }); } catch { /* 扩展上下文失效时忽略 */ }
  });
})();
