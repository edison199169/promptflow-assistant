/* Popup 逻辑：读取共享配置 + 探测当前标签 + 吊起助手 */
'use strict';

const STORE_KEY = 'promptflow.assistant.config';
const $ = (id) => document.getElementById(id);

function maskKey(k) {
  if (!k) return '未设置（本地规则模式）';
  if (k.length <= 8) return '••••';
  return k.slice(0, 4) + '••••••••' + k.slice(-4);
}

async function loadConfig() {
  const got = await chrome.storage.local.get(STORE_KEY);
  return got[STORE_KEY] || {};
}

function renderConfig(c) {
  $('mModel').textContent = c.model || 'gpt-4o-mini';
  $('mBase').textContent = c.baseUrl || 'https://api.openai.com/v1';
  $('mBase').title = c.baseUrl || '';
  $('mKey').textContent = maskKey(c.apiKey);
  $('mQuery').textContent = c.defaultQuery || '（未设置）';
  $('cfgState').textContent = c.apiKey && c.useLLM ? `LLM 已启用 · ${c.model}` : '本地规则模式（配置 Key 后启用 LLM）';
}

async function detectTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const dot = $('statusDot');
  const text = $('statusText');
  if (!tab?.id || !/^https?:|^file:/.test(tab.url || '')) {
    dot.className = 'dot err';
    text.textContent = '当前是浏览器内部页面（如 chrome://），无法注入，请在普通网页使用。';
    $('launch').disabled = true;
    return;
  }
  try {
    const res = await chrome.tabs.sendMessage(tab.id, { type: 'PF_PING' });
    if (res?.ok) {
      dot.className = res.open ? 'dot ok' : 'dot';
      text.textContent = res.open ? '助手已在当前页面打开。' : '当前页面已就绪，点击下方按钮吊起助手。';
    } else {
      throw new Error('no-response');
    }
  } catch {
    dot.className = 'dot warn';
    text.textContent = '当前页面尚未注入（扩展安装前打开的标签），点击按钮将动态注入。';
  }
}

$('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

$('launch').addEventListener('click', async () => {
  const btn = $('launch');
  btn.disabled = true;
  btn.textContent = '正在吊起…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let res;
    try {
      res = await chrome.tabs.sendMessage(tab.id, { type: 'PF_TOGGLE_ASSISTANT', open: true });
    } catch {
      res = await chrome.runtime.sendMessage({ type: 'PF_LAUNCH_ASSISTANT' });
    }
    if (res?.ok) {
      btn.textContent = res.open === false ? '已收起 ✓' : '已吊起 ✓';
      setTimeout(() => window.close(), 650);
    } else {
      btn.textContent = '吊起失败：' + (res?.error || '未知错误');
      btn.disabled = false;
    }
  } catch (err) {
    btn.textContent = '吊起失败：' + err.message;
    btn.disabled = false;
  }
});

(async () => {
  renderConfig(await loadConfig());
  chrome.storage?.onChanged.addListener((changes) => {
    if (changes[STORE_KEY]?.newValue) renderConfig(changes[STORE_KEY].newValue);
  });
  await detectTab();
})();
