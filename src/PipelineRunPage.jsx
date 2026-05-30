import React from 'react';
import { nodes, edges, NODE_W, NODE_H, scaledDurationMs } from './pipeline.js';

function fmtSec(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function useTick(active, intervalMs = 250) {
  const [, set] = React.useState(0);
  React.useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => set(x => x + 1), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);
}

export default function PipelineRunPage({
  run, speed, setSpeed, failureRate, setFailureRate, onCancel, onBack,
}) {
  const inProgress = run.status === 'In progress';
  useTick(inProgress);

  const counts = React.useMemo(() => {
    const c = { idle: 0, queued: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0 };
    Object.values(run.statuses).forEach(s => { c[s] = (c[s] || 0) + 1; });
    return c;
  }, [run.statuses]);

  const elapsedMs = (run.endedAt ? new Date(run.endedAt) : new Date()) - new Date(run.startedAt);

  return (
    <>
      <div className="toolbar">
        <button className="tb-btn" onClick={onBack}>← Back to runs</button>
        <button className="tb-btn" onClick={onCancel} disabled={!inProgress}>⊘ Cancel</button>
        <div className="tb-sep" />
        <label className="tb-ctrl">
          Speed
          <select value={speed} onChange={e => setSpeed(parseFloat(e.target.value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="4">4×</option>
          </select>
        </label>
        <label className="tb-ctrl">
          Failure rate
          <input
            type="range" min="0" max="0.5" step="0.05"
            value={failureRate}
            onChange={e => setFailureRate(parseFloat(e.target.value))}
          />
          <span className="tb-val">{Math.round(failureRate * 100)}%</span>
        </label>
        <div className="tb-spacer" />
        <div className="run-elapsed" title="Elapsed time">⏱ {fmtSec(elapsedMs)} / 5:00</div>
        <div className="run-meta">
          <span className={`pill pill-${pillClass(run.status)}`}>{run.status}</span>
        </div>
        <div className="legend">
          <Badge state="idle" /> {counts.idle}
          <Badge state="queued" /> {counts.queued}
          <Badge state="running" /> {counts.running}
          <Badge state="succeeded" /> {counts.succeeded}
          <Badge state="failed" /> {counts.failed}
          <Badge state="cancelled" /> {counts.cancelled}
        </div>
      </div>

      <main className="canvas-wrap">
        <PipelineCanvas statuses={run.statuses} progress={run.progress} />
        <aside className="log">
          <div className="log-title">Activity log</div>
          <div className="log-body">
            {run.log.length === 0 && <div className="log-empty">No activity yet.</div>}
            {run.log.map((l, i) => <div key={i} className="log-row">{l}</div>)}
          </div>
        </aside>
      </main>
    </>
  );
}

function pillClass(status) {
  return ({
    'In progress': 'running',
    'Succeeded': 'succeeded',
    'Failed': 'failed',
    'Cancelled': 'cancelled',
  })[status] || 'idle';
}

function Badge({ state }) {
  return <span className={`badge badge-${state}`} title={state} />;
}

function PipelineCanvas({ statuses, progress }) {
  const width = 1500;
  const height = 820;
  return (
    <div className="canvas">
      <svg width={width} height={height} className="edges">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#7a7a7a" />
          </marker>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#0078d4" />
          </marker>
        </defs>
        {edges.map(([from, to], i) => {
          const a = nodes.find(n => n.id === from);
          const b = nodes.find(n => n.id === to);
          const x1 = a.x + NODE_W;
          const y1 = a.y + NODE_H / 2;
          const x2 = b.x;
          const y2 = b.y + NODE_H / 2;
          const midX = (x1 + x2) / 2;
          const path = `M ${x1},${y1} C ${midX},${y1} ${midX},${y2} ${x2},${y2}`;
          const active = statuses[from] === 'succeeded' &&
            (statuses[to] === 'running' || statuses[to] === 'queued' || statuses[to] === 'succeeded');
          const flowing = statuses[from] === 'succeeded' &&
            (statuses[to] === 'running' || statuses[to] === 'queued');
          return (
            <g key={i}>
              <path d={path} className={`edge ${active ? 'edge-active' : ''}`}
                markerEnd={active ? 'url(#arrow-active)' : 'url(#arrow)'} />
              {flowing && <path d={path} className="edge-flow" />}
            </g>
          );
        })}
      </svg>

      {nodes.map(n => (
        <NodeCard key={n.id} node={n} status={statuses[n.id]} progress={progress[n.id]} />
      ))}
    </div>
  );
}

function NodeCard({ node, status, progress }) {
  const isPipeline = node.kind === 'pipeline';
  const durSec = Math.round(scaledDurationMs(node.id, 1) / 1000);
  const elapsedSec = Math.round(durSec * (progress || 0));
  return (
    <div
      className={`node node-${status}`}
      style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
    >
      <div className="node-head">
        <span className="node-title">{node.title}</span>
        {isPipeline && <span className="node-open">↗</span>}
        {status === 'running' && (
          <span className="node-timer">{elapsedSec}s / {durSec}s</span>
        )}
        <StatusDot status={status} />
      </div>
      <div className="node-body">
        <span className={`node-icon icon-${node.kind}`}>
          {node.kind === 'setVar' ? '(x)' : '▣'}
        </span>
        <div className="node-text">
          <div className="node-name">{node.name}</div>
          {node.sub && <div className="node-sub">{node.sub}</div>}
        </div>
      </div>
      {(status === 'running' || status === 'queued') && (
        <div className="node-progress">
          <div className="node-progress-bar" style={{ width: `${Math.round((progress || 0) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function StatusDot({ status }) {
  const map = {
    idle: { cls: 'dot-idle', glyph: '' },
    queued: { cls: 'dot-queued', glyph: '⋯' },
    running: { cls: 'dot-running', glyph: '' },
    succeeded: { cls: 'dot-succeeded', glyph: '✓' },
    failed: { cls: 'dot-failed', glyph: '✕' },
    cancelled: { cls: 'dot-cancelled', glyph: '⊘' },
  };
  const m = map[status] || map.idle;
  return <span className={`status-dot ${m.cls}`}>{m.glyph}</span>;
}
