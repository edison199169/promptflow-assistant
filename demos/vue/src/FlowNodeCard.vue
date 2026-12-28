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
</script>

<template>
  <div class="pf-node" :class="[`state-${state}`, { selected: selected }]">
    <Handle type="target" :position="Position.Left" id="in" />
    <Handle v-for="out in (data.kind === 'router'
      ? [{ id: 'technical', label: '技术' }, { id: 'billing', label: '计费' }, { id: 'general', label: '通用' }]
      : [{ id: 'out', label: '' }])"
      :key="out.id" type="source" :position="Position.Right" :id="out.id"
      :style="data.kind === 'router' ? { top: out.id === 'technical' ? '30%' : out.id === 'billing' ? '55%' : '80%' } : undefined" />

    <div class="pf-node-head">
      <span class="pf-node-icon">{{ data.kind === 'router' ? '⑂' : data.kind === 'tool' ? '⚙' : data.kind === 'output' ? '✓' : '✦' }}</span>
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
