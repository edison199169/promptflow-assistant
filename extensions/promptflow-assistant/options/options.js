/* Options 配置页：读写 chrome.storage.local，并提供 OpenAI 兼容连接测试 */
'use strict';

const STORE_KEY = 'promptflow.assistant.config';
const DEFAULTS = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  useLLM: true,
  defaultQuery: '用户登录后访问订单中心偶发 500，帮我排查可能原因并给出处理建议',
  tokenBudget: 200000,
  locale: 'zh-CN',
  systemPrompt: '',
};
const $ = (id) => document.getElementById(id);

function readForm() {
  return {
    baseUrl: $('baseUrl').value.trim().replace(/\/+$/, ''),
    apiKey: $('apiKey').value.trim(),
    model: $('model').value.trim(),
    temperature: Number($('temperature').value) || 0.2,
    useLLM: $('useLLM').checked,
    defaultQuery: $('defaultQuery').value.trim(),
    systemPrompt: $('systemPrompt').value.trim(),
    tokenBudget: Number($('tokenBudget').value) || 200000,
    locale: 'zh-CN',
  };
}

function fillForm(c) {
  $('baseUrl').value = c.baseUrl ?? DEFAULTS.baseUrl;
  $('apiKey').value = c.apiKey ?? '';
  $('model').value = c.model ?? DEFAULTS.model;
  $('temperature').value = c.temperature ?? DEFAULTS.temperature;
  $('useLLM').checked = c.useLLM !== false;
  $('defaultQuery').value = c.defaultQuery ?? DEFAULTS.defaultQuery;
  $('systemPrompt').value = c.systemPrompt ?? '';
  $('tokenBudget').value = c.tokenBudget ?? DEFAULTS.tokenBudget;
}

async function load() {
  const got = await chrome.storage.local.get(STORE_KEY);
  fillForm({ ...DEFAULTS, ...(got[STORE_KEY] || {}) });
}

let stateTimer;
function flash(msg, isErr = false) {
  const el = $('saveState');
  el.textContent = msg;
  el.className = 'state' + (isErr ? ' err' : '');
  clearTimeout(stateTimer);
  stateTimer = setTimeout(() => { el.textContent = ''; }, 3200);
}

$('save').addEventListener('click', async () => {
  const cfg = readForm();
  await chrome.storage.local.set({ [STORE_KEY]: cfg });
  flash('✅ 已保存，Popup 与页面助手即时共享');
});

$('toggleKey').addEventListener('click', () => {
  const input = $('apiKey');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  $('toggleKey').textContent = show ? '隐藏' : '显示';
});

$('test').addEventListener('click', async () => {
  const cfg = readForm();
  const out = $('testResult');
  out.hidden = false;
  out.textContent = '⏳ 正在请求 ' + cfg.baseUrl + '/chat/completions …';
  if (!cfg.apiKey) {
    out.textContent = '⚠️ 未填写 API Key。\n你仍可保存配置并使用内置本地规则解析（无需联网即可驱动工作台）。';
    return;
  }
  const started = Date.now();
  try {
    const resp = await fetch(cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'ping，请回复 pong' }],
      }),
    });
    const ms = Date.now() - started;
    const text = await resp.text();
    if (!resp.ok) {
      out.textContent = `❌ HTTP ${resp.status}（${ms}ms）\n${text.slice(0, 800)}`;
      return;
    }
    let summary = text.slice(0, 800);
    try {
      const data = JSON.parse(text);
      summary = `✅ 连接成功（${ms}ms）\n模型：${data.model || cfg.model}\n回复：${data.choices?.[0]?.message?.content || '(空)'}\n\n原始响应前 800 字：\n${summary}`;
    } catch { /* 保留原文 */ }
    out.textContent = summary;
  } catch (err) {
    out.textContent = `❌ 网络/跨域错误（${Date.now() - started}ms）：\n${err.message}\n\n提示：部分网关需允许扩展 Origin；可先在 http://localhost:5185 的 Demo 中验证同一配置。`;
  }
});

chrome.storage?.onChanged.addListener((changes) => {
  if (changes[STORE_KEY]?.newValue) fillForm(changes[STORE_KEY].newValue);
});

load();
