/* PromptFlow MV3 Service Worker（module）
 * - 首次安装写入默认配置到 chrome.storage.local（与 @prompt-flow/assistant 的 key/schema 一致）
 * - 统一处理打开 Options、向活动标签注入/吊起助手的消息
 */

const DEFAULT_CONFIG = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  useLLM: true,
  defaultQuery: '用户登录后访问订单中心偶发 500，帮我排查可能原因并给出处理建议',
  tokenBudget: 200000,
  locale: 'zh-CN',
};
const STORE_KEY = 'promptflow.assistant.config';

chrome.runtime.onInstalled.addListener(async () => {
  const got = await chrome.storage.local.get(STORE_KEY);
  if (!got[STORE_KEY]) {
    await chrome.storage.local.set({ [STORE_KEY]: DEFAULT_CONFIG });
  }
});

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

/** 向目标标签发送 toggle；content script 不存在时用 scripting 动态注入再重试 */
async function launchInActiveTab(open = true) {
  const tab = await getActiveTab();
  if (!tab?.id) return { ok: false, error: 'no-active-tab' };
  if (!/^https?:|^file:/.test(tab.url ?? '')) {
    return { ok: false, error: 'unsupported-page', url: tab.url };
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'PF_TOGGLE_ASSISTANT', open });
    if (res?.ok) return res;
    throw new Error('content-not-ready');
  } catch {
    try {
      await chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ['vendor/assistant.css'] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['vendor/assistant.js'] });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/content.js'] });
      await new Promise((r) => setTimeout(r, 120));
      const res2 = await chrome.tabs.sendMessage(tab.id, { type: 'PF_TOGGLE_ASSISTANT', open });
      return res2 ?? { ok: true, injected: true };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.type === 'PF_OPEN_OPTIONS') {
    chrome.runtime.openOptionsPage().then(() => sendResponse({ ok: true }));
    return true; // async
  }
  if (msg.type === 'PF_LAUNCH_ASSISTANT') {
    launchInActiveTab(true).then(sendResponse);
    return true;
  }
  return false;
});
