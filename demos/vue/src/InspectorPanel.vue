<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { FlowNode, RunSnapshot } from '@prompt-flow/core';

const props = defineProps<{
  node: FlowNode | null;
  runState: RunSnapshot;
  engine: any;
}>();
const emit = defineEmits<{ (e: 'delete', id: string): void }>();

const tab = ref<'contract' | 'io' | 'trace'>('contract');
watch(() => props.node?.id, () => { tab.value = 'contract'; });

const contract = computed(() => (props.node ? props.engine.contracts.get(props.node.data.contractId, props.node.data.contractVersion) : null));
const traces = computed(() => (props.node ? props.runState.trace.filter((t) => t.nodeId === props.node!.id) : []));
const last = computed(() => traces.value[traces.value.length - 1]);

function updateData(patch: Record<string, unknown>) {
  if (props.node) props.engine.graph.updateNodeData(props.node.id, patch);
}
function updateContract(patch: Record<string, unknown>) {
  if (!contract.value) return;
  const c = structuredClone(contract.value);
  Object.assign(c, patch);
  props.engine.contracts.add(c);
  updateData({ contractId: c.id, contractVersion: c.version });
}
function updateModel(key: 'provider' | 'name', value: string) {
  if (!contract.value) return;
  updateContract({ model: { ...(contract.value.model ?? { provider: 'mock', name: 'mock' }), [key]: value } });
}
function updateRoute(i: number, key: string, value: string) {
  if (!props.node) return;
  const routes = structuredClone(props.node.data.routes ?? []);
  (routes[i] as any)[key] = key === 'value' && (routes[i].op === 'gt' || routes[i].op === 'lt') ? Number(value) : value;
  updateData({ routes });
}
</script>

<template>
  <div class="pf-tabs" style="padding:0;margin-bottom:14px">
    <button class="pf-tab" :class="{ active: tab === 'contract' }" @click="tab = 'contract'">契约</button>
    <button class="pf-tab" :class="{ active: tab === 'io' }" @click="tab = 'io'">输入/输出</button>
    <button class="pf-tab" :class="{ active: tab === 'trace' }" @click="tab = 'trace'">轨迹{{ traces.length ? ` (${traces.length})` : '' }}</button>
  </div>

  <div v-if="!node" class="pf-empty">
    <span class="pf-empty-icon">🧩</span>
    选中画布节点编辑 <b style="color:var(--pf-text-2)">PromptContract</b>、模型与路由<br /><br />
    或从左侧拖入节点，点击「运行闭环」观察状态机与 executionTrace。
  </div>

  <template v-else>
    <!-- 契约 Tab -->
    <div v-if="tab === 'contract'">
      <div class="pf-field">
        <label>节点名称</label>
        <input class="pf-input" :value="node.data.label" @input="updateData({ label: ($event.target as HTMLInputElement).value })" />
      </div>

      <template v-if="node.data.kind === 'router'">
        <div class="pf-field">
          <label>路由规则</label>
          <div v-for="(r, i) in node.data.routes ?? []" :key="r.id"
               style="display:grid;grid-template-columns:1fr 70px;gap:6px;margin-bottom:8px">
            <input class="pf-input" :value="r.field" @input="updateRoute(i, 'field', ($event.target as HTMLInputElement).value)" placeholder="field" />
            <select class="pf-select" :value="r.op" @change="updateRoute(i, 'op', ($event.target as HTMLSelectElement).value)">
              <option v-for="op in ['eq','neq','contains','gt','lt','exists','default']" :key="op">{{ op }}</option>
            </select>
            <input class="pf-input" :value="String(r.value ?? '')" @input="updateRoute(i, 'value', ($event.target as HTMLInputElement).value)" placeholder="value" />
            <input class="pf-input" :value="r.target" @input="updateRoute(i, 'target', ($event.target as HTMLInputElement).value)" placeholder="target" />
          </div>
        </div>
      </template>

      <template v-else-if="contract">
        <div class="pf-field">
          <label>契约 ID @ 版本</label>
          <div style="display:flex;gap:8px">
            <input class="pf-input" :value="node.data.contractId" @input="updateData({ contractId: ($event.target as HTMLInputElement).value })" style="flex:1" />
            <input class="pf-input" :value="node.data.contractVersion" @input="updateData({ contractVersion: ($event.target as HTMLInputElement).value })" style="width:86px" />
          </div>
        </div>
        <div class="pf-field">
          <label>Role</label>
          <select class="pf-select" :value="contract.role" @change="updateContract({ role: ($event.target as HTMLSelectElement).value })">
            <option>system</option><option>user</option><option>assistant</option><option>tool</option>
          </select>
        </div>
        <div class="pf-field">
          <label v-pre>提示词模板（{{变量}}）</label>
          <textarea class="pf-textarea" :value="contract.template" @input="updateContract({ template: ($event.target as HTMLTextAreaElement).value })"></textarea>
        </div>
        <div class="pf-field" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div><label>Provider</label><input class="pf-input" :value="contract.model?.provider" @input="updateModel('provider', ($event.target as HTMLInputElement).value)" /></div>
          <div><label>Model</label><input class="pf-input" :value="contract.model?.name" @input="updateModel('name', ($event.target as HTMLInputElement).value)" /></div>
        </div>
        <div class="pf-field">
          <label>输出 Schema（只读预览）</label>
          <div class="pf-codeblock">{{ JSON.stringify(contract.outputSchema ?? { type: 'object' }, null, 2) }}</div>
        </div>
        <div class="pf-kv"><span>重试</span><span>{{ contract.retryPolicy?.maxRetries ?? 0 }} 次</span></div>
        <div class="pf-kv"><span>记忆策略</span><span>{{ contract.memory?.strategy ?? 'full' }}</span></div>
      </template>
    </div>

    <!-- IO Tab -->
    <div v-else-if="tab === 'io'">
      <div class="pf-field"><label>最近输入</label><div class="pf-codeblock">{{ JSON.stringify(last?.input ?? { 等待运行: '点击运行闭环' }, null, 2) }}</div></div>
      <div class="pf-field"><label>最近输出</label>
        <div class="pf-codeblock">{{ last?.output !== undefined ? JSON.stringify(last.output, null, 2) : '尚未执行' }}</div>
      </div>
      <div v-if="node.data.lastError" class="pf-field">
        <label>错误</label><div class="pf-codeblock" style="color:#ff9aa8;border-color:rgba(255,107,129,.35)">{{ node.data.lastError }}</div>
      </div>
    </div>

    <!-- Trace Tab -->
    <div v-else>
      <div v-if="!traces.length" class="pf-empty"><span class="pf-empty-icon">⏱</span>暂无执行轨迹</div>
      <div v-for="t in traces" :key="t.startedAt" class="pf-field">
        <div class="pf-kv">
          <span>{{ t.contractRef }} · 尝试 {{ t.attempts }}</span>
          <span :style="{ color: t.status === 'success' ? 'var(--pf-state-success)' : t.status === 'failed' ? 'var(--pf-state-failed)' : 'var(--pf-state-running)' }">{{ t.status }}</span>
        </div>
        <div class="pf-kv"><span>耗时</span><span>{{ t.durationMs ?? '-' }} ms</span></div>
        <div class="pf-kv"><span>Tokens</span><span>{{ t.tokenUsage?.total ?? '-' }}</span></div>
        <div v-if="t.error" class="pf-codeblock" style="margin-top:8px;color:#ff9aa8">{{ t.error }}</div>
      </div>
    </div>

    <div style="margin-top:18px">
      <button class="pf-icon-btn" style="width:100%;justify-content:center;color:#ff9aa8" @click="emit('delete', node.id)">删除节点</button>
    </div>
  </template>
</template>
