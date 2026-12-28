import { render, screen, waitFor } from '@testing-library/react';
import { act, createRef, type RefObject } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';
import { builtinNodeTypesPlugin, type FlowGraph } from '@prompt-flow/core';
import { usePromptFlow } from './usePromptFlow';
import FlowNodeCard from './FlowNodeCard';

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

interface HarnessProps {
  options: Parameters<typeof usePromptFlow>[0];
  apiRef: RefObject<ReturnType<typeof usePromptFlow> | null>;
}

function Harness({ options, apiRef }: HarnessProps) {
  const api = usePromptFlow(options);
  apiRef.current = api;
  return (
    <div>
      <span data-testid="query">{api.query}</span>
      <span data-testid="status">{api.runState.status}</span>
      <ul data-testid="nodes">
        {api.nodes.map((n) => (
          <li key={n.id} data-id={n.id}>{n.data.label}</li>
        ))}
      </ul>
      <span data-testid="selected">{api.selectedNodeId ?? ''}</span>
    </div>
  );
}

function renderHook(options: Parameters<typeof usePromptFlow>[0] = {}) {
  const apiRef = createRef<ReturnType<typeof usePromptFlow>>();
  const utils = render(
    <ReactFlowProvider>
      <Harness options={options} apiRef={apiRef} />
    </ReactFlowProvider>,
  );
  const api = new Proxy({} as ReturnType<typeof usePromptFlow>, {
    get: (_target, key) => Reflect.get(apiRef.current as object, key),
  });
  return { api, ...utils };
}

function renderCard(ui: React.ReactElement) {
  return render(<ReactFlowProvider>{ui}</ReactFlowProvider>);
}

describe('usePromptFlow (React)', () => {
  it('初始化 query、节点与 idle 运行态并渲染到 DOM', () => {
    const { api } = renderHook({ graph: makeGraph(), query: '自定义问题' });
    expect(api.query).toBe('自定义问题');
    expect(api.nodes.map((n) => n.id)).toEqual(['p1', 'p2']);
    expect(api.edges).toEqual([]);
    expect(api.runState.status).toBe('idle');
    expect(screen.getByTestId('query').textContent).toBe('自定义问题');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('setQuery 更新输入状态（供输入框受控绑定）', () => {
    const { api } = renderHook({ graph: makeGraph() });
    act(() => api.setQuery('新的问题'));
    expect(screen.getByTestId('query').textContent).toBe('新的问题');
    expect(api.query).toBe('新的问题');
  });

  it('addNode 经 core 新增节点、触发重渲染并选中，未知类型无效', async () => {
    const { api } = renderHook({ plugins: [builtinNodeTypesPlugin] });
    const before = api.nodes.length;
    act(() => api.addNode('prompt', { x: 5, y: 5 }));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(before + 1));
    expect(api.selectedNodeId).toBe(api.nodes[api.nodes.length - 1].id);

    const count = api.nodes.length;
    act(() => api.addNode('not-a-real-type'));
    expect(api.nodes.length).toBe(count);
  });

  it('position 变更回写 core，remove 变更删除节点并重渲染', async () => {
    const { api } = renderHook({ graph: makeGraph() });

    act(() => api.onNodesChange([{ id: 'p1', type: 'position', position: { x: 9, y: 8 } }]));
    expect(api.engine.graph.getSnapshot().nodes.find((n) => n.id === 'p1')?.position).toEqual({ x: 9, y: 8 });

    act(() => api.onNodesChange([{ id: 'p2', type: 'remove' }]));
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(api.engine.graph.getSnapshot().nodes.map((n) => n.id)).toEqual(['p1']);
  });

  it('select 变更更新 selectedNodeId', () => {
    const { api } = renderHook({ graph: makeGraph() });
    act(() => api.onNodesChange([{ id: 'p2', type: 'select', selected: true }]));
    expect(screen.getByTestId('selected').textContent).toBe('p2');
    expect(api.selectedNode?.id).toBe('p2');
    act(() => api.setSelectedNodeId(null));
    expect(api.selectedNode).toBeNull();
  });

  it('合法 connect 写入 core 边，自环被拒绝并派发 pf-toast', () => {
    const { api } = renderHook({ graph: makeGraph(), plugins: [builtinNodeTypesPlugin] });
    const toast = vi.fn();
    window.addEventListener('pf-toast', toast as EventListener);

    act(() => api.onConnect({ source: 'p1', target: 'p2', sourceHandle: 'out', targetHandle: 'in' }));
    expect(api.engine.graph.getSnapshot().edges).toHaveLength(1);
    expect(api.engine.graph.getSnapshot().edges[0]).toMatchObject({ source: 'p1', target: 'p2' });

    act(() => api.onConnect({ source: 'p1', target: 'p1' }));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(api.engine.graph.getSnapshot().edges).toHaveLength(1);

    window.removeEventListener('pf-toast', toast as EventListener);
  });

  it('onEdgesChange 的 remove 删除边', () => {
    const graph = makeGraph();
    graph.edges.push({ id: 'e1', source: 'p1', target: 'p2', sourceHandle: 'out', targetHandle: 'in' });
    const { api } = renderHook({ graph });
    act(() => api.onEdgesChange([{ id: 'e1', type: 'remove' }]));
    expect(api.engine.graph.getSnapshot().edges).toHaveLength(0);
  });

  it('startRun / stopRun / resetRun 驱动引擎状态', async () => {
    const graph: FlowGraph = {
      nodes: [
        {
          id: 'p1',
          type: 'prompt',
          position: { x: 0, y: 0 },
          data: { label: 'A', kind: 'prompt', contractId: 'c', contractVersion: '1' },
        },
      ],
      edges: [],
    };
    const { api } = renderHook({ graph, plugins: [builtinNodeTypesPlugin] });
    let p!: Promise<unknown>;
    await act(async () => {
      p = api.startRun();
    });
    // 无契约/无 executor 的孤立节点会快速结束；stop/reset 均应可用
    act(() => api.stopRun());
    await act(async () => {
      await p.catch(() => undefined);
    });
    act(() => api.resetRun());
    expect(api.engine.getSnapshot().status).toBe('idle');
  });

  it('卸载时 dispose 引擎，后续图变更不再同步到 state', () => {
    const { api, unmount } = renderHook({ graph: makeGraph() });
    const engine = api.engine;
    unmount();
    act(() => {
      engine.graph.addNode({
        id: 'after', type: 'prompt', position: { x: 0, y: 0 },
        data: { label: 'x', kind: 'prompt', contractId: 'c', contractVersion: '1' },
      });
    });
    expect(api.nodes.map((n) => n.id)).not.toContain('after');
  });
});

describe('FlowNodeCard (React)', () => {
  const routerData = {
    label: '分类节点',
    kind: 'router' as const,
    contractId: 'cls',
    contractVersion: '2.0.0',
    routes: [
      { id: 'r1', field: 'intent', op: 'eq' as const, value: 'technical', target: 'p2', label: '技术' },
    ],
  };

  it('渲染标题、契约版本、router 图标、分支预览与 4 个连接点', () => {
    const { container } = renderCard(<FlowNodeCard id="n1" data={routerData as never} selected={false} />);
    expect(screen.getByText('分类节点')).toBeInTheDocument();
    expect(screen.getByText('cls@2.0.0')).toBeInTheDocument();
    expect(screen.getByText('⑂')).toBeInTheDocument();
    expect(container.querySelector('.pf-node-body')?.textContent).toContain('技术 ← intent eq');
    expect(screen.getByText('ROUTER')).toBeInTheDocument();
    expect(container.querySelectorAll('.react-flow__handle')).toHaveLength(4);
  });

  it('按 executionState 与 selected 切换 class，错误信息优先', () => {
    const { container } = renderCard(
      <FlowNodeCard
        id="n2"
        selected
        data={{
          label: 'P', kind: 'prompt', contractId: 'c', contractVersion: '1',
          executionState: 'error', lastError: '契约渲染失败',
        } as never}
      />,
    );
    const root = container.querySelector('.pf-node')!;
    expect(root.className).toContain('state-error');
    expect(root.className).toContain('selected');
    expect(container.querySelector('.pf-node-body')?.textContent).toBe('契约渲染失败');
    expect(container.querySelector('.pf-state-text')?.textContent).toBe('error');
  });

  it('普通 prompt 节点只有 in/out 两个连接点并显示默认预览', () => {
    const { container } = renderCard(
      <FlowNodeCard
        id="n3"
        selected={false}
        data={{ label: 'P', kind: 'prompt', contractId: 'c', contractVersion: '1' } as never}
      />,
    );
    expect(container.querySelectorAll('.react-flow__handle')).toHaveLength(2);
    expect(container.querySelector('.pf-node-body')?.textContent).toContain('契约 c 的模板将在运行时渲染');
    expect(screen.getByText('✦')).toBeInTheDocument();
  });
});
