import type { RunSnapshot } from '@prompt-flow/core';

const STATUS_TEXT: Record<string, string> = { idle: '待机', running: '运行中', success: '闭环完成', failed: '执行失败', stopped: '已停止' };

export default function RunPanel({ state, total, onRun, onStop }: { state: RunSnapshot; total: number; onRun: () => void; onStop: () => void }) {
  const color = state.status === 'running' ? 'var(--pf-state-running)'
    : state.status === 'success' ? 'var(--pf-state-success)'
    : state.status === 'failed' ? 'var(--pf-state-failed)'
    : state.status === 'stopped' ? 'var(--pf-state-blocked)' : 'var(--pf-state-idle)';
  const dotClass = state.status === 'running' ? 'running' : state.status === 'success' ? 'success' : state.status === 'failed' ? 'failed' : state.status === 'stopped' ? 'blocked' : '';
  const pct = state.status === 'success' ? 100 : Math.round((state.completedNodeIds.length / Math.max(1, total)) * 100);

  return (
    <div className="pf-runpanel">
      <div className="pf-run-head">
        <span className="pf-run-status">
          <span className={`pf-state-dot ${dotClass}`} />
          <span style={{ color }}>{STATUS_TEXT[state.status]}</span>
        </span>
        <div className="pf-run-metrics">
          <div className="pf-metric"><b>{state.completedNodeIds.length}/{total}</b><span>节点</span></div>
          <div className="pf-metric"><b>{state.iteration}</b><span>调度</span></div>
          <div className="pf-metric"><b>{state.tokens}</b><span>Tokens</span></div>
        </div>
        {state.status === 'running'
          ? <button className="pf-btn-primary pf-btn-stop" style={{ padding: '7px 16px' }} onClick={onStop}>■ 停止</button>
          : <button className="pf-btn-primary" style={{ padding: '7px 16px' }} onClick={onRun}>▶ 运行</button>}
      </div>
      <div className="pf-progress"><i style={{ width: `${pct}%` }} /></div>
      <div className="pf-logs">
        {state.logs.slice(-6).map((l, i) => (
          <div key={i} className={`pf-log ${l.level}`}>
            <time>{new Date(l.t).toLocaleTimeString('zh-CN', { hour12: false })}</time>
            <span>{l.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
