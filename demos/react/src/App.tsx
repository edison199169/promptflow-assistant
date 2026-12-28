import { useEffect, useMemo, useState } from 'react';
import { ReactFlow, Background, type NodeTypes } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { demoGraph, demoContracts, sharedPlugins } from '@prompt-flow/shared';
import { usePromptFlow, FlowNodeCard } from '@prompt-flow/react';
import '@prompt-flow/react/styles.css';
import InspectorPanel from './InspectorPanel';
import RunPanel from './RunPanel';

export default function App() {
  const pf = usePromptFlow({
    plugins: sharedPlugins,
    graph: structuredClone(demoGraph),
    contracts: demoContracts,
  });
  const { engine } = pf;
  const [toast, setToast] = useState('');

  useEffect(() => {
    const h = (e: Event) => {
      setToast((e as CustomEvent<string>).detail);
      window.setTimeout(() => setToast(''), 2400);
    };
    window.addEventListener('pf-toast', h);
    return () => window.removeEventListener('pf-toast', h);
  }, []);

  const nodeTypes = useMemo<NodeTypes>(
    () => ({ prompt: FlowNodeCard, router: FlowNodeCard, tool: FlowNodeCard, output: FlowNodeCard }),
    [],
  );

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/pf-node-type');
    if (!type) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    pf.addNode(type, { x: e.clientX - rect.left - 124, y: e.clientY - rect.top - 40 });
  };

  const exportJson = () => {
    const blob = new Blob([engine.serialize()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prompt-flow-react.json';
    a.click();
    URL.revokeObjectURL(url);
    setToast('已导出 JSON');
    window.setTimeout(() => setToast(''), 2000);
  };

  const defs = engine.registry.listNodeTypes();
  const plugins = engine.registry.listPlugins();

  return (
    <div className="pf-root">
      <header className="pf-topbar">
        <div className="pf-brand"><span className="pf-brand-mark">P</span>PromptFlow <small>React · @xyflow/react 适配</small></div>
        <div className="pf-query">
          <span style={{ color: 'var(--pf-text-3)' }}>⌕</span>
          <input value={pf.query} onChange={(e) => pf.setQuery(e.target.value)} placeholder="输入用户问题，驱动整条提示词流程…" />
        </div>
        <div className="pf-top-spacer" />
        <button className="pf-icon-btn" onClick={exportJson}>导出 JSON</button>
        <button className="pf-icon-btn" onClick={pf.resetRun}>重置状态</button>
        <button className="pf-btn-primary" disabled={pf.runState.status === 'running'} onClick={() => void pf.startRun()}>▶ 运行闭环</button>
      </header>

      <aside className="pf-palette">
        <div className="pf-panel-title">节点库 · Node Palette</div>
        {defs.map((d) => (
          <button key={d.type} className="pf-palette-item" draggable
            onDragStart={(e) => e.dataTransfer.setData('text/pf-node-type', d.type)}>
            <span className="pf-palette-icon">{d.icon === 'branch' ? '⑂' : d.icon === 'tool' ? '⚙' : d.icon === 'check' ? '✓' : '✦'}</span>
            <span><b>{d.title}</b><span>{d.description}</span></span>
          </button>
        ))}
        <div className="pf-panel-title" style={{ marginTop: 20 }}>插件 · {plugins.length}</div>
        <div className="pf-plugin-list">
          {plugins.map((p) => (
            <div key={p.name} className="pf-plugin-chip">
              <span className="pf-dot" />{p.name}
              <span style={{ marginLeft: 'auto', color: 'var(--pf-text-3)' }}>{p.version}</span>
            </div>
          ))}
        </div>
      </aside>

      <main className="pf-canvas-wrap" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        <ReactFlow
          nodes={pf.nodes as any}
          edges={pf.edges as any}
          nodeTypes={nodeTypes}
          onNodesChange={pf.onNodesChange}
          onEdgesChange={pf.onEdgesChange}
          onConnect={pf.onConnect}
          onNodeClick={(_, node) => pf.setSelectedNodeId(node.id)}
          onPaneClick={() => pf.setSelectedNodeId(null)}
          fitView
          minZoom={0.3}
          maxZoom={1.8}
          className="pf-reactflow"
        >
          <Background gap={26} size={1} color="rgba(255,255,255,0.10)" />
        </ReactFlow>
        <div className={`pf-toast ${toast ? 'show' : ''}`}>{toast}</div>
      </main>

      <aside className="pf-inspector">
        <div className="pf-inspector-scroll">
          <InspectorPanel node={pf.selectedNode} runState={pf.runState} engine={engine}
            onDelete={(id) => { engine.graph.removeNode(id); pf.setSelectedNodeId(null); }} />
        </div>
        <RunPanel state={pf.runState} total={pf.nodes.length} onRun={() => void pf.startRun()} onStop={pf.stopRun} />
      </aside>
    </div>
  );
}
