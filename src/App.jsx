import React, { useEffect, useMemo, useRef, useState } from 'react';
import { nodes, edges, MAX_RUN_MS, scaledDurationMs } from './pipeline.js';
import { STATES } from './states.js';
import RunsListPage from './RunsListPage.jsx';
import PipelineRunPage from './PipelineRunPage.jsx';

const PARENTS = (() => {
  const m = {};
  nodes.forEach(n => { m[n.id] = []; });
  edges.forEach(([a, b]) => { m[b].push(a); });
  return m;
})();

const TICK_MS = 100;
const STORAGE_KEY = 'pipesim.runs.v1';

function loadRuns() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const nowMs = performance.now();
    const nowDate = Date.now();
    return arr.map(r => {
      const startedAt = r.startedAt ? new Date(r.startedAt) : new Date();
      const endedAt = r.endedAt ? new Date(r.endedAt) : null;
      const base = { ...r, startedAt, endedAt };
      if (base.status !== 'In progress') return base;

      // Resume: rebuild the session-only timestamps so the tick loop continues
      // from the saved progress instead of restarting from zero.
      const elapsedSinceStart = Math.max(0, nowDate - startedAt.getTime());
      const startedAtMs = nowMs - elapsedSinceStart;
      const progress = { ...(base.progress || {}) };
      const starts = {};
      Object.entries(base.statuses || {}).forEach(([id, st]) => {
        if (st === STATES.RUNNING) {
          const dur = scaledDurationMs(id, 1);
          const p = Math.min(0.999, progress[id] ?? 0);
          starts[id] = nowMs - p * dur;
        }
      });
      return {
        ...base,
        startedAtMs,
        progress,
        starts,
        log: [
          `[${new Date().toLocaleTimeString()}] Run resumed after page reload`,
          ...(base.log || []),
        ].slice(0, 300),
      };
    });
  } catch {
    return [];
  }
}

function saveRuns(runs) {
  if (typeof localStorage === 'undefined') return;
  try {
    // Drop session-only fields. `progress` IS persisted so an in-progress run
    // can resume from where it left off after a reload.
    const slim = runs.map(({ startedAtMs, starts, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    /* quota or serialization error — ignore */
  }
}

function initialStatuses() {
  const s = {};
  nodes.forEach(n => { s[n.id] = STATES.IDLE; });
  return s;
}
function initialProgress() {
  const p = {};
  nodes.forEach(n => { p[n.id] = 0; });
  return p;
}

function appendLog(log, msg) {
  const ts = new Date().toLocaleTimeString();
  return [`[${ts}] ${msg}`, ...log].slice(0, 300);
}

// Pure state transition for a single run on a tick.
// Returns a (possibly) new run object.
function advanceRun(run, now, speed, failureRate) {
  if (run.status !== 'In progress') return run;

  let statuses = run.statuses;
  let progress = run.progress;
  let starts = run.starts;
  let log = run.log;
  let mutated = false;

  const ensureCopy = () => {
    if (!mutated) {
      statuses = { ...statuses };
      progress = { ...progress };
      starts = { ...starts };
      mutated = true;
    }
  };

  // Hard cap on wall time.
  const wallElapsed = now - run.startedAtMs;
  if (wallElapsed >= MAX_RUN_MS) {
    ensureCopy();
    for (const id of Object.keys(statuses)) {
      if (statuses[id] === STATES.RUNNING) {
        statuses[id] = STATES.SUCCEEDED;
        progress[id] = 1;
      } else if (statuses[id] === STATES.QUEUED || statuses[id] === STATES.IDLE) {
        statuses[id] = STATES.CANCELLED;
      }
    }
    log = appendLog(log, 'Pipeline reached 5-minute time limit; finalizing');
  } else {
    // 1) Advance running nodes.
    for (const n of nodes) {
      if (statuses[n.id] !== STATES.RUNNING) continue;
      const dur = scaledDurationMs(n.id, speed);
      const startedAt = starts[n.id] ?? now;
      const p = Math.min(1, (now - startedAt) / dur);
      if (p >= 1) {
        ensureCopy();
        const failed = Math.random() < failureRate;
        statuses[n.id] = failed ? STATES.FAILED : STATES.SUCCEEDED;
        progress[n.id] = 1;
        log = appendLog(log, `${failed ? '✖' : '✓'} ${n.name} ${failed ? 'failed' : 'succeeded'}`);
      } else if (progress[n.id] !== p) {
        ensureCopy();
        progress[n.id] = p;
      }
    }

    // 2) Promote ready nodes (parents all succeeded → running, parent failed → cancelled).
    //    We do this against the updated `statuses` map.
    for (const n of nodes) {
      if (statuses[n.id] !== STATES.IDLE && statuses[n.id] !== STATES.QUEUED) continue;
      const ps = PARENTS[n.id];
      const anyFailed = ps.some(p => statuses[p] === STATES.FAILED || statuses[p] === STATES.CANCELLED);
      if (anyFailed) {
        ensureCopy();
        statuses[n.id] = STATES.CANCELLED;
        log = appendLog(log, `⊘ ${n.name} cancelled (upstream failed)`);
        continue;
      }
      const allOk = ps.every(p => statuses[p] === STATES.SUCCEEDED);
      if (allOk) {
        ensureCopy();
        statuses[n.id] = STATES.RUNNING;
        progress[n.id] = 0;
        starts[n.id] = now;
        log = appendLog(log, `▶ ${n.name} started`);
      }
    }
  }

  if (!mutated) return run;

  // 3) Finalization.
  const vals = Object.values(statuses);
  const stillActive = vals.some(s => s === STATES.RUNNING || s === STATES.QUEUED);
  let next = { ...run, statuses, progress, starts, log };
  if (!stillActive) {
    const anyFailed = vals.some(s => s === STATES.FAILED);
    const anyCancelled = vals.some(s => s === STATES.CANCELLED);
    const status = anyCancelled ? 'Cancelled' : anyFailed ? 'Failed' : 'Succeeded';
    const endedAt = new Date();
    next = {
      ...next,
      status,
      endedAt,
      durationMs: now - run.startedAtMs,
      log: appendLog(next.log, `Pipeline run ${status.toLowerCase()}`),
    };
  }
  return next;
}

export default function App() {
  const [runs, setRuns] = useState(loadRuns);
  const [view, setView] = useState({ name: 'list' });
  const [speed, setSpeed] = useState(1);
  const [failureRate, setFailureRate] = useState(0);

  const speedRef = useRef(speed);
  const failureRef = useRef(failureRate);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { failureRef.current = failureRate; }, [failureRate]);

  const hasActiveRun = runs.some(r => r.status === 'In progress');

  // Persist runs to localStorage when their identity or final status changes.
  const persistKey = useMemo(
    () => runs.map(r => `${r.id}:${r.status}`).join('|'),
    [runs],
  );
  useEffect(() => { saveRuns(runs); }, [persistKey]);

  // While a run is active, also snapshot periodically so progress survives a
  // reload. The tick loop runs every 100 ms; saving every second is plenty.
  const runsRef = useRef(runs);
  useEffect(() => { runsRef.current = runs; });
  useEffect(() => {
    if (!hasActiveRun) return undefined;
    const id = setInterval(() => saveRuns(runsRef.current), 1000);
    return () => clearInterval(id);
  }, [hasActiveRun]);

  // Single tick loop drives all in-progress runs forward.
  useEffect(() => {
    if (!hasActiveRun) return undefined;
    const id = setInterval(() => {
      const now = performance.now();
      setRuns(prev => {
        let changed = false;
        const next = prev.map(r => {
          const after = advanceRun(r, now, speedRef.current, failureRef.current);
          if (after !== r) changed = true;
          return after;
        });
        return changed ? next : prev;
      });
    }, TICK_MS);
    return () => clearInterval(id);
  }, [hasActiveRun]);

  const startNewRun = () => {
    const id = `run-${Date.now()}`;
    const startedAt = new Date();
    const startedAtMs = performance.now();
    const run = {
      id,
      pipelineName: 'CMAS',
      runId: id.slice(-12),
      status: 'In progress',
      startedAt,
      startedAtMs,
      endedAt: null,
      durationMs: null,
      triggeredBy: 'Manual',
      statuses: initialStatuses(),
      progress: initialProgress(),
      starts: {},
      log: [`[${startedAt.toLocaleTimeString()}] Pipeline run started (max 5m)`],
    };
    setRuns(prev => [run, ...prev]);
    setView({ name: 'run', id });
  };

  const cancelRun = (runId) => {
    setRuns(prev => prev.map(r => {
      if (r.id !== runId || r.status !== 'In progress') return r;
      const statuses = { ...r.statuses };
      Object.keys(statuses).forEach(k => {
        if (statuses[k] === STATES.RUNNING || statuses[k] === STATES.QUEUED || statuses[k] === STATES.IDLE) {
          statuses[k] = STATES.CANCELLED;
        }
      });
      const endedAt = new Date();
      return {
        ...r,
        statuses,
        status: 'Cancelled',
        endedAt,
        durationMs: performance.now() - r.startedAtMs,
        log: appendLog(r.log, 'Run cancelled'),
      };
    }));
  };

  const activeRun = view.name === 'run' ? runs.find(r => r.id === view.id) : null;

  return (
    <div className="app">
      <header className="topbar">
        <div className="crumbs">
          <span
            className={`crumb-link ${view.name === 'list' ? 'is-current' : ''}`}
            onClick={() => setView({ name: 'list' })}
          >
            All pipeline runs
          </span>
          {view.name === 'run' && activeRun && (
            <>
              <span className="crumb-sep">›</span>
              <span className="crumb-current">⟳ {activeRun.pipelineName} - Activity runs</span>
            </>
          )}
        </div>
      </header>

      {view.name === 'list' && (
        <RunsListPage
          runs={runs}
          onNewRun={startNewRun}
          onOpenRun={(id) => setView({ name: 'run', id })}
        />
      )}

      {view.name === 'run' && activeRun && (
        <PipelineRunPage
          run={activeRun}
          speed={speed}
          setSpeed={setSpeed}
          failureRate={failureRate}
          setFailureRate={setFailureRate}
          onCancel={() => cancelRun(activeRun.id)}
          onBack={() => setView({ name: 'list' })}
        />
      )}

      {view.name === 'run' && !activeRun && (
        <div className="missing">
          Run not found.{' '}
          <button className="link-btn" onClick={() => setView({ name: 'list' })}>
            Back to list
          </button>
        </div>
      )}
    </div>
  );
}
