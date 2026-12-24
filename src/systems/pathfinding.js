/**
 * Lightweight A* pathfinding over a data-driven waypoint navigation graph.
 * Level data supplies { nodes: [{ id, x, z }], edges: [[a, b], ...] }.
 * Used by the Warden to route cleanly around hostel corridors when patrolling
 * or investigating noise events / last-seen positions.
 */

export class NavGraph {
  constructor(data = null) {
    this.nodes = new Map();
    this.adj = new Map();
    if (data) this.load(data);
  }

  load(data) {
    this.nodes.clear();
    this.adj.clear();
    if (!data || !data.nodes) return;

    for (const n of data.nodes) {
      this.nodes.set(n.id, { id: n.id, x: n.x, z: n.z });
      this.adj.set(n.id, []);
    }
    for (const [a, b] of data.edges || []) {
      const na = this.nodes.get(a);
      const nb = this.nodes.get(b);
      if (!na || !nb) continue;
      const cost = Math.hypot(nb.x - na.x, nb.z - na.z);
      this.adj.get(a).push({ id: b, cost });
      this.adj.get(b).push({ id: a, cost });
    }
  }

  hasNodes() {
    return this.nodes.size > 0;
  }

  findNearestNodeId(x, z) {
    let bestId = null;
    let bestD = Infinity;
    for (const n of this.nodes.values()) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        bestD = d;
        bestId = n.id;
      }
    }
    return bestId;
  }

  /**
   * Computes an A* path of world { x, z } points from (sx, sz) to (tx, tz).
   * Falls back to direct target [ { x: tx, z: tz } ] when no graph is defined.
   */
  findPath(sx, sz, tx, tz) {
    if (!this.hasNodes()) return [{ x: tx, z: tz }];

    const startId = this.findNearestNodeId(sx, sz);
    const goalId = this.findNearestNodeId(tx, tz);
    if (!startId || !goalId || startId === goalId) {
      return [{ x: tx, z: tz }];
    }

    const goal = this.nodes.get(goalId);
    const heuristic = (id) => {
      const n = this.nodes.get(id);
      return Math.hypot(goal.x - n.x, goal.z - n.z);
    };

    const open = new Set([startId]);
    const cameFrom = new Map();
    const gScore = new Map([[startId, 0]]);
    const fScore = new Map([[startId, heuristic(startId)]]);

    while (open.size > 0) {
      let current = null;
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          current = id;
        }
      }
      if (current === goalId) {
        const path = [];
        let cur = current;
        while (cur !== undefined) {
          const n = this.nodes.get(cur);
          path.push({ x: n.x, z: n.z });
          cur = cameFrom.get(cur);
        }
        path.reverse();
        path.push({ x: tx, z: tz });
        return path;
      }

      open.delete(current);
      const curG = gScore.get(current) ?? Infinity;
      for (const edge of this.adj.get(current) || []) {
        const tentative = curG + edge.cost;
        if (tentative < (gScore.get(edge.id) ?? Infinity)) {
          cameFrom.set(edge.id, current);
          gScore.set(edge.id, tentative);
          fScore.set(edge.id, tentative + heuristic(edge.id));
          open.add(edge.id);
        }
      }
    }

    return [{ x: tx, z: tz }];
  }
}
