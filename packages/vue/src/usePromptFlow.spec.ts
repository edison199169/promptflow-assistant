import { defineComponent, h, isReactive, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { builtinNodeTypesPlugin, type FlowGraph } from '@prompt-flow/core';
import { usePromptFlow } from './usePromptFlow';
import FlowNodeCard from './FlowNodeCard.vue';

// Handle 仅为连接点占位，stub 为带 id 的元素以便断言端口数量与 id。
const globalStubs = { Handle: defineComponent({
  name: 'Handle',
  props: ['id', 'type', 'position'],
  template: '<div class="vue-flow__handle" :data-handleid="id" />',
}) } as never;

function makeGraph(): FlowGraph {
  return {
    nodes: [
      {
        id: 'p1',
        type: 'prompt',
        position: { x: 0, y: 0 },
        data: { label: '提示词 A', kind: 'prompt', contractId: 'c', contractVersion: '1.0.0' },
      },
      {
        id: 'p2',
        type: 'prompt',
        position: { x: 200, y: 0 },
        data: { label: '提示词 B', kind: 'prompt', contractId: 'c', contractVersion: '1.0.0' },
      },
    ],
    edges: [],
  };
}

const mountComposable = (options: Parameters<typeof usePromptFlow>[0]) => {
  const result = {} as ReturnType<typeof usePromptFlow>;
  const Host = defineComponent({
    setup() {
      Object.assign(result, usePromptFlow(options));
      return () => h('div');
    },
  });
  const wrapper = mount(Host);
  return { result, wrapper };
};

afterEach(() => {
  document.body.innerHTML = '';
});

describe('usePromptFlow (Vue)', () => {
  it('初始化 query、节点/边投影与 idle 运行态', () => {
    const { result, wrapper } = mountComposable({ graph: makeGraph(), query: '自定义问题' });
    expect(result.query.value).toBe('自定义问题');
    expect(result.nodes.value.map((n) => n.id)).toEqual(['p1', 'p2']);
    expect(result.edges.value).toEqual([]);
    expect(result.runState.status).toBe('idle');
    expect(isReactive(result.runState)).toBe(true);
    wrapper.unmount();
  });

  it('query 默认值为内置演示问题', () => {
    const { result, wrapper } = mountComposable({});
    expect(result.query.value).toContain('登录接口');
    wrapper.unmount();
  });

  it('addNode 经 core 新增节点并选中，未知类型返回 undefined', () => {
    const { result, wrapper } = mountComposable({ plugins: [builtinNodeTypesPlugin] });
    const before = result.nodes.value.length;
    result.addNode('prompt', { x: 10, y: 20 });
    expect(result.nodes.value.length).toBe(before + 1);
    expect(result.selectedNodeId.value).toBe(result.nodes.value[result.nodes.value.length - 1].id);
    expect(result.selectedNode.value?.data.label).toBeTruthy();

    const count = result.nodes.value.length;
    result.addNode('not-a-real-type');
    expect(result.nodes.value.length).toBe(count);
    wrapper.unmount();
  });

  it('position 变更回写 core，remove 变更删除节点', async () => {
    const graph = makeGraph();
    const { result, wrapper } = mountComposable({ graph });

    result.onNodesChange([{ id: 'p1', type: 'position', position: { x: 42, y: 7 } }]);
    expect(result.engine.graph.getSnapshot().nodes.find((n) => n.id === 'p1')?.position).toEqual({ x: 42, y: 7 });

    result.onNodesChange([{ id: 'p2', type: 'remove' }]);
    expect(result.engine.graph.getSnapshot().nodes.map((n) => n.id)).toEqual(['p1']);
    await nextTick();
    expect(result.nodes.value.map((n) => n.id)).toEqual(['p1']);
    wrapper.unmount();
  });

  it('select 变更更新 selectedNodeId，selectNode 可清空', () => {
    const { result, wrapper } = mountComposable({ graph: makeGraph() });
    result.onNodesChange([{ id: 'p1', type: 'select', selected: true }]);
    expect(result.selectedNodeId.value).toBe('p1');
    result.selectNode(null);
    expect(result.selectedNodeId.value).toBeNull();
    expect(result.selectedNode.value).toBeNull();
    wrapper.unmount();
  });

  it('合法 connect 写入 core 边，自环被拒绝并派发 pf-toast', () => {
    const graph = makeGraph();
    const { result, wrapper } = mountComposable({ graph, plugins: [builtinNodeTypesPlugin] });
    const toast = vi.fn();
    window.addEventListener('pf-toast', toast as EventListener);

    result.onConnect({ source: 'p1', target: 'p2', sourceHandle: 'out', targetHandle: 'in' });
    expect(result.engine.graph.getSnapshot().edges).toHaveLength(1);
    expect(result.engine.graph.getSnapshot().edges[0]).toMatchObject({ source: 'p1', target: 'p2' });

    result.onConnect({ source: 'p1', target: 'p1' });
    expect(toast).toHaveBeenCalledTimes(1);
    expect(result.engine.graph.getSnapshot().edges).toHaveLength(1);

    window.removeEventListener('pf-toast', toast as EventListener);
    wrapper.unmount();
  });

  it('onEdgesChange 的 remove 删除边', () => {
    const graph = makeGraph();
    graph.edges.push({ id: 'e1', source: 'p1', target: 'p2', sourceHandle: 'out', targetHandle: 'in' });
    const { result, wrapper } = mountComposable({ graph });
    result.onEdgesChange([{ id: 'e1', type: 'remove' }]);
    expect(result.engine.graph.getSnapshot().edges).toHaveLength(0);
    wrapper.unmount();
  });

  it('updateNodeData 经 core 更新节点数据', () => {
    const { result, wrapper } = mountComposable({ graph: makeGraph() });
    result.updateNodeData('p1', { lastError: 'boom', executionState: 'error' });
    const data = result.engine.graph.getSnapshot().nodes.find((n) => n.id === 'p1')!.data;
    expect(data.lastError).toBe('boom');
    expect(data.executionState).toBe('error');
    wrapper.unmount();
  });

  it('resetRun 重置运行态，stopRun 不抛错', () => {
    const { result, wrapper } = mountComposable({ graph: makeGraph() });
    expect(() => result.stopRun()).not.toThrow();
    result.resetRun();
    expect(result.runState.status).toBe('idle');
    expect(result.engine.getSnapshot().status).toBe('idle');
    wrapper.unmount();
  });

  it('卸载时取消订阅并 dispose 引擎（后续图变更不再同步）', () => {
    const { result, wrapper } = mountComposable({ graph: makeGraph() });
    const engine = result.engine;
    wrapper.unmount();
    engine.graph.addNode({
      id: 'after', type: 'prompt', position: { x: 0, y: 0 },
      data: { label: 'x', kind: 'prompt', contractId: 'c', contractVersion: '1' },
    });
    expect(result.nodes.value.map((n) => n.id)).not.toContain('after');
  });
});

describe('FlowNodeCard (Vue)', () => {
  const baseData = {
    label: '分类节点',
    kind: 'router' as const,
    contractId: 'cls',
    contractVersion: '2.0.0',
    routes: [
      { id: 'r1', field: 'intent', op: 'eq' as const, value: 'technical', target: 'p2', label: '技术' },
    ],
  };

  it('渲染标题、契约版本、router 图标与分支预览', () => {
    const wrapper = mount(FlowNodeCard, {
      props: { id: 'n1', data: baseData, selected: false } as never,
      global: { stubs: globalStubs },
    });
    expect(wrapper.find('.pf-node-title').text()).toBe('分类节点');
    expect(wrapper.find('.pf-node-contract').text()).toContain('cls@2.0.0');
    expect(wrapper.find('.pf-node-icon').text()).toBe('⑂');
    expect(wrapper.find('.pf-node-body').text()).toContain('技术 ← intent eq');
    expect(wrapper.find('.pf-node-chip').text()).toBe('ROUTER');
    expect(wrapper.findAll('.vue-flow__handle')).toHaveLength(4); // 1 target + 3 source
    wrapper.unmount();
  });

  it('按 executionState 与 selected 切换 class，错误信息优先于模板预览', () => {
    const wrapper = mount(FlowNodeCard, {
      props: {
        id: 'n2',
        selected: true,
        data: {
          label: 'P', kind: 'prompt', contractId: 'c', contractVersion: '1',
          executionState: 'error', lastError: '契约渲染失败',
        },
      } as never,
      global: { stubs: globalStubs },
    });
    const root = wrapper.find('.pf-node');
    expect(root.classes()).toContain('state-error');
    expect(root.classes()).toContain('selected');
    expect(wrapper.find('.pf-node-body').text()).toBe('契约渲染失败');
    expect(wrapper.find('.pf-state-text').text()).toBe('error');
    wrapper.unmount();
  });

  it('普通 prompt 节点只有 in/out 两个连接点并显示默认预览', () => {
    const wrapper = mount(FlowNodeCard, {
      props: {
        id: 'n3',
        selected: false,
        data: { label: 'P', kind: 'prompt', contractId: 'c', contractVersion: '1' },
      } as never,
      global: { stubs: globalStubs },
    });
    expect(wrapper.findAll('.vue-flow__handle')).toHaveLength(2);
    expect(wrapper.find('.pf-node-body').text()).toContain('契约 c 的模板将在运行时渲染');
    expect(wrapper.find('.pf-node-icon').text()).toBe('✦');
    wrapper.unmount();
  });
});
