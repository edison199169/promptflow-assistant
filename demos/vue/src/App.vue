<script setup lang="ts">
import { markRaw, onBeforeUnmount, onMounted, ref } from 'vue';
import { VueFlow } from '@xyflow/vue';
import type { NodeTypesObject } from '@xyflow/vue';
import '@xyflow/vue/dist/style.css';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';
import { usePromptFlow, FlowNodeCard } from '@prompt-flow/vue';
import '@prompt-flow/vue/styles.css';
import InspectorPanel from './InspectorPanel.vue';
import RunPanel from './RunPanel.vue';

const {
  engine, query, nodes, edges, runState, selectedNode, selectedNodeId,
  onNodesChange, onEdgesChange, onConnect, addNode, selectNode,
  startRun, stopRun, resetRun,
} = usePromptFlow({
  plugins: sharedPlugins,
  graph: structuredClone(demoGraph),
  contracts: demoContracts,
});

// 自定义节点类型注入（Vue 适配器对应 React 的 nodeTypes）
const nodeTypes = markRaw({ prompt: FlowNodeCard, router: FlowNodeCard, tool: FlowNodeCard, output: FlowNodeCard }) as unknown as NodeTypesObject;

const toast = ref('');
let toastTimer: number | undefined;
function showToast(msg: string) {
  toast.value = msg;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toast.value = ''), 2400);
}
const onToast = (e: Event) => showToast((e as CustomEvent<string>).detail);
onMounted(() => window.addEventListener('pf-toast', onToast));
onBeforeUnmount(() => window.removeEventListener('pf-toast', onToast));

function onDrop(e: DragEvent) {
  e.preventDefault();
  const type = e.dataTransfer?.getData('text/pf-node-type');
  if (!type) return;
  const target = (e.currentTarget as HTMLElement).getBoundingClientRect();
  addNode(type, { x: e.clientX - target.left - 124, y: e.clientY - target.top - 40 });
}

function exportJson() {
  const blob = new Blob([engine.serialize()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'prompt-flow-vue.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('已导出 JSON');
}
</script>

<template>
  <div class="pf-root">
    <header class="pf-topbar">
      <div class="pf-brand"><span class="pf-brand-mark">P</span>PromptFlow <small>Vue · @xyflow/vue 适配</small></div>
      <div class="pf-query"><span style="color:var(--pf-text-3)">⌕</span><input v-model="query" placeholder="输入用户问题，驱动整条提示词流程…" /></div>
      <div class="pf-top-spacer"></div>
      <button class="pf-icon-btn" @click="exportJson">导出 JSON</button>
      <button class="pf-icon-btn" @click="resetRun">重置状态</button>
      <button class="pf-btn-primary" :disabled="runState.status === 'running'" @click="startRun">▶ 运行闭环</button>
    </header>

    <aside class="pf-palette">
      <div class="pf-panel-title">节点库 · Node Palette</div>
      <button v-for="d in engine.registry.listNodeTypes()" :key="d.type" class="pf-palette-item" draggable="true"
              @dragstart="($event as DragEvent).dataTransfer?.setData('text/pf-node-type', d.type)">
        <span class="pf-palette-icon">{{ d.icon === 'branch' ? '⑂' : d.icon === 'tool' ? '⚙' : d.icon === 'check' ? '✓' : '✦' }}</span>
        <span><b>{{ d.title }}</b><span>{{ d.description }}</span></span>
      </button>
      <div class="pf-panel-title" style="margin-top:20px">插件 · {{ engine.registry.listPlugins().length }}</div>
      <div class="pf-plugin-list">
        <div v-for="p in engine.registry.listPlugins()" :key="p.name" class="pf-plugin-chip">
          <span class="pf-dot"></span>{{ p.name }}<span style="margin-left:auto;color:var(--pf-text-3)">{{ p.version }}</span>
        </div>
      </div>
    </aside>

    <main class="pf-canvas-wrap" @dragover.prevent @drop="onDrop">
      <VueFlow
        :nodes="nodes"
        :edges="edges"
        :node-types="nodeTypes"
        :nodes-draggable="true"
        :fit-view-on-init="true"
        :min-zoom="0.3"
        :max-zoom="1.8"
        class="pf-vueflow"
        @nodes-change="onNodesChange"
        @edges-change="onEdgesChange"
        @connect="onConnect"
        @node-click="selectNode($event.node.id)"
        @pane-click="selectNode(null)"
      />
      <div class="pf-toast" :class="{ show: !!toast }">{{ toast }}</div>
    </main>

    <aside class="pf-inspector">
      <div class="pf-inspector-scroll">
        <InspectorPanel :node="selectedNode" :run-state="runState" :engine="engine" @delete="engine.graph.removeNode($event); selectNode(null)" />
      </div>
      <RunPanel :state="runState" :total="nodes.length" @run="startRun" @stop="stopRun" />
    </aside>
  </div>
</template>

<style scoped>
.pf-vueflow { position: absolute; inset: 0; background: transparent; }
.pf-vueflow :deep(.vue-flow__background) { display: none; }
</style>
