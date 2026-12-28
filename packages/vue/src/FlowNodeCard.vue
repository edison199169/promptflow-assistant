<script setup lang="ts">
import { computed } from 'vue';
import { Handle, Position, type NodeProps } from '@xyflow/vue';
import type { PromptNodeData } from '@prompt-flow/core';

const props = defineProps<NodeProps & { data: PromptNodeData }>();
const state = computed(() => props.data.executionState ?? 'idle');
const preview = computed(() => {
  if (props.data.kind === 'router') return (props.data.routes ?? []).map((r) => `${r.label ?? r.target} ← ${r.field} ${r.op}`).join('   ·   ');
  return props.data.lastError ?? `契约 ${props.data.contractId} 的模板将在运行时渲染…`;
});
const kindLabel = computed(() => (props.data.kind ?? 'prompt').toUpperCase());
const outPorts = computed(() =>
  props.data.kind === 'router'
    ? [{ id: 'technical', label: '技术', top: '30%' }, { id: 'billing', label: '计费', top: '55%' }, { id: 'general', label: '通用', top: '80%' }]
    : [{ id: 'out', label: '', top: undefined as string | undefined }],
);
const icon = computed(() =>
  props.data.kind === 'router' ? '⑂' : props.data.kind === 'tool' ? '⚙' : props.data.kind === 'output' ? '✓' : '✦',
);
</script>

<template>
  <div class="pf-node" :class="[`state-${state}`, { selected: selected }]">
    <Handle type="target" :position="Position.Left" id="in" />
    <Handle v-for="out in outPorts" :key="out.id" type="source" :position="Position.Right" :id="out.id"
      :style="out.top ? { top: out.top } : undefined" />

    <div class="pf-node-head">
      <span class="pf-node-icon">{{ icon }}</span>
      <div style="min-width:0">
        <div class="pf-node-title">{{ data.label }}</div>
        <div class="pf-node-contract">{{ data.contractId }}@{{ data.contractVersion }}</div>
      </div>
    </div>
    <div class="pf-node-body">{{ preview }}</div>
    <div class="pf-node-foot">
      <span class="pf-state-dot" :class="state"></span>
      <span class="pf-state-text">{{ state }}</span>
      <span class="pf-node-chip">{{ kindLabel }}</span>
    </div>
  </div>
</template>

<script lang="ts">
export default { inheritAttrs: false };
</script>
