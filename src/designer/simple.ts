/**
 * The simple check of a designed section, as a hand calculation with the tables of PERI: the loads of
 * the decks, the point loads, the ballast and the weight of the parts are taken down from part to part
 * by statics alone (single-span beams, cantilevers, columns), each part is compared with its
 * permissible load of the tables (characteristic loads; the tables contain γ_F = 1.5), and the section
 * is checked against overturning (γ = 1.5 where a load overturns, 0.9 where a permanent load holds):
 * the least ballast G min, the force of the anchors.
 *
 * No frame analysis: no wind, no notional horizontal load, no bending of the standards, no rosette
 * nodes, no deflections, no second order. The frame is taken as braced: the standards buckle between
 * the levels of their ledgers.
 */
import { findFlexConfig, standardBuckling } from '../core/latticePeri';
import { COUPLER, UBK_HEAD, bracketZul, coupledTubeZul, ledgerZul, ubkData, ublData } from '../scaffold/upflex';
import { GRAVITY, BALLAST_STEP, anchorAngle, ballastBeside, type BallastPlace, cat, connectors, deckLoad, deckSpan, ends, flexGirders, seats, standards, type Design, type Placed } from './design';
import { FLEX_H } from './catalog';

const kN = 1e3;
/** partial factor of the loads contained in the permissible loads of the tables */
export const SIMPLE_GAMMA = 1.5;
/** overturning: factor of the loads that overturn / of the permanent loads that hold (variable loads
 * that hold are left out) */
export const TIP_GAMMA = { over: 1.5, hold: 0.9 };
/** permissible slip force of a coupler EN 74-1 class B (15 / 1.1 / 1.5), N: tubes, anchors */
export const COUPLER_ZUL = COUPLER.FsRd / SIMPLE_GAMMA;

const near = (a: number, b: number, t = 0.011) => Math.abs(a - b) <= t;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** permanent and variable part of a load, N */
interface GQ {
  G: number;
  Q: number;
}
const gq = (G = 0, Q = 0): GQ => ({ G, Q });
const add = (a: GQ, b: GQ, f = 1) => {
  a.G += b.G * f;
  a.Q += b.Q * f;
};
const sum = (a: GQ) => a.G + a.Q;

export type SimpleCheckKind = 'ledger' | 'ledgerEnd' | 'bracket' | 'standard' | 'base' | 'jack' | 'diagonal' | 'tube' | 'girder' | 'anchor' | 'uplift';

/** a part against its permissible load */
export interface SimpleCheck {
  part: string;
  check: SimpleCheckKind;
  /** the quantity compared: line load, force, moment */
  sym: 'q' | 'N' | 'F' | 'V' | 'M';
  /** acting and permissible value (characteristic), N/m, N or Nm */
  load: number;
  zul: number;
  eta: number;
  /** what the permissible value is taken from (key of a note) and its numbers */
  note: string;
  params?: Record<string, number | string>;
}

/** overturning about the outermost support of one side */
export interface SimpleTip {
  side: 'left' | 'right';
  /** the support it turns about */
  x: number;
  /** design moments, Nm: overturning (γ = 1.5) and holding (permanent loads, γ = 0.9) */
  over: number;
  hold: number;
  /** over / hold (Infinity: nothing holds) */
  eta: number;
}

/** how the section is kept from overturning */
export interface SimpleStability {
  tips: SimpleTip[];
  /**
   * stable: stands by itself; ballast: with the ballast drawn (G min found for one without a weight);
   * anchors: held by its anchors; fails: overturns (no anchors, no or not enough ballast)
   */
  state: 'stable' | 'ballast' | 'anchors' | 'fails';
  /** largest moment missing without anchors and without the ballast to be found, Nm (design) */
  missing: number;
  /** ballast without a weight: the least weight, kg (each; 0: none needed, null: none holds) */
  gmin?: number | null;
  /** what would hold it, when it needs holding: one anchor at the level z, or a ballast at x */
  suggest?: { anchorZ: number; anchorF: number; ballastX?: number; ballastKg?: number };
}

/** the truss of a standard hanging on a diagonal: its horizontal forces in the two levels */
export interface SimpleThrust {
  /** the diagonal or tube */
  part: string;
  /** the standard it carries the load into */
  on: string;
  /** levels of its ends, m, and the horizontal force there (characteristic), N */
  zTop: number;
  zBottom: number;
  H: number;
  /** anchors at these levels (within 0.3 m), if any */
  anchors: string[];
  /** both levels are anchored */
  held: boolean;
  /** not anchored: the braced bay beside the standard that takes the couple — its diagonal, the
   * standard on its other side and the vertical force pair ± dV on the two standards (characteristic) */
  brace?: { part: string; other: string; dV: number };
}

export interface SimpleBase {
  part: string;
  x: number;
  /** characteristic reaction, N: permanent and variable loads */
  G: number;
  Q: number;
}

export interface SimpleIssue {
  /**
   * unsupported: a ledger without a standard at an end; hanging: a standard on nothing without a
   * diagonal; noTable: no permissible load in the tables; continuous: a girder over more than two
   * supports; cycle: parts carrying each other; horizontal: a horizontal load (overturning only)
   */
  key: string;
  parts: string[];
}

export interface SimpleResult {
  checks: SimpleCheck[];
  /** largest utilisation of each part */
  eta: Map<string, number>;
  bases: SimpleBase[];
  stability: SimpleStability;
  thrusts: SimpleThrust[];
  /** design force of each anchor, N (overturning and the trusses of hanging standards) */
  anchors: Map<string, number>;
  issues: SimpleIssue[];
  /** sums of the loads of the section (characteristic), N */
  sumG: number;
  sumQ: number;
  maxEta: number;
  /** where ballast holds the section down (uplift of a support, overturning) and how much */
  ballastPlan: BallastPlace[];
}

export interface SimpleOptions {
  /** weight of the parts themselves (default: counted) */
  selfWeight?: boolean;
}

// ---------------------------------------------------------------- the parts of the tables

/** tube of a standard: outer diameter, wall, yield strength (Tabellenbuch p. 10 / 11) */
function tubeOf(p: Placed): [number, number, number] {
  const n = `${cat(p).name} ${cat(p).desc}`;
  if (/UVR-2/i.test(n)) return [48.3, 2.7, 320];
  if (/UVB/i.test(n) || /UVH\s*165/i.test(n)) return [48.3, 3.6, 355];
  return [48.3, 3.2, 320];
}
/** rosette of 6 mm (second generation) */
const rosette6 = (p: Placed) => /-2\b/.test(cat(p).name) || /UVB\s*(25|50)\b/i.test(cat(p).name);

/** reinforced ledger (its own table) */
const isUhv = (p: Placed) => /UHV/i.test(cat(p).name);
/** line loads of a ledger act between its wedge heads: their part of the end reaction, as the tables
 * take it (zul V = zul q · (L − 0.115 m) / 2 for the short ledgers) */
const LEDGER_HEADS = 0.115;

/** weight of a part, N */
function weight(p: Placed): number {
  const c = cat(p);
  if (c.kind === 'tube') {
    const L = Math.hypot((p.x2 ?? p.x) - p.x, (p.z2 ?? p.z) - p.z);
    return (3.55 * Math.max(L, 0.1) + 2 * 1.12) * GRAVITY;
  }
  return (c.kg ?? 0) * GRAVITY;
}

// ---------------------------------------------------------------- statics of the beams

interface PointLoad extends GQ {
  x: number;
  /** the part's own weight: not in its own check (the tables are for the loads on it) */
  own?: boolean;
  /** standard standing on it */
  from?: string;
}
interface LineLoad {
  x0: number;
  x1: number;
  /** N/m */
  g: number;
  q: number;
  own?: boolean;
}

interface Beam {
  id: string;
  kind: 'ledger' | 'bracket' | 'girder';
  parts: Placed[];
  x0: number;
  x1: number;
  z: number;
  /** supports along it: the standard carrying it there */
  sup: { x: number; v: string }[];
  lines: LineLoad[];
  points: PointLoad[];
}

/** loads as points (a line load in pieces between the given cuts) */
function pieces(lines: LineLoad[], points: PointLoad[], cuts: number[]): PointLoad[] {
  const out: PointLoad[] = [...points];
  for (const l of lines) {
    const xs = [l.x0, ...cuts.filter((c) => c > l.x0 + 1e-9 && c < l.x1 - 1e-9), l.x1];
    for (let i = 0; i + 1 < xs.length; i++) {
      const len = xs[i + 1] - xs[i];
      if (len > 1e-9) out.push({ x: (xs[i] + xs[i + 1]) / 2, G: l.g * len, Q: l.q * len, ...(l.own ? { own: true } : {}) });
    }
  }
  return out;
}

/**
 * Reactions of a beam on its supports: one — a cantilever; two — a single span (loads beyond a support
 * by the lever); more — each span on its own, as hinged over the inner supports.
 */
function beamReactions(b: Beam, points: PointLoad[]): GQ[] {
  const s = b.sup.map((q) => q.x);
  const R = s.map(() => gq());
  if (!s.length) return R;
  for (const p of pieces(b.lines, points, s)) {
    if (s.length === 1) {
      add(R[0], p);
      continue;
    }
    let i = 0;
    while (i + 2 < s.length && p.x > s[i + 1]) i++;
    const L = s[i + 1] - s[i];
    add(R[i], p, (s[i + 1] - p.x) / L);
    add(R[i + 1], p, (p.x - s[i]) / L);
  }
  return R;
}

// ---------------------------------------------------------------- the check

/** a vertical part of a column: jack, base standard, standard */
interface Vert {
  id: string;
  p: Placed;
  x: number;
  z0: number;
  z1: number;
  rosettes: number[];
  /** what it stands on */
  below: { t: 'ground' } | { t: 'v'; id: string } | { t: 'beam'; id: string; x: number } | { t: 'hang' };
}

export function simpleCheck(d: Design, opt: SimpleOptions = {}): SimpleResult {
  const own = opt.selfWeight !== false;
  const issues = new Map<string, Set<string>>();
  const issue = (key: string, ...parts: string[]) => {
    const s = issues.get(key) ?? new Set<string>();
    parts.forEach((p) => s.add(p));
    issues.set(key, s);
  };
  const kindOf = (p: Placed) => cat(p)?.kind;

  // ---- the columns
  const info = new Map(standards(d).map((s) => [s.part.id, s]));
  const verts: Vert[] = [];
  for (const p of d.parts) {
    const k = kindOf(p);
    if (k === 'jack') verts.push({ id: p.id, p, x: p.x, z0: p.z, z1: r3(p.z + (p.ext ?? 0.2)), rosettes: [], below: { t: 'ground' } });
    else if (k === 'standard' || k === 'base') {
      const s = info.get(p.id)!;
      verts.push({ id: p.id, p, x: p.x, z0: s.z0, z1: s.z1, rosettes: s.rosettes, below: { t: 'hang' } });
    }
  }
  const vert = new Map(verts.map((v) => [v.id, v]));
  /** the standard a part is wedged to at a point */
  const vertAt = (x: number, z: number): Vert | undefined => {
    const c = verts.filter((v) => v.rosettes.length && near(v.x, x, 0.02) && z >= v.z0 - 0.011 && z <= v.z1 + 0.011);
    return c.find((v) => v.rosettes.some((r) => near(r, z, 0.02))) ?? c[0];
  };

  // ---- the beams: ledgers, brackets, lattice girders
  const beams: Beam[] = [];
  const beamOf = new Map<string, Beam>();
  for (const p of d.parts) {
    const k = kindOf(p);
    if (k !== 'ledger' && k !== 'bracket') continue;
    const [xa, , xb] = ends(p);
    const b: Beam = { id: p.id, kind: k, parts: [p], x0: Math.min(xa, xb), x1: Math.max(xa, xb), z: p.z, sup: [], lines: [], points: [] };
    for (const x of k === 'ledger' ? [b.x0, b.x1] : [p.x]) {
      const v = vertAt(x, p.z);
      if (v) b.sup.push({ x, v: v.id });
    }
    beams.push(b);
    beamOf.set(p.id, b);
  }
  const conns = connectors(d);
  for (const chain of flexGirders(d)) {
    const z = chain[0].z;
    const b: Beam = { id: chain[0].id, kind: 'girder', parts: chain, x0: chain[0].x, x1: r3(chain[chain.length - 1].x + cat(chain[chain.length - 1]).L), z, sup: [], lines: [], points: [] };
    beams.push(b);
    for (const p of chain) beamOf.set(p.id, b);
    for (const c of conns) if (near(c.z, z) && c.x > b.x0 - 0.011 && c.x < b.x1 + 0.011) beamOf.set(c.part.id, b);
  }
  /** the ledger or girder under a point (a spigot, the end of a ledger diagonal) */
  const beamAt = (x: number, z: number): Beam | undefined =>
    beams.find((b) => b.kind === 'ledger' && near(b.z, z, 0.06) && x >= b.x0 - 0.011 && x <= b.x1 + 0.011) ?? beams.find((b) => b.kind === 'girder' && z >= b.z - 0.011 && z <= b.z + FLEX_H + 0.2 && x >= b.x0 - 0.011 && x <= b.x1 + 0.011);

  // ---- what each column part stands on
  const st = seats(d);
  for (const v of verts) {
    if (kindOf(v.p) === 'jack') continue;
    const seat = st.find((q) => q.by !== v.id && near(q.x, v.x, 0.02) && near(q.z, v.z0, 0.02));
    const by = seat && d.parts.find((p) => p.id === seat.by);
    const k = by && kindOf(by);
    if (by && (k === 'standard' || k === 'base' || k === 'jack')) v.below = { t: 'v', id: by.id };
    else if (by && k === 'bracket') v.below = { t: 'beam', id: by.id, x: seat!.x };
    else if (by && (k === 'spigot' || k === 'connector')) {
      const b = k === 'connector' ? beamOf.get(by.id) : beamAt(by.x, by.z);
      v.below = b ? { t: 'beam', id: b.id, x: by.x } : { t: 'hang' };
    } else if (v.z0 <= 0.001) v.below = { t: 'ground' };
  }
  const above = new Map<string, string[]>();
  for (const v of verts) if (v.below.t === 'v') above.set(v.below.id, [...(above.get(v.below.id) ?? []), v.id]);
  /** the column of a part: itself and all that stands on it */
  const stack = (id: string): Vert[] => [vert.get(id)!, ...(above.get(id) ?? []).flatMap(stack)];
  /** the lowest part of the column of a part */
  const foot = (v: Vert): Vert => (v.below.t === 'v' && vert.has(v.below.id) ? foot(vert.get(v.below.id)!) : v);
  const hanging = (v: Vert) => foot(v).below.t === 'hang';

  // ---- supports of the girders: standards their elements are wedged into, standards under a connector
  for (const b of beams) {
    if (b.kind !== 'girder') continue;
    const nodes = [...new Set(b.parts.flatMap((p) => [r3(p.x), r3(p.x + cat(p).L)]))].sort((p, q) => p - q);
    for (const x of nodes) {
      const v = vertAt(x, b.z);
      if (v && !hanging(v)) b.sup.push({ x, v: v.id });
    }
    for (const c of conns) {
      if (beamOf.get(c.part.id) !== b || b.sup.some((s) => near(s.x, c.x, 0.02))) continue;
      const v = verts.find((q) => q.rosettes.length && near(q.x, c.x, 0.02) && near(q.z1, c.bottom, 0.02));
      if (v && !hanging(v)) b.sup.push({ x: c.x, v: v.id });
    }
    b.sup.sort((p, q) => p.x - q.x);
  }

  // ---- hanging columns: carried by the girder they hang under or are wedged to, else by their
  // diagonals and tubes (the vertical load in equal parts)
  interface Carrier {
    /** the lowest part of the hanging column */
    h: string;
    girder?: { beam: string; x: number };
    /** sin: of the diagonal between its heads; lever: axis distance of the standards over the rise */
    diags: { part: Placed; far: string; zFar: number; zNear: number; sin: number; lever: number }[];
  }
  const carriers: Carrier[] = [];
  for (const h of verts) {
    if (h.below.t !== 'hang') continue;
    const col = stack(h.id);
    const ids = new Set(col.map((v) => v.id));
    const car: Carrier = { h: h.id, diags: [] };
    const onCol = (x: number, z: number) => col.some((v) => near(v.x, x, 0.02) && z >= v.z0 - 0.011 && z <= v.z1 + 0.011);
    // under a connector, or the elements of a girder wedged into its rosettes
    const c = conns.find((q) => col.some((v) => near(v.x, q.x, 0.02) && near(v.z1, q.bottom, 0.02)));
    const g = c ? beamOf.get(c.part.id) : beams.find((b) => b.kind === 'girder' && b.parts.some((p) => onCol(p.x, b.z) || onCol(r3(p.x + cat(p).L), b.z)));
    if (g) car.girder = { beam: g.id, x: h.x };
    else
      for (const p of d.parts) {
        const k = kindOf(p);
        if (k !== 'diagonal' && k !== 'tube') continue;
        const [xa, za, xb, zb] = ends(p);
        const a = onCol(xa, za);
        const e = onCol(xb, zb);
        if (a === e) continue;
        const [xn, zn, xf, zf] = a ? [xa, za, xb, zb] : [xb, zb, xa, za];
        const far = k === 'tube' ? verts.find((v) => !ids.has(v.id) && v.rosettes.length && near(v.x, xf, 0.06) && zf >= v.z0 - 0.011 && zf <= v.z1 + 0.011) : vertAt(xf, zf);
        if (!far || ids.has(far.id)) continue;
        // the diagonal between its heads beside the standards (approval, annex A, p. 20)
        const run = Math.max(Math.abs(xf - xn) - (k === 'diagonal' ? 2 * UBK_HEAD.ex : 0), 0.01);
        const rise = Math.abs(zf - zn);
        const len = Math.hypot(run, rise);
        if (rise / len < 0.05) continue;
        car.diags.push({ part: p, far: far.id, zFar: zf, zNear: zn, sin: rise / len, lever: Math.abs(xf - xn) / rise });
      }
    if (!car.girder && !car.diags.length) issue('hanging', ...col.map((v) => v.id));
    carriers.push(car);
  }

  // ---- braced bays: the couple of a hanging truss (± H in its two levels) is the moment of its load
  // about the standard it hangs on. Without anchors a bay beside that standard with a diagonal carries
  // it: the diagonal takes H, the two standards of the bay a vertical pair ± M / b (the lever rule).
  interface Brace {
    car: Carrier;
    diag: Carrier['diags'][number];
    part: Placed;
    /** column parts at its ends: on the standard of the truss, on the other one */
    onF: string;
    onN: string;
    /** the vertical pair per newton carried by the hanging diagonal */
    f: number;
    /** the diagonal per newton of H, its sign */
    n: number;
    tension: boolean;
  }
  const carried = new Set(carriers.flatMap((c) => c.diags.map((g) => g.part.id)));
  /** a diagonal, ledger diagonal or tube: its ends at the axes of the standards (the column part there) */
  const braceEnds = (p: Placed): { x: number; z: number; v?: Vert }[] | undefined => {
    const c = cat(p);
    let pts: [number, number][];
    if (!c) return undefined;
    if (c.kind === 'diagonal' || c.kind === 'tube') {
      const [xa, za, xb, zb] = ends(p);
      pts = [[xa, za], [xb, zb]];
    } else if (c.kind === 'ubl') {
      const lo = (p.dir ?? 1) > 0 ? p.x : p.x + c.L;
      pts = [[lo, p.z], [(p.dir ?? 1) > 0 ? p.x + c.L : p.x, p.z + (c.H ?? 2)]];
    } else return undefined;
    return pts.map(([x, z]) => ({ x, z, v: c.kind === 'tube' ? verts.find((w) => w.rosettes.length && near(w.x, x, 0.06) && z >= w.z0 - 0.011 && z <= w.z1 + 0.011) : vertAt(x, z) }));
  };
  const braces: Brace[] = [];
  for (const car of carriers)
    for (const g of car.diags) {
      const F = vert.get(g.far)!;
      const colF = new Set(stack(foot(F).id).map((v) => v.id));
      const colH = new Set(stack(car.h).map((v) => v.id));
      const side = Math.sign(vert.get(car.h)!.x - F.x);
      const [zTop, zBottom] = [Math.max(g.zFar, g.zNear), Math.min(g.zFar, g.zNear)];
      let best: Brace | undefined;
      let bestB = Infinity;
      for (const p of d.parts) {
        if (p.id === g.part.id || carried.has(p.id)) continue;
        const e = braceEnds(p);
        if (!e || !e[0].v || !e[1].v) continue;
        const i = colF.has(e[0].v.id) ? 0 : colF.has(e[1].v.id) ? 1 : -1;
        if (i < 0) continue;
        const [ef, en] = [e[i], e[1 - i]];
        const N = en.v!;
        if (colF.has(N.id) || colH.has(N.id) || hanging(N) || Math.sign(N.x - F.x) !== -side) continue;
        const rise = Math.abs(ef.z - en.z);
        if (rise < 0.3 || Math.max(ef.z, en.z) < zBottom - 0.3 || Math.min(ef.z, en.z) > zTop + 0.3) continue;
        const b = Math.abs(N.x - F.x);
        if (b >= bestB || b < 0.2) continue;
        const k = cat(p).kind;
        // between the heads beside the standards (UBK), between its ends on the ledgers (UBL), the tube
        const [xa, za, xb, zb] = ends(p);
        const run = Math.max(Math.abs(xb - xa) - (k === 'diagonal' ? 2 * UBK_HEAD.ex : 0), 0.01);
        const len = Math.hypot(run, Math.abs(zb - za));
        bestB = b;
        best = { car, diag: g, part: p, onF: ef.v!.id, onN: N.id === en.v!.id ? en.v!.id : N.id, f: (g.lever * (zTop - zBottom)) / b, n: len / run, tension: ef.z > en.z };
      }
      if (best) braces.push(best);
    }

  // ---- the loads
  const into = new Map<string, GQ>();
  const prims: { x: number; G: number; Q: number }[] = [];
  const primLines: { x0: number; x1: number; g: number; q: number }[] = [];
  const horizontal: { z: number; F: number }[] = [];
  const toVert = (v: Vert, l: GQ) => {
    const t = into.get(v.id) ?? gq();
    add(t, l);
    into.set(v.id, t);
  };
  /** a weight at a point: into the standard there, else onto the beam there */
  const drop = (x: number, z: number, W: number) => {
    if (W <= 0) return;
    prims.push({ x, G: W, Q: 0 });
    const v = vertAt(x, z) ?? verts.find((q) => q.rosettes.length && near(q.x, x, 0.06) && z >= q.z0 - 0.011 && z <= q.z1 + 0.011);
    if (v) return toVert(v, gq(W));
    const b = beamAt(x, z);
    if (b) b.points.push({ x, G: W, Q: 0 });
  };
  for (const p of d.parts) {
    const c = cat(p);
    if (!c) continue;
    const W = own ? weight(p) : 0;
    const b = beamOf.get(p.id);
    const v = vert.get(p.id);
    if (v) {
      if (W > 0) {
        prims.push({ x: v.x, G: W, Q: 0 });
        toVert(v, gq(W));
      }
    } else if (b && c.kind !== 'connector') {
      const [xa, , xb] = ends(p);
      const [x0, x1] = [Math.min(xa, xb), Math.max(xa, xb)];
      if (W > 0 && x1 > x0) {
        b.lines.push({ x0, x1, g: W / (x1 - x0), q: 0, own: true });
        primLines.push({ x0, x1, g: W / (x1 - x0), q: 0 });
      }
      const w = deckSpan(p);
      if (p.deck && w > 0 && x1 > x0) {
        const l = { x0, x1, g: d.settings.g * w, q: p.deck.work ? deckLoad(d, p) * w : 0 };
        b.lines.push(l);
        primLines.push(l);
      }
    } else if (c.kind === 'connector' && b) {
      if (W > 0) {
        prims.push({ x: p.x, G: W, Q: 0 });
        b.points.push({ x: p.x, G: W, Q: 0, own: true });
      }
    } else if (c.kind === 'clamp' || c.kind === 'spigot') drop(p.x, p.z, W);
    else {
      // diagonals, tubes: half at each end
      const [xa, za, xb, zb] = ends(p);
      drop(xa, za, W / 2);
      drop(xb, zb, W / 2);
    }
  }
  /** the weight of each ballast: its own, or `kg` for one without */
  const ballast = (kg: number) => (d.ballast ?? []).map((b) => ({ b, kg: b.kg ?? kg, beam: beamOf.get(b.part) })).filter((q) => q.beam);
  for (const l of d.loads ?? []) {
    const p = d.parts.find((q) => q.id === l.part);
    if (!p || !l.F) continue;
    if (l.dir === 'x') {
      horizontal.push({ z: l.z, F: Math.abs(l.F) });
      issue('horizontal', p.id);
      continue;
    }
    const f = l.case === 'G' ? gq(l.F) : gq(0, l.F);
    prims.push({ x: l.x, ...f });
    const v = vert.get(p.id);
    const b = beamOf.get(p.id);
    if (v) toVert(v, f);
    else if (b) b.points.push({ x: l.x, ...f });
    else {
      // a tube: to its ends by the lever
      const [xa, za, xb, zb] = ends(p);
      const L = Math.hypot(xb - xa, zb - za) || 1;
      const t = Math.min(Math.max(Math.hypot(l.x - xa, l.z - za) / L, 0), 1);
      for (const [x, z, s] of [[xa, za, 1 - t], [xb, zb, t]] as const) {
        const q = verts.find((w) => w.rosettes.length && near(w.x, x, 0.06) && z >= w.z0 - 0.011 && z <= w.z1 + 0.011);
        if (q) toVert(q, gq(f.G * s, f.Q * s));
      }
    }
  }

  /** a hanging truss with anchors in both its levels (they take its couple) */
  const anchorsAt = (z: number) => d.anchors.filter((a) => vert.has(a.part) && anchorAngle(d, a) % 180 === 0 && Math.abs(a.z - z) <= 0.3).map((a) => a.id);
  const anchoredBoth = (g: Carrier['diags'][number]) => anchorsAt(g.zFar).length > 0 && anchorsAt(g.zNear).length > 0;

  /** the whole takedown for a weight of the ballast without one */
  const run = (kgFree: number) => {
    const ball = ballast(kgFree).filter((q) => q.kg > 0);
    const vMemo = new Map<string, GQ>();
    const bMemo = new Map<string, { R: GQ[]; points: PointLoad[] }>();
    const busy = new Set<string>();
    /** force in a column part at its bottom */
    const vLoad = (id: string): GQ => {
      const m = vMemo.get(id);
      if (m) return m;
      if (busy.has(id)) {
        issue('cycle', id);
        return gq();
      }
      busy.add(id);
      const N = gq();
      add(N, into.get(id) ?? gq());
      for (const u of above.get(id) ?? []) add(N, vLoad(u));
      for (const b of beams) b.sup.forEach((s, k) => s.v === id && add(N, bLoad(b).R[k]));
      for (const c of carriers) for (const g of c.diags) if (g.far === id) add(N, vLoad(c.h), 1 / c.diags.length);
      // the vertical pair of a braced bay (not taken by anchors)
      for (const br of braces) {
        if (br.onF !== id && br.onN !== id) continue;
        if (anchoredBoth(br.diag)) continue;
        add(N, vLoad(br.car.h), ((br.onF === id ? 1 : -1) * br.f) / br.car.diags.length);
      }
      busy.delete(id);
      vMemo.set(id, N);
      return N;
    };
    const bLoad = (b: Beam) => {
      const m = bMemo.get(b.id);
      if (m) return m;
      const key = `b:${b.id}`;
      if (busy.has(key)) {
        issue('cycle', ...b.parts.map((p) => p.id));
        return { R: b.sup.map(() => gq()), points: [] };
      }
      busy.add(key);
      const points: PointLoad[] = [...b.points];
      for (const q of ball) if (q.beam === b) for (const s of [-1, 1]) points.push({ x: Math.min(Math.max(q.b.x + (s * q.b.w) / 4, b.x0), b.x1), G: (q.kg * GRAVITY) / 2, Q: 0 });
      for (const v of verts) if (v.below.t === 'beam' && v.below.id === b.id) points.push({ x: v.below.x, ...vLoad(v.id), from: v.id });
      for (const c of carriers) if (c.girder?.beam === b.id) points.push({ x: c.girder.x, ...vLoad(c.h), from: c.h });
      const r = { R: beamReactions(b, points), points };
      busy.delete(key);
      bMemo.set(b.id, r);
      return r;
    };
    return { vLoad, bLoad, ball };
  };

  // ---- overturning about the outermost supports
  /** design moments about a support: `kgFree` the weight of a ballast without one; none: no ballast at all */
  const moments = (xe: number, dir: 1 | -1, kgFree?: number) => {
    let over = 0;
    let hold = 0;
    const put = (x: number, G: number, Q: number) => {
      const lever = (x - xe) * dir;
      for (const [F, permanent] of [[G, true], [Q, false]] as const) {
        const M = F * lever;
        if (M > 0) over += TIP_GAMMA.over * M;
        else if (permanent) hold += TIP_GAMMA.hold * -M;
      }
    };
    for (const p of prims) put(p.x, p.G, p.Q);
    for (const p of pieces(primLines, [], [xe])) put(p.x, p.G, p.Q);
    if (kgFree !== undefined) for (const q of ballast(kgFree)) put(q.b.x, q.kg * GRAVITY, 0);
    // horizontal loads: in the direction that overturns
    for (const h of horizontal) over += TIP_GAMMA.over * h.F * Math.max(h.z - z0, 0);
    return { over, hold };
  };
  const grounded = verts.filter((v) => v.below.t === 'ground');
  const z0 = grounded.length ? Math.min(...grounded.map((v) => v.z0)) : 0;
  const xs = grounded.map((v) => v.x);
  const edges: { side: 'left' | 'right'; x: number; dir: 1 | -1 }[] = xs.length
    ? [
        { side: 'left', x: Math.min(...xs), dir: -1 },
        { side: 'right', x: Math.max(...xs), dir: 1 },
      ]
    : [];
  const tipsFor = (kg?: number): SimpleTip[] =>
    edges.map((e) => {
      const m = moments(e.x, e.dir, kg);
      return { side: e.side, x: e.x, ...m, eta: m.over <= 1e-6 ? 0 : m.hold > 1e-9 ? m.over / m.hold : Infinity };
    });
  const lack = (tips: SimpleTip[]) => Math.max(0, ...tips.map((t) => t.over - t.hold));
  const free = (d.ballast ?? []).some((b) => b.kg === undefined && beamOf.has(b.part));
  const horizontalAnchors = d.anchors.filter((a) => vert.has(a.part) && anchorAngle(d, a) % 180 === 0);
  let gmin: number | null | undefined;
  if (free && !horizontalAnchors.length) {
    // each side: kg · c ≥ what is missing, c the moment of 1 kg of the ballast about that support
    let lo = 0;
    let hi = Infinity;
    for (const e of edges) {
      const m0 = moments(e.x, e.dir, 0);
      const m1 = moments(e.x, e.dir, 1);
      const c = m1.hold - m0.hold - (m1.over - m0.over);
      const need = m0.over - m0.hold;
      if (c > 1e-9) lo = Math.max(lo, need / c);
      else if (c < -1e-9) hi = Math.min(hi, need / c);
      else if (need > 1e-6) hi = -1;
    }
    gmin = lo <= hi + 1e-9 ? Math.ceil(Math.max(lo, 0) / BALLAST_STEP - 1e-9) * BALLAST_STEP : null;
  } else if (free) gmin = 0;
  const kg = gmin ?? 0;
  const tips = tipsFor(kg);
  const worst = lack(tips);
  const stability: SimpleStability = {
    tips,
    // (stable only with its ballast: 'ballast')
    state: worst <= 1e-6 ? (lack(tipsFor()) > 1e-6 ? 'ballast' : 'stable') : horizontalAnchors.length ? 'anchors' : 'fails',
    missing: lack(tipsFor(0)),
    ...(gmin !== undefined ? { gmin } : {}),
  };
  const anchorF = new Map<string, number>();
  if (worst > 1e-6 && xs.length) {
    const levers = horizontalAnchors.map((a) => Math.max(a.z - z0, 0));
    const total = levers.reduce((a, b) => a + b, 0);
    // the anchors in equal parts
    if (total > 1e-6) for (const a of horizontalAnchors) anchorF.set(a.id, worst / total);
    const top = Math.max(...beams.map((b) => b.z), ...verts.map((v) => v.z1)) - z0;
    const t = tips.reduce((a, b) => (b.over - b.hold > a.over - a.hold ? b : a));
    const farX = t.side === 'right' ? Math.min(...xs) : Math.max(...xs);
    const lever = Math.abs(farX - t.x);
    stability.suggest = {
      anchorZ: r3(top + z0),
      anchorF: top > 1e-6 ? worst / top : Infinity,
      ...(lever > 0.05 ? { ballastX: farX, ballastKg: Math.ceil(worst / (TIP_GAMMA.hold * GRAVITY * lever) / BALLAST_STEP) * BALLAST_STEP } : {}),
    };
  }

  // ---- the checks of the parts
  const { vLoad, bLoad } = run(kg);
  const checks: SimpleCheck[] = [];
  const put = (c: SimpleCheck) => {
    if (Number.isFinite(c.eta) && c.load > 1e-6) checks.push(c);
  };
  for (const b of beams) {
    const ids = b.parts.map((p) => p.id);
    if (!b.sup.length || (b.kind === 'ledger' && b.sup.length < 2)) {
      issue('unsupported', ...ids);
      if (!b.sup.length) continue;
    }
    const r = bLoad(b);
    const p = b.parts[0];
    const lines = b.lines.filter((l) => !l.own);
    const points = r.points.filter((q) => !q.own && Math.abs(sum(q)) > 1e-6);
    /** the line load at its largest (loads side by side are not added up) */
    const cuts = [...new Set(lines.flatMap((l) => [l.x0, l.x1]))].sort((a, c) => a - c);
    let q = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const xm = (cuts[i] + cuts[i + 1]) / 2;
      q = Math.max(q, lines.reduce((t, l) => t + (xm > l.x0 && xm < l.x1 ? l.g + l.q : 0), 0));
    }
    if (b.kind === 'ledger' && b.sup.length === 2) {
      const L = b.x1 - b.x0;
      const zul = ledgerZul('PLUS', isUhv(p), L);
      if (!zul) {
        if (q > 0 || points.length) issue('noTable', p.id);
        continue;
      }
      // single loads as loads in mid-span of the same moment: F · 4 a b / L²
      const F = points.reduce((t, c) => t + (sum(c) * 4 * Math.max(c.x - b.x0, 0) * Math.max(b.x1 - c.x, 0)) / (L * L), 0);
      if (!points.length) put({ part: p.id, check: 'ledger', sym: 'q', load: q, zul: zul.q, eta: q / zul.q, note: 'ledgerQ', params: { L } });
      else if (q <= 1e-6) put({ part: p.id, check: 'ledger', sym: 'F', load: F, zul: zul.F, eta: F / zul.F, note: 'ledgerF', params: { L } });
      else {
        const qe = q + (F * zul.q) / zul.F;
        put({ part: p.id, check: 'ledger', sym: 'q', load: qe, zul: zul.q, eta: qe / zul.q, note: 'ledgerMixed', params: { L, q, F, zulF: zul.F } });
      }
      if (points.length) {
        // the end reaction: single loads by the lever, line loads between the heads
        const V = [b.x0, b.x1].map(
          (x) => points.reduce((t, c) => t + (sum(c) * Math.min(Math.max(L - Math.abs(c.x - x), 0), L)) / L, 0) + lines.reduce((t, l) => t + (l.g + l.q) * (l.x1 - l.x0) * (1 - Math.abs((l.x0 + l.x1) / 2 - x) / L), 0) * Math.max(1 - LEDGER_HEADS / L, 0),
        );
        put({ part: p.id, check: 'ledgerEnd', sym: 'V', load: Math.max(...V), zul: zul.V, eta: Math.max(...V) / zul.V, note: 'ledgerEnd' });
      }
    } else if (b.kind === 'bracket') {
      const L = cat(p).L;
      const zul = bracketZul(L);
      if (!zul) {
        if (q > 0 || points.length) issue('noTable', p.id);
        continue;
      }
      // single loads as a force at the tip of the same moment
      const F = points.reduce((t, c) => t + (sum(c) * Math.abs(c.x - p.x)) / L, 0);
      const qe = q + (F * zul.q) / zul.F;
      put({ part: p.id, check: 'bracket', sym: 'q', load: qe, zul: zul.q, eta: qe / zul.q, note: 'bracket', params: { q, F, zulF: zul.F } });
    } else if (b.kind === 'girder') {
      // the configuration: the elements between the end elements
      const cfg = findFlexConfig(b.parts.filter((e) => cat(e).flex === 'element').map((e) => cat(e).L));
      const atEnds = b.sup.length === 2 && near(b.sup[0].x, b.x0, 0.02) && near(b.sup[1].x, b.x1, 0.02);
      if (b.sup.length > 2) issue('continuous', ...ids);
      if (!cfg || !atEnds) {
        issue('noTable', ...ids);
        continue;
      }
      // PERI PI 550: η = q / zul q + Σ F / zul F of the place (between two connectors the smaller)
      const joints = [...new Set(b.parts.slice(0, -1).map((e) => r3(e.x + cat(e).L)))].sort((a, c) => a - c);
      const zulF = (i: number) => (cfg.F[String.fromCharCode(65 + i)] ?? 0) * kN;
      let eta = q / (cfg.q * kN);
      let F = 0;
      for (const c of points) {
        let k = 0;
        joints.forEach((x, i) => Math.abs(x - c.x) < Math.abs(joints[k] - c.x) && (k = i));
        const j = Math.abs(joints[k] - c.x) <= 0.05 ? k : c.x > joints[k] ? Math.min(k + 1, joints.length - 1) : Math.max(k - 1, 0);
        const z = Math.min(zulF(k), zulF(j));
        eta += z > 0 ? sum(c) / z : Infinity;
        F += sum(c);
      }
      for (const id of ids) put({ part: id, check: 'girder', sym: 'q', load: eta * cfg.q * kN, zul: cfg.q * kN, eta, note: 'girder', params: { q, F, span: cfg.span } });
    }
  }
  // columns: the force at the bottom of each part against the permissible force of the standard
  // buckling between the levels it is held at (ledgers, brackets, girders, anchors, its foot)
  const levels = (v: Vert): number[] => {
    const f = foot(v);
    const col = stack(f.id);
    const zs = [f.z0];
    for (const b of beams) for (const s of b.sup) if (col.some((c) => c.id === s.v)) zs.push(b.z, ...(b.kind === 'girder' ? [b.z + FLEX_H] : []));
    for (const a of d.anchors) if (col.some((c) => c.id === a.part)) zs.push(a.z);
    for (const c of carriers) if (col.some((q) => q.id === c.h)) for (const g of c.diags) zs.push(g.zNear);
    for (const c of carriers) for (const g of c.diags) if (col.some((q) => q.id === g.far)) zs.push(g.zFar);
    for (const br of braces) for (const e of braceEnds(br.part) ?? []) if (e.v && col.some((q) => q.id === e.v!.id)) zs.push(e.z);
    return [...new Set(zs.map(r3))].sort((a, b) => a - b);
  };
  for (const v of verts) {
    const N = sum(vLoad(v.id));
    const k = kindOf(v.p);
    // (hanging under a girder: in tension)
    if (hanging(v) && !carriers.find((c) => c.h === foot(v).id)?.diags.length) continue;
    if (k === 'jack') {
      // the simple check keeps its round value: 126 kN / 1.5 = 84 kN
      const zul = 126e3 / SIMPLE_GAMMA;
      put({ part: v.id, check: 'jack', sym: 'N', load: N, zul, eta: N / zul, note: 'jack' });
      continue;
    }
    const zs = levels(v);
    let Lcr = 0;
    for (let i = 0; i + 1 < zs.length; i++) if (zs[i] < v.z1 - 0.011 && zs[i + 1] > v.z0 + 0.011) Lcr = Math.max(Lcr, zs[i + 1] - zs[i]);
    // held at one level only: a cantilever
    if (zs.length < 2) Lcr = 2 * (v.z1 - zs[0]);
    Lcr = Math.max(Lcr, 0.1);
    const zul = standardBuckling(Lcr, ...tubeOf(v.p)).NRd / SIMPLE_GAMMA;
    put({ part: v.id, check: k === 'base' ? 'base' : 'standard', sym: 'N', load: N, zul, eta: N / zul, note: 'standard', params: { Lcr: r3(Lcr) } });
  }
  // hanging columns: their diagonals and tubes, the horizontal forces of the truss
  const thrusts: SimpleThrust[] = [];
  const thrustF = new Map<string, number>();
  const braceN = new Map<string, { br: Brace; N: number; V: number }>();
  for (const c of carriers) {
    const V = sum(vLoad(c.h));
    for (const g of c.diags) {
      const Vi = V / c.diags.length;
      const N = Vi / g.sin;
      const tension = g.zFar > g.zNear;
      const pc = cat(g.part);
      if (pc.kind === 'diagonal') {
        const far = vert.get(g.far)!;
        const data = ubkData(pc.L, pc.H ?? 2, rosette6(far.p) || rosette6(vert.get(c.h)!.p), { ubk2: /UBK-2/i.test(pc.name) });
        const zul = (tension ? data.nT : data.nC) / SIMPLE_GAMMA;
        put({ part: g.part.id, check: 'diagonal', sym: 'N', load: N, zul, eta: N / zul, note: tension ? 'tension' : 'compression', params: { V: Vi } });
      } else {
        // a tube: its couplers, in compression the tube between them (Tabellenbuch p. 13, 14)
        const [xa, za, xb, zb] = ends(g.part);
        const zul = tension ? COUPLER_ZUL : Math.min(COUPLER_ZUL, coupledTubeZul(Math.hypot(xb - xa, zb - za)));
        put({ part: g.part.id, check: 'tube', sym: 'N', load: N, zul, eta: N / zul, note: tension ? 'coupler' : 'tubeCompression', params: { V: Vi } });
      }
      // the couple of the two levels carries the moment of the load about the standard
      const H = Vi * g.lever;
      const [zTop, zBottom] = [Math.max(g.zFar, g.zNear), Math.min(g.zFar, g.zNear)];
      const [top, bottom] = [anchorsAt(zTop), anchorsAt(zBottom)];
      const anchored = top.length > 0 && bottom.length > 0;
      const br = anchored ? undefined : braces.find((q) => q.diag === g);
      if (br) {
        const prev = braceN.get(br.part.id);
        braceN.set(br.part.id, { br, N: (prev?.N ?? 0) + H * br.n, V: (prev?.V ?? 0) + Vi * br.f });
      }
      const held = anchored || !!br;
      thrusts.push({ part: g.part.id, on: g.far, zTop, zBottom, H, anchors: [...new Set([...top, ...bottom])], held, ...(br ? { brace: { part: br.part.id, other: br.onN, dV: Vi * br.f } } : {}) });
      // anchored in both levels: the anchors take the forces of the truss (and with them its moment)
      if (anchored) for (const ids of [top, bottom]) for (const id of ids) thrustF.set(id, (thrustF.get(id) ?? 0) + (SIMPLE_GAMMA * H) / ids.length);
    }
  }
  for (const [id, F] of thrustF) anchorF.set(id, Math.max(anchorF.get(id) ?? 0, F));
  // the diagonals of the braced bays: H along the diagonal
  for (const { br, N, V } of braceN.values()) {
    const p = br.part;
    const pc = cat(p);
    const params = { H: N / br.n, dV: V };
    const note = br.tension ? 'braceTension' : 'braceCompression';
    if (pc.kind === 'diagonal') {
      const data = ubkData(pc.L, pc.H ?? 2, rosette6(vert.get(br.onF)!.p) || rosette6(vert.get(br.onN)!.p), { ubk2: /UBK-2/i.test(pc.name) });
      const zul = (br.tension ? data.nT : data.nC) / SIMPLE_GAMMA;
      put({ part: p.id, check: 'diagonal', sym: 'N', load: N, zul, eta: N / zul, note, params });
    } else if (pc.kind === 'ubl') {
      const [xa, za, xb, zb] = ends(p);
      const data = ublData(pc.L, pc.H ?? 2, true, Math.hypot(xb - xa, zb - za));
      const zul = (br.tension ? data.nT : data.nC) / SIMPLE_GAMMA;
      put({ part: p.id, check: 'diagonal', sym: 'N', load: N, zul, eta: N / zul, note, params });
    } else {
      const [xa, za, xb, zb] = ends(p);
      const zul = br.tension ? COUPLER_ZUL : Math.min(COUPLER_ZUL, coupledTubeZul(Math.hypot(xb - xa, zb - za)));
      put({ part: p.id, check: 'tube', sym: 'N', load: N, zul, eta: N / zul, note: br.tension ? 'braceCoupler' : 'braceTube', params });
    }
  }
  // supports a braced bay lifts: the pair (γ = 1.5) against the permanent load on them (γ = 0.9)
  for (const v of grounded) {
    const col = new Set(stack(v.id).map((q) => q.id));
    const lift = gq();
    for (const br of braces) if (col.has(br.onN) && !anchoredBoth(br.diag)) add(lift, vLoad(br.car.h), br.f / br.car.diags.length);
    if (lift.G + lift.Q <= 1e-6) continue;
    const own = vLoad(v.id).G + lift.G;
    const over = SIMPLE_GAMMA * (lift.G + lift.Q);
    const hold = TIP_GAMMA.hold * Math.max(own, 0);
    const kgNeed = over > hold ? Math.ceil((over - hold) / (TIP_GAMMA.hold * GRAVITY) / BALLAST_STEP - 1e-9) * BALLAST_STEP : 0;
    checks.push({ part: v.id, check: 'uplift', sym: 'V', load: over, zul: hold, eta: over / Math.max(hold, 1), note: kgNeed > 0 ? 'upliftKg' : 'uplift', ...(kgNeed > 0 ? { params: { kg: kgNeed } } : {}) });
  }
  // ---- where to put ballast: on each support that lifts, then against overturning at the far support
  const ballastPlan: BallastPlace[] = [];
  for (const c of checks) {
    const kgNeed = c.check === 'uplift' ? (c.params?.kg as number | undefined) : undefined;
    if (!kgNeed) continue;
    const v = vert.get(c.part)!;
    const br = braces.find((q) => stack(v.id).some((w) => w.id === q.onN));
    const pl = ballastBeside(d, v.x, br ? vert.get(br.onF)!.x : undefined);
    if (!pl) continue;
    ballastPlan.push({ part: pl.part, x: pl.x, w: pl.w, kg: Math.ceil((c.load - c.zul) / (TIP_GAMMA.hold * GRAVITY * Math.max(pl.share, 0.05)) / BALLAST_STEP - 1e-9) * BALLAST_STEP, at: v.x, why: 'uplift' });
  }
  if (!horizontalAnchors.length && edges.length) {
    const short = tips.map((t) => {
      const e = edges.find((q) => q.side === t.side)!;
      let { over, hold } = t;
      for (const b of ballastPlan) {
        const M = b.kg * GRAVITY * (b.x - e.x) * e.dir;
        if (M > 0) over += TIP_GAMMA.over * M;
        else hold += TIP_GAMMA.hold * -M;
      }
      return { e, lack: over - hold };
    });
    const w = short.reduce((a, b) => (b.lack > a.lack ? b : a));
    if (w.lack > 1e-6) {
      const far = edges.find((q) => q !== w.e)!;
      const pl = far ? ballastBeside(d, far.x, w.e.x) : null;
      const lever = pl ? Math.abs(pl.x - w.e.x) : 0;
      if (pl && lever > 0.05) {
        ballastPlan.push({ part: pl.part, x: pl.x, w: pl.w, kg: Math.ceil(w.lack / (TIP_GAMMA.hold * GRAVITY * lever) / BALLAST_STEP - 1e-9) * BALLAST_STEP, at: far.x, why: 'tip' });
      }
    }
  }
  // diagonals and tubes the simple check gives no force (bracing: no wind here)
  const idle = d.parts.filter((p) => ['diagonal', 'ubl', 'tube'].includes(kindOf(p) ?? '') && !carried.has(p.id) && !braceN.has(p.id)).map((p) => p.id);
  if (idle.length) issue('idle', ...idle);
  for (const a of d.anchors) {
    const F = anchorF.get(a.id);
    if (F && a.limit) put({ part: a.id, check: 'anchor', sym: 'F', load: F / SIMPLE_GAMMA, zul: a.limit / SIMPLE_GAMMA, eta: F / a.limit, note: 'anchor' });
  }
  checks.sort((a, b) => b.eta - a.eta);
  const eta = new Map<string, number>();
  for (const c of checks) eta.set(c.part, Math.max(eta.get(c.part) ?? 0, c.eta));
  const bases: SimpleBase[] = grounded.map((v) => ({ part: v.id, x: v.x, ...vLoad(v.id) }));
  const total = gq();
  for (const p of [...prims, ...pieces(primLines, [], [])]) add(total, p);
  for (const q of ballast(kg)) total.G += q.kg * GRAVITY;
  return {
    checks,
    eta,
    bases,
    stability,
    thrusts,
    anchors: anchorF,
    issues: [...issues.entries()].map(([key, parts]) => ({ key, parts: [...parts] })),
    sumG: total.G,
    sumQ: total.Q,
    maxEta: checks.length ? checks[0].eta : 0,
    ballastPlan,
  };
}
