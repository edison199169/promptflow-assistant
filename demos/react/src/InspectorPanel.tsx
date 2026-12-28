import { useEffect, useState } from 'react';
import type { FlowNode, RunSnapshot } from '@prompt-flow/core';

interface Props {
  node: FlowNode | null;
  runState: RunSnapshot;
  engine: any;
  onDelete: (id: string) => void;
}

export default function InspectorPanel({ node, runState, engine, onDelete }: Props) {
  const [tab, setTab] = useState<'contract' | 'io' | 'trace'>('contract');
  useEffect(() => setTab('contract'), [node?.id]);

  if (!node) {
    return (
      <div className="pf-empty">
        <span className="pf-empty-icon">🧩</span>
        选中画布节点编辑 <b style={{ color: 'var(--pf-text-2)' }}>PromptContract</b>、模型与路由
        <br /><br />或从左侧拖入节点，点击「运行闭环」观察状态机与 executionTrace。
      </div>
    );
  }

  const contract = engine.contracts.get(node.data.contractId, node.data.contractVersion);
  const traces = runState.trace.filter((t) => t.nodeId === node.id);
  const last = traces[traces.length - 1];

  const updateData = (patch: Record<string, unknown>) => engine.graph.updateNodeData(node.id, patch);
  const updateContract = (patch: Record<string, unknown>) => {
    if (!contract) return;
    const c = structuredClone(contract);
    Object.assign(c, patch);
    engine.contracts.add(c);
    updateData({ contractId: c.id, contractVersion: c.version });
  };
  const updateModel = (key: 'provider' | 'name', value: string) =>
    updateContract({ model: { ...(contract.model ?? { provider: 'mock', name: 'mock' }), [key]: value } });
  const updateRoute = (i: number, key: string, value: string) => {
    const routes = structuredClone(node.data.routes ?? []);
    const r = routes[i] as any;
    r[key] = key === 'value' && (r.op === 'gt' || r.op === 'lt') ? Number(value) : value;
    updateData({ routes });
  };

  return (
    <>
      <div className="pf-tabs" style={{ padding: 0, marginBottom: 14 }}>
        {(['contract', 'io', 'trace'] as const).map((t) => (
          <button key={t} className={`pf-tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>
            {t === 'contract' ? '契约' : t === 'io' ? '输入/输出' : `轨迹${traces.length ? ` (${traces.length})` : ''}`}
          </button>
        ))}
      </div>

      {tab === 'contract' && (
        <div>
          <div className="pf-field">
            <label>节点名称</label>
            <input className="pf-input" value={node.data.label} onChange={(e) => updateData({ label: e.target.value })} />
          </div>

          {node.data.kind === 'router' ? (
            <div className="pf-field">
              <label>路由规则</label>
              {(node.data.routes ?? []).map((r, i) => (
                <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '1fr 70px', gap: 6, marginBottom: 8 }}>
                  <input className="pf-input" value={r.field} placeholder="field" onChange={(e) => updateRoute(i, 'field', e.target.value)} />
                  <select className="pf-select" value={r.op} onChange={(e) => updateRoute(i, 'op', e.target.value)}>
                    {['eq', 'neq', 'contains', 'gt', 'lt', 'exists', 'default'].map((op) => <option key={op}>{op}</option>)}
                  </select>
                  <input className="pf-input" value={String(r.value ?? '')} placeholder="value" onChange={(e) => updateRoute(i, 'value', e.target.value)} />
                  <input className="pf-input" value={r.target} placeholder="target" onChange={(e) => updateRoute(i, 'target', e.target.value)} />
                </div>
              ))}
            </div>
          ) : contract ? (
            <>
              <div className="pf-field">
                <label>契约 ID @ 版本</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="pf-input" style={{ flex: 1 }} value={node.data.contractId} onChange={(e) => updateData({ contractId: e.target.value })} />
                  <input className="pf-input" style={{ width: 86 }} value={node.data.contractVersion} onChange={(e) => updateData({ contractVersion: e.target.value })} />
                </div>
              </div>
              <div className="pf-field">
                <label>Role</label>
                <select className="pf-select" value={contract.role} onChange={(e) => updateContract({ role: e.target.value })}>
                  {['system', 'user', 'assistant', 'tool'].map((r) => <option key={r}>{r}</option>)}
                </select>
              </div>
              <div className="pf-field">
                <label>提示词模板（{'{{变量}}'}）</label>
                <textarea className="pf-textarea" value={contract.template} onChange={(e) => updateContract({ template: e.target.value })} />
              </div>
              <div className="pf-field" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div><label>Provider</label><input className="pf-input" value={contract.model?.provider ?? ''} onChange={(e) => updateModel('provider', e.target.value)} /></div>
                <div><label>Model</label><input className="pf-input" value={contract.model?.name ?? ''} onChange={(e) => updateModel('name', e.target.value)} /></div>
              </div>
              <div className="pf-field">
                <label>输出 Schema</label>
                <div className="pf-codeblock">{JSON.stringify(contract.outputSchema ?? { type: 'object' }, null, 2)}</div>
              </div>
              <div className="pf-kv"><span>重试</span><span>{contract.retryPolicy?.maxRetries ?? 0} 次</span></div>
              <div className="pf-kv"><span>记忆策略</span><span>{contract.memory?.strategy ?? 'full'}</span></div>
            </>
          ) : (
            <div className="pf-empty">未找到契约 {node.data.contractId}@{node.data.contractVersion}</div>
          )}
        </div>
      )}

      {tab === 'io' && (
        <div>
          <div className="pf-field"><label>最近输入</label>
            <div className="pf-codeblock">{JSON.stringify(last?.input ?? { 等待运行: '点击运行闭环' }, null, 2)}</div>
          </div>
          <div className="pf-field"><label>最近输出</label>
            <div className="pf-codeblock">{last?.output !== undefined ? JSON.stringify(last.output, null, 2) : '尚未执行'}</div>
          </div>
          {node.data.lastError && (
            <div className="pf-field"><label>错误</label>
              <div className="pf-codeblock" style={{ color: '#ff9aa8', borderColor: 'rgba(255,107,129,.35)' }}>{node.data.lastError}</div>
            </div>
          )}
        </div>
      )}

      {tab === 'trace' && (
        <div>
          {!traces.length && <div className="pf-empty"><span className="pf-empty-icon">⏱</span>暂无执行轨迹</div>}
          {traces.map((t) => (
            <div key={t.startedAt} className="pf-field">
              <div className="pf-kv">
                <span>{t.contractRef} · 尝试 {t.attempts}</span>
                <span style={{ color: t.status === 'success' ? 'var(--pf-state-success)' : t.status === 'failed' ? 'var(--pf-state-failed)' : 'var(--pf-state-running)' }}>{t.status}</span>
              </div>
              <div className="pf-kv"><span>耗时</span><span>{t.durationMs ?? '-'} ms</span></div>
              <div className="pf-kv"><span>Tokens</span><span>{t.tokenUsage?.total ?? '-'}</span></div>
              {t.error && <div className="pf-codeblock" style={{ marginTop: 8, color: '#ff9aa8' }}>{t.error}</div>}
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 18 }}>
        <button className="pf-icon-btn" style={{ width: '100%', justifyContent: 'center', color: '#ff9aa8' }} onClick={() => onDelete(node.id)}>
          删除节点
        </button>
      </div>
    </>
  );
}
