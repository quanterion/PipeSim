import React from 'react';

function fmtDuration(ms) {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${r}s`;
}

function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  return dt.toLocaleString();
}

function StatusPill({ status }) {
  const map = {
    'In progress': 'pill-running',
    'Succeeded': 'pill-succeeded',
    'Failed': 'pill-failed',
    'Cancelled': 'pill-cancelled',
  };
  return <span className={`pill ${map[status] || ''}`}>{status}</span>;
}

export default function RunsListPage({ runs, onNewRun, onOpenRun }) {
  return (
    <>
      <div className="toolbar">
        <button className="tb-btn primary" onClick={onNewRun}>▶ Run new pipeline</button>
        <div className="tb-sep" />
        <div className="tb-info">{runs.length} run{runs.length === 1 ? '' : 's'}</div>
        <div className="tb-spacer" />
      </div>

      <main className="list-wrap">
        <table className="runs-table">
          <thead>
            <tr>
              <th>Pipeline name</th>
              <th>Run ID</th>
              <th>Run start</th>
              <th>Duration</th>
              <th>Status</th>
              <th>Triggered by</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {runs.length === 0 && (
              <tr>
                <td colSpan={7} className="empty">
                  No pipeline runs yet. Click <strong>Run new pipeline</strong> to start one.
                </td>
              </tr>
            )}
            {runs.map(r => (
              <tr key={r.id} className="run-row" onClick={() => onOpenRun(r.id)}>
                <td>
                  <span className="pipeline-name">⟳ {r.pipelineName}</span>
                </td>
                <td className="mono">{r.runId}</td>
                <td>{fmtDate(r.startedAt)}</td>
                <td>{r.status === 'In progress' ? <em>running…</em> : fmtDuration(r.durationMs)}</td>
                <td><StatusPill status={r.status} /></td>
                <td>{r.triggeredBy}</td>
                <td>
                  <button
                    className="link-btn"
                    onClick={(e) => { e.stopPropagation(); onOpenRun(r.id); }}
                  >
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    </>
  );
}
