// Pipeline definition: nodes (with absolute positions) and edges (dependencies).
// Layout mirrors the CMAS activity-run diagram.

export const NODE_W = 200;
export const NODE_H = 72;

export const nodes = [
  { id: 'setVar1',       kind: 'setVar',   title: 'Set variable',    name: 'Set variable1', x: 380,  y: 360, duration: 600 },
  { id: 'setRuntime',    kind: 'setVar',   title: 'Set variable',    name: 'Set runtime',   x: 380,  y: 460, duration: 600 },
  { id: 'datasetMgr',    kind: 'pipeline', title: 'Execute Pipeline', name: 'Dataset Manager', sub: 'Dataset Manager', x: 620,  y: 460, duration: 1200 },
  { id: 'cpModelDriver', kind: 'pipeline', title: 'Execute Pipeline', name: 'CP Model Driver', sub: 'CP Model Driver', x: 820,  y: 250, duration: 1400 },

  { id: 'unifiedModel',  kind: 'pipeline', title: 'Execute Pipeline', name: 'Unified Model', sub: 'Unified Model', x: 1020, y: 80,  duration: 1500 },
  { id: 'cpcmaNcn',      kind: 'pipeline', title: 'Execute Pipeline', name: 'CPCMA_NCN',     sub: 'CPCMA_NCN',     x: 1020, y: 180, duration: 1300 },
  { id: 'cocktail',      kind: 'pipeline', title: 'Execute Pipeline', name: 'Cocktail',      sub: 'Cocktail',      x: 1020, y: 280, duration: 1100 },

  { id: 'ncnv4',         kind: 'pipeline', title: 'Execute Pipeline', name: 'NCNv4',         sub: 'NCNv4',         x: 1020, y: 380, duration: 1600 },
  { id: 'publishZms',    kind: 'pipeline', title: 'Execute Pipeline', name: 'PublishZMSForNC…', sub: 'PublishZMSForNCNA…', x: 1240, y: 380, duration: 1000 },

  { id: 'cmasModelV2',   kind: 'pipeline', title: 'Execute Pipeline', name: 'CMAS Model V2…', sub: 'CMAS Model V2 Driver', x: 1020, y: 480, duration: 1700 },
  { id: 'cmasKpi',       kind: 'pipeline', title: 'Execute Pipeline', name: 'CMAS KPI',       sub: 'CMAS KPI',      x: 1240, y: 480, duration: 900 },

  { id: 'rawbPublish',   kind: 'pipeline', title: 'Execute Pipeline', name: 'RAWB Publish',  sub: 'RAWB Publish DPU', x: 1240, y: 580, duration: 1100 },

  { id: 'cmaRunHw',      kind: 'pipeline', title: 'Execute Pipeline', name: 'CMA Run Hw',    sub: 'CMA Run Hw',    x: 1020, y: 680, duration: 1500 },
  { id: 'cmaValidation', kind: 'pipeline', title: 'Execute Pipeline', name: 'CMA Validation', sub: 'Validation',   x: 1240, y: 680, duration: 800 },
];

export const edges = [
  ['setRuntime', 'datasetMgr'],
  ['setVar1', 'datasetMgr'],
  ['datasetMgr', 'cpModelDriver'],

  ['cpModelDriver', 'unifiedModel'],
  ['cpModelDriver', 'cpcmaNcn'],
  ['cpModelDriver', 'cocktail'],

  ['datasetMgr', 'ncnv4'],
  ['ncnv4', 'publishZms'],

  ['datasetMgr', 'cmasModelV2'],
  ['cmasModelV2', 'cmasKpi'],

  ['datasetMgr', 'rawbPublish'],

  ['datasetMgr', 'cmaRunHw'],
  ['cmaRunHw', 'cmaValidation'],
];

// Hard cap: every simulated run must complete within this wall-clock window.
export const MAX_RUN_MS = 5 * 60 * 1000;
// Per-node scheduling overhead used both for critical-path estimation and the
// real delay in App.jsx between a parent finishing and a child starting.
export const SCHEDULE_OVERHEAD_MS = 150;
// Default critical-path duration at speed = 1×. Picked so the user sees
// individual nodes complete in a few seconds while staying well under MAX_RUN_MS.
// Speed setting in the toolbar scales this further (0.5× → 2×, 4× → 0.5× wall time).
const TARGET_RUN_MS = 40_000;

// Critical path through the DAG using the raw `duration` weights + per-edge
// scheduling overhead. We scale every node so this path == TARGET_RUN_MS,
// guaranteeing the whole pipeline finishes within MAX_RUN_MS at speed = 1×.
function computeCriticalPathMs() {
  const childrenOf = {};
  const indeg = {};
  nodes.forEach(n => { childrenOf[n.id] = []; indeg[n.id] = 0; });
  edges.forEach(([a, b]) => { childrenOf[a].push(b); indeg[b] = (indeg[b] || 0) + 1; });

  const order = [];
  const queue = nodes.filter(n => indeg[n.id] === 0).map(n => n.id);
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const c of childrenOf[id]) {
      indeg[c]--;
      if (indeg[c] === 0) queue.push(c);
    }
  }

  const finish = {};
  const parentsOf = {};
  nodes.forEach(n => { parentsOf[n.id] = []; });
  edges.forEach(([a, b]) => { parentsOf[b].push(a); });

  for (const id of order) {
    const node = nodes.find(n => n.id === id);
    const ps = parentsOf[id];
    const parentFinish = ps.length ? Math.max(...ps.map(p => finish[p])) + SCHEDULE_OVERHEAD_MS : 0;
    finish[id] = parentFinish + node.duration;
  }
  return Math.max(...Object.values(finish));
}

export const CRITICAL_PATH_MS = computeCriticalPathMs();
export const DURATION_SCALE = TARGET_RUN_MS / CRITICAL_PATH_MS;

export function scaledDurationMs(nodeId, speed = 1) {
  const node = nodes.find(n => n.id === nodeId);
  return Math.max(120, (node.duration * DURATION_SCALE) / speed);
}
