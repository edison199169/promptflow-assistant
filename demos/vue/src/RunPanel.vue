<script setup lang="ts">
import type { RunSnapshot } from '@prompt-flow/core';
defineProps<{ state: RunSnapshot; total: number }>();
const emit = defineEmits<{ (e: 'run'): void; (e: 'stop'): void }>();
const statusText: Record<string, string> = { idle: '待机', running: '运行中', success: '闭环完成', failed: '执行失败', stopped: '已停止' };
</script>

<template>
  <div class="pf-runpanel">
    <div class="pf-run-head">
      <span class="pf-run-status">
        <span class="pf-state-dot" :class="state.status === 'running' ? 'running' : state.status === 'success' ? 'success' : state.status === 'failed' ? 'failed' : state.status === 'stopped' ? 'blocked' : ''"></span>
        <span :style="{ color: state.status === 'running' ? 'var(--pf-state-running)' : state.status === 'success' ? 'var(--pf-state-success)' : state.status === 'failed' ? 'var(--pf-state-failed)' : state.status === 'stopped' ? 'var(--pf-state-blocked)' : 'var(--pf-state-idle)' }">{{ statusText[state.status] }}</span>
      </span>
      <div class="pf-run-metrics">
        <div class="pf-metric"><b>{{ state.completedNodeIds.length }}/{{ total }}</b><span>节点</span></div>
        <div class="pf-metric"><b>{{ state.iteration }}</b><span>调度</span></div>
        <div class="pf-metric"><b>{{ state.tokens }}</b><span>Tokens</span></div>
      </div>
      <button v-if="state.status === 'running'" class="pf-btn-primary pf-btn-stop" style="padding:7px 16px" @click="emit('stop')">■ 停止</button>
      <button v-else class="pf-btn-primary" style="padding:7px 16px" @click="emit('run')">▶ 运行</button>
    </div>
    <div class="pf-progress"><i :style="{ width: state.status === 'success' ? '100%' : Math.round(state.completedNodeIds.length / Math.max(1, total) * 100) + '%' }"></i></div>
    <div class="pf-logs">
      <div v-for="(l, i) in state.logs.slice(-6)" :key="i" class="pf-log" :class="l.level">
        <time>{{ new Date(l.t).toLocaleTimeString('zh-CN', { hour12: false }) }}</time>
        <span>{{ l.message }}</span>
      </div>
    </div>
  </div>
</template>
