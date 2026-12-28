import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { PromptNodeData } from '@prompt-flow/core';

const OUT_PORTS: Record<string, Array<{ id: string; label: string; top?: string }>> = {
  router: [
    { id: 'technical', label: '技术', top: '30%' },
    { id: 'billing', label: '计费', top: '55%' },
    { id: 'general', label: '通用', top: '80%' },
  ],
};

export default function FlowNodeCard({ data, selected }: NodeProps) {
  const d = data as PromptNodeData;
  const state = d.executionState ?? 'idle';
  const preview =
    d.kind === 'router'
      ? (d.routes ?? []).map((r) => `${r.label ?? r.target} ← ${r.field} ${r.op}`).join('   ·   ')
      : d.lastError ?? `契约 ${d.contractId} 的模板将在运行时渲染…`;
  const outs = OUT_PORTS[d.kind] ?? [{ id: 'out', label: '' }];
  const icon = d.kind === 'router' ? '⑂' : d.kind === 'tool' ? '⚙' : d.kind === 'output' ? '✓' : '✦';

  return (
    <div className={`pf-node state-${state} ${selected ? 'selected' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" />
      {outs.map((p) => (
        <Handle key={p.id} type="source" position={Position.Right} id={p.id} style={p.top ? { top: p.top } : undefined} />
      ))}
      <div className="pf-node-head">
        <span className="pf-node-icon">{icon}</span>
        <div style={{ minWidth: 0 }}>
          <div className="pf-node-title">{d.label}</div>
          <div className="pf-node-contract">{d.contractId}@{d.contractVersion}</div>
        </div>
      </div>
      <div className="pf-node-body">{preview}</div>
      <div className="pf-node-foot">
        <span className={`pf-state-dot ${state}`} />
        <span className="pf-state-text">{state}</span>
        <span className="pf-node-chip">{(d.kind ?? 'prompt').toUpperCase()}</span>
      </div>
    </div>
  );
}
