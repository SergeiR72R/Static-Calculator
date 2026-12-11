/**
 * Analysis of a PERI UP Flex scaffold as a space frame, in the way of a member analysis program
 * (RSTAB): loads and combinations after DIN EN 12811-1, non-linear iteration (secant stiffness of
 * the rosette connections, slack and tension / compression stiffness of the diagonals, one-sided
 * bases, second-order theory with sway imperfection), checks after the approval Z-8.22-863.
 */
import { Frame3, FrameError3, emptyLoads3, localAxes, sectionForces, type Loads3, type MemberResult, type MemberState, type V3 } from '../core/frame3d';
import { standardBuckling } from '../core/latticePeri';
import type { ScaffoldModel } from './model';
import { CALIB, CLASS_Q, COUPLER_RD, E_STEEL, JACK_CHECK, JOINT, JOINT_TENSION, LEDGERS, SCAFFOLD_TUBE, TUBES, TUBE_NET, couplerUtilisation, jointMoment, uhvTopBuckling, SPIGOT_FH_RD, UHV_TOP, ledgerBuckling, ledgerSpanCheck, tubeCheck, uwtHookUtilisation, jointMomentRd, bracketZul, jointK, ledgerZulQ, connCz, connInteraction, connKx, connKy, connKz, connResistance, oppositeOmega, rosetteBase, rosetteTension, type ConnForces, type Variant } from './upflex';

const G = 9.81;

export interface AnalysisOptions {
  /** service load, N/m² */
  p: number;
  /** service class 1…6 (share of the service load together with the maximum wind) */
  loadClass: number;
  /** loaded deck level (index of model.levels) or −1: the level with the largest deck area */
  level: number;
  /** service load on every deck level at once (stair towers, as PERI ForceControl loads them) */
  allLevels?: boolean;
  outdoor: boolean;
  /** velocity pressure of the working wind, N/m² (EN 12811-1: 200) */
  qWork: number;
  /** peak velocity pressure of the maximum wind, N/m² (0: no out-of-service combination) */
  qMax: number;
  /** aerodynamic force coefficient of the members */
  cf: number;
  /** closed scaffold (cladding, sheeting): force coefficient of the clad facade; the wind acts on the
   * windward standards with q · c_f · influence width instead of on the members (0 / absent: open) */
  cladding?: number;
  /** snow on the decks, N/m² (0: none) */
  snow: number;
  /** ice on the members: thickness, m (0: none) */
  ice: number;
  /** second-order theory with sway imperfection */
  secondOrder: boolean;
  /**
   * dynamic horizontal load (DHB, PERI ForceControl): share (10 %) of the load moved by the crane
   * (`dhbLoad`, N), in equal parts at the DHB nodes of the model, in the working combinations
   */
  dhb?: number;
  dhbLoad?: number;
  /** directions of the DHB: with the wind in x and y, or only in x / only in y */
  dhbDir?: 'xy' | 'x' | 'y';
  /**
   * stability: further out-of-service combinations with the permanent loads favourable (γ = 0.9,
   * without service loads), besides those with γ = 1.5 (PERI ForceControl "Stability")
   */
  gFavR?: boolean;
  /**
   * stability in service (overturning, lifting off): combinations SA. The vertical loads of the user
   * in service, by what they belong to (the id before its last dot: a deck — its weight and its
   * service load; a ballast), each
   * either unfavourable (permanent γ = 1.5, service γ = 1.5) or favourable (permanent γ = 0.9, no
   * service load) — every pattern of up to 3 parts, else all, none, each alone and all but one; the
   * self weight of the scaffold γ = 0.9; the horizontal loads of the working state γ = 1.5. As a hand
   * check of the overturning: the loads where they overturn, the weights where they hold down.
   */
  gFavW?: boolean;
  /**
   * slack of the diagonals after the approval (0.1 / 0.3 cm …); off as in PERI ForceControl, whose
   * results this analysis follows
   */
  diagSlack?: boolean;
  /** keep the displacements and support reactions of each combination (comparisons, tests) */
  keep?: boolean;
  /** shear force of the beam members (standards, ledgers, brackets) at their ends, for diagrams */
  diagrams?: boolean;
  /** outdoors the working scaffold is also checked on a day without wind: combinations A0 with the
   * notional horizontal load instead of the working wind (EN 12811-1, 6.2.3: "in the absence of wind") */
  calm?: boolean;
  /** standard joints without tension (splices not secured, as PERI ForceControl for shoring) */
  spliceNoTension?: boolean;
  /** with spliceNoTension: play of a joint in tension (it carries tension once opened by this), m */
  spliceSlack?: number;
  /** horizontal directions of the combinations (default both; a section of the designer: 'x') */
  dirs?: ('x' | 'y')[];
  /** bow imperfections of the standards (second order): local L_el/250 between the ledgers, global
   * L_tot/500 over the height, as equivalent loads in the direction of the combination (as PERI
   * ForceControl, load case "AI"); default on */
  bows?: boolean;
  /** global sway imperfection (inclination), default 1/200 */
  sway?: number;
  /**
   * characteristic values (γ = 1.0 for every action, favourable permanent loads too): the same
   * combinations for the forces and reactions without partial factors (GZG). The checks are those of
   * the design values: their utilisations are not meant to be read from this result.
   */
  characteristic?: boolean;
}

/** global sway imperfection of PERI ForceControl */
export const SWAY = 1 / 200;

export const DEFAULT_ANALYSIS: AnalysisOptions = { p: 2000, loadClass: 3, level: -1, outdoor: true, qWork: 200, qMax: 0, cf: 1.2, snow: 0, ice: 0, secondOrder: true, dhb: 0.1, dhbLoad: 0, gFavR: true, diagSlack: false, spliceNoTension: true, bows: true };

/** partial factor of favourable permanent loads in the out-of-service combinations */
export const GAMMA_G_FAV = 0.9;

/** partial factor for all actions (EN 12811-1, 10.3.2) */
export const GAMMA_F = 1.5;

export type CheckKind = 'conn' | 'node' | 'rosette' | 'tube' | 'buckling' | 'joint' | 'ledger' | 'bracket' | 'diagonal' | 'anchor' | 'coupler' | 'uplift' | 'jack' | 'unstable' | 'stability' | 'fixing' | 'scaffoldTube' | 'deck' | 'girder';

export interface PartCheck {
  part: string;
  check: CheckKind;
  eta: number;
  combo: string;
  /** governing equation or detail */
  detail?: string;
  /** forces at the governing place, N / N·m */
  N?: number;
  M?: number;
  V?: number;
  /** place of a check at a point (node of the rosette, ledger end, joint of the standards), m */
  at?: V3;
}

/** shear force of a member at its ends in the combination with its largest value (for the diagram) */
export interface ShearDiagram {
  member: number;
  part: string;
  kind: string;
  /** ends of the member (its connection points), m */
  a: V3;
  b: V3;
  /** shear force at the start and at the end, N (linear between them) */
  V0: number;
  V1: number;
  combo: string;
}

/** a check at a point: node of a rosette (standard + ledgers) or joint of two standards */
export interface PointCheck {
  check: 'node' | 'joint';
  part: string;
  node: number;
  at: V3;
  eta: number;
  combo: string;
}

export interface ComboResult {
  name: string;
  ok: boolean;
  iterations: number;
  converged: boolean;
  /** bases in tension were kept (lifting off would leave a mechanism) */
  noLift?: boolean;
  /** with `keep`: displacements (6 per node) and support reactions (by support) */
  u?: Float64Array;
  reactions?: Float64Array;
  /** with `keep`: forces of the members */
  members?: (MemberResult | null)[];
  /** stability lost with the second order (results of the first order): parts where the system gives way */
  stability?: string[];
  /** node of a mechanism / instability */
  errorNode?: number;
  /** standards whose joint (not secured) opened under tension at the end of the iteration */
  openJoints?: string[];
  /** largest horizontal and vertical displacement, m, and their nodes */
  dh: number;
  dv: number;
  dhNode?: number;
  dvNode?: number;
  /** sum of the vertical support forces, N */
  sumV: number;
}

export interface BaseResult {
  part: string;
  node: number;
  /** vertical force on the base: largest compression (positive) and smallest value (negative: uplift) */
  Vmax: number;
  Vmin: number;
  H: number;
  /** lifted off in a combination (reaction 0, allowed: one-sided support) */
  lifted?: boolean;
  combo: string;
}

export interface ForceResult {
  part: string;
  /** axial force range, N (tension positive) */
  Nmax: number;
  Nmin: number;
  eta: number;
  combo: string;
  /** anchors: couplers at standards sharing the force, the largest force of one of them (N) */
  couplers?: number;
  Fc?: number;
}

export interface BeamResult {
  part: string;
  length: number;
  points: {
    /** position along the beam, 0…1 */
    t: number;
    support: boolean;
    /** largest load on the beam (downwards positive) or largest support force (upwards positive), N */
    F: number;
    combo: string;
  }[];
}

export interface FixingResult {
  id: string;
  part: string;
  node: number;
  /** components of the largest force (resultant) on the fixing, N (force of the scaffold on the building) */
  R: [number, number, number];
  F: number;
  combo: string;
  /** utilisation (with a resistance given) */
  eta?: number;
}

export interface ScaffoldResult {
  combos: ComboResult[];
  /** governing check of every part (largest utilisation) */
  checks: PartCheck[];
  /** largest utilisation by part */
  eta: Record<string, number>;
  bases: BaseResult[];
  anchors: ForceResult[];
  /** fixings to the building set by the user: largest force (resultant) and its components, design values */
  fixings: FixingResult[];
  /** every node of the rosettes and every joint of the standards with its largest utilisation (the
   * checks keep only the governing one of each part) */
  points?: PointCheck[];
  /** shear forces of the beam members (AnalysisOptions.diagrams) */
  shear?: ShearDiagram[];
  /** assumed supports of beams: vertical force, N */
  beamSupports: { part: string; node: number; V: number }[];
  /** beams SRU / RCS: what stands on them and their supports (design values, envelope) */
  beams: BeamResult[];
  /** ULS Flex girders: the same (part: the first part of the girder); the line loads along them not included */
  girders?: BeamResult[];
  /** loaded level and total loads (characteristic), N */
  level: number;
  totalG: number;
  totalQ: number;
  /** loads of the user (characteristic, N) and the dynamic horizontal load (N, 0: none) */
  userG?: number;
  userQ?: number;
  dhb?: number;
  /** number of unknowns */
  unknowns: number;
  /** degrees of freedom without stiffness held by a weak spring (mechanisms) */
  weak: number;
  /** factorisations of the stiffness matrix, calls and steps of the conjugate gradients (statistics) */
  factorisations: number;
  pcg: [number, number];
  /** parts of a mechanism: their weak spring takes a noticeable force */
  unstable: string[];
}

/** weak springs on degrees of freedom without stiffness (N/m, N·m/rad) and the force that counts */
const SOFT_T = 1e6;
const SOFT_R = 1e4;
const SOFT_F = 50;
const SOFT_M = 20;

/**
 * Degrees of freedom without stiffness (mechanisms), found by a factorisation with all diagonals
 * out: every zero pivot is fixed and listed (as AUTOSPC in other programs).
 */
export function weakDofs(model: ScaffoldModel): number[] {
  const spc: number[] = [];
  const states = model.members.map((m) => (m.diag || m.floating ? { active: false } : undefined));
  try {
    new Frame3(model.frame).solve(emptyLoads3(model.frame), states, undefined, { spc });
  } catch (e) {
    if (!(e instanceof FrameError3)) throw e;
  }
  return spc;
}

interface Combo {
  name: string;
  loads: Loads3;
  /** horizontal direction of the combination (sway, wind, bow imperfections) */
  dir: V3;
}

/** unit vectors of the four horizontal directions */
const DIRS: [string, V3][] = [
  ['+x', [1, 0, 0]],
  ['−x', [-1, 0, 0]],
  ['+y', [0, 1, 0]],
  ['−y', [0, -1, 0]],
];

function addScaled(dst: Loads3, src: Loads3, f: number) {
  for (let i = 0; i < src.nodal.length; i++) dst.nodal[i] += f * src.nodal[i];
  for (const l of src.member) dst.member.push({ m: l.m, q: [l.q[0] * f, l.q[1] * f, l.q[2] * f] });
}

/** horizontal loads ψ × vertical loads in the direction d (sway imperfection as equivalent loads) */
function swayOf(src: Loads3, psi: number, d: V3, model: ScaffoldModel): Loads3 {
  const out = emptyLoads3(model.frame);
  for (let n = 0; n < model.frame.nodes.length; n++) {
    const v = -src.nodal[n * 6 + 2] * psi;
    out.nodal[n * 6] += v * d[0];
    out.nodal[n * 6 + 1] += v * d[1];
  }
  for (const l of src.member) {
    const v = -l.q[2] * psi;
    if (v) out.member.push({ m: l.m, q: [v * d[0], v * d[1], 0] });
  }
  return out;
}

export function buildLoadCases(model: ScaffoldModel, opt: AnalysisOptions) {
  const { frame, members } = model;
  const mlen = model.lengths;
  const level = opt.level >= 0 && opt.level < model.levels.length ? opt.level : model.levels.reduce((best, l, k) => (l.area > (model.levels[best]?.area ?? -1) ? k : best), 0);

  // G: self weight of members, decks and other parts (+ ice)
  const g = emptyLoads3(frame);
  const width = (k: number) => (members[k].kind === 'ledger' ? 0.06 : members[k].kind === 'beam' ? 0.12 : members[k].kind === 'girder' ? 0.2 : members[k].tie ? 0 : 0.0483);
  frame.members.forEach((_, k) => {
    let w = members[k].g * G;
    if (opt.ice > 0) {
      const d = width(k);
      w += 900 * G * Math.PI * ((d / 2 + opt.ice) ** 2 - (d / 2) ** 2);
    }
    g.member.push({ m: k, q: [0, 0, -w] });
  });
  const onCarrier = (ld: Loads3, c: number, F: number) => {
    const car = model.carriers[c];
    if (!car.members.length || !(car.length > 0)) return;
    for (const m of car.members) ld.member.push({ m, q: [0, 0, -F / car.length] });
  };
  for (const d of model.decks) {
    if (d.carrier !== undefined) onCarrier(g, d.carrier, d.kg * G);
    else if (d.node !== undefined) g.nodal[d.node * 6 + 2] -= d.kg * G;
  }
  for (const m of model.masses) g.nodal[m.node * 6 + 2] -= m.kg * G;

  // Q: service load on the chosen level; S: snow on all decks
  const q = emptyLoads3(frame);
  const s = emptyLoads3(frame);
  let totalQ = 0;
  for (const d of model.decks) {
    if (opt.allLevels || d.level === level) {
      totalQ += d.area * opt.p;
      if (d.carrier !== undefined) onCarrier(q, d.carrier, d.area * opt.p);
      else if (d.node !== undefined) q.nodal[d.node * 6 + 2] -= d.area * opt.p;
    }
    if (opt.snow > 0) {
      if (d.carrier !== undefined) onCarrier(s, d.carrier, d.area * opt.snow);
      else if (d.node !== undefined) s.nodal[d.node * 6 + 2] -= d.area * opt.snow;
    }
  }
  let totalG = 0;
  for (const l of g.member) totalG -= l.q[2] * mlen[l.m];
  for (let n = 0; n < frame.nodes.length; n++) totalG -= g.nodal[n * 6 + 2];

  /**
   * closed scaffold: wind on the clad facade, carried by the standards facing the wind — each with the
   * width halfway to its neighbours along the facade (as PERI ForceControl's loads on clad facades:
   * q · c_f · influence width). A standard behind another one (seen from the wind) at the same height
   * gets nothing.
   */
  const claddingWind = (d: V3, cf: number): Loads3 => {
    const w = emptyLoads3(frame);
    const t: [number, number] = [-d[1], d[0]];
    const st = frame.members
      .map((m, k) => {
        const a = frame.nodes[m.i];
        const b = frame.nodes[m.j];
        return { k, s: ((a[0] + b[0]) / 2) * t[0] + ((a[1] + b[1]) / 2) * t[1], u: ((a[0] + b[0]) / 2) * d[0] + ((a[1] + b[1]) / 2) * d[1], z0: Math.min(a[2], b[2]), z1: Math.max(a[2], b[2]) };
      })
      .filter((p) => members[p.k].kind === 'standard' && p.z1 - p.z0 > 0.05);
    const overlap = (p: { z0: number; z1: number }, q: { z0: number; z1: number }) => Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0);
    const LAT = 0.15;
    const GAP = 3;
    const exposed = st.filter((p) => !st.some((q) => q !== p && Math.abs(q.s - p.s) < LAT && q.u < p.u - 0.3 && overlap(p, q) > 0.5 * (p.z1 - p.z0)));
    for (const p of exposed) {
      let prev = Infinity;
      let next = Infinity;
      for (const q of exposed) {
        if (overlap(p, q) <= 0) continue;
        const ds = q.s - p.s;
        if (ds > LAT && ds < next) next = ds;
        if (-ds > LAT && -ds < prev) prev = -ds;
      }
      const b = ((prev <= GAP ? prev : 0) + (next <= GAP ? next : 0)) / 2;
      if (b > 0) w.member.push({ m: p.k, q: [d[0] * cf * b, d[1] * cf * b, 0] });
    }
    return w;
  };
  /** wind with the velocity pressure 1 N/m² in the direction d; h: height of the equivalent area on the deck levels */
  const wind = (d: V3, h: number): Loads3 => {
    if (opt.cladding && opt.cladding > 0) return claddingWind(d, opt.cladding);
    const w = emptyLoads3(frame);
    frame.members.forEach((m, k) => {
      const a = frame.nodes[m.i];
      const b = frame.nodes[m.j];
      const L = mlen[k] || 1;
      const t: V3 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
      // component of the wind perpendicular to the member
      const dt = d[0] * t[0] + d[1] * t[1] + d[2] * t[2];
      const e: V3 = [d[0] - dt * t[0], d[1] - dt * t[1], d[2] - dt * t[2]];
      const f = opt.cf * (width(k) + 2 * opt.ice);
      if (Math.hypot(...e) > 1e-6) w.member.push({ m: k, q: [e[0] * f, e[1] * f, 0] });
    });
    // toe boards by their face
    for (const pl of model.plates ?? []) {
      const F = CALIB.windPlates * opt.cf * (pl.ax * Math.abs(d[0]) + pl.ay * Math.abs(d[1]));
      w.nodal[pl.node * 6] += F * d[0];
      w.nodal[pl.node * 6 + 1] += F * d[1];
    }
    h *= CALIB.windStrip;
    // equipment and material on the decks: area of the height h along the deck level, once per level
    model.levels.forEach((_, lv) => {
      const cars = [...new Set(model.decks.filter((x) => x.level === lv && x.carrier !== undefined).map((x) => x.carrier!))];
      const ns = [...new Set(cars.flatMap((c) => model.carriers[c].members.flatMap((m) => [frame.members[m].i, frame.members[m].j])))];
      if (!ns.length) return;
      // extent of the level across the wind
      let lo = Infinity;
      let hi = -Infinity;
      for (const n of ns) {
        const v = -frame.nodes[n][0] * d[1] + frame.nodes[n][1] * d[0];
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
      const F = opt.cf * h * Math.max(hi - lo, 0);
      for (const n of ns) {
        w.nodal[n * 6] += (F / ns.length) * d[0];
        w.nodal[n * 6 + 1] += (F / ns.length) * d[1];
      }
    });
    return w;
  };
  /**
   * notional horizontal load (EN 12811-1, 6.2.3): for every bay of the loaded level 2.5 % of its service
   * load, at least 0.3 kN, at the level of the decks
   */
  const notional = (d: V3): Loads3 => {
    const w = emptyLoads3(frame);
    if (!(opt.p > 0)) return w;
    const bays = new Map<string, { Q: number; nodes: Set<number> }>();
    for (const x of model.decks) {
      if (!(opt.allLevels || x.level === level)) continue;
      const key = x.bay ?? (x.carrier !== undefined ? `c${x.carrier}` : `n${x.node}`);
      const b = bays.get(key) ?? bays.set(key, { Q: 0, nodes: new Set() }).get(key)!;
      b.Q += x.area * opt.p;
      if (x.carrier !== undefined) for (const m of model.carriers[x.carrier].members) b.nodes.add(frame.members[m].i).add(frame.members[m].j);
      else if (x.node !== undefined) b.nodes.add(x.node);
    }
    for (const b of bays.values()) {
      if (!b.nodes.size || !(b.Q > 0)) continue;
      const F = Math.max(0.025 * b.Q, 300) / b.nodes.size;
      for (const n of b.nodes) {
        w.nodal[n * 6] += F * d[0];
        w.nodal[n * 6 + 1] += F * d[1];
      }
    }
    return w;
  };
  // loads of the user: permanent and variable, by the combinations they act in
  const W = ['all', 'work', 'rest', 'wind', 'calm'] as const;
  const mk = () => Object.fromEntries(W.map((w) => [w, emptyLoads3(frame)])) as Record<(typeof W)[number], Loads3>;
  const ugw = mk();
  const uqw = mk();
  const ug = ugw.all;
  const uq = uqw.all;
  // horizontal loads of the user towards +x / +y (in the combinations of that direction with their sign)
  const uh = Object.fromEntries(W.map((w) => [w, { G: [emptyLoads3(frame), emptyLoads3(frame)], Q: [emptyLoads3(frame), emptyLoads3(frame)] }])) as Record<(typeof W)[number], Record<'G' | 'Q', Loads3[]>>;
  let userG = 0;
  let userQ = 0;
  /** vertical loads of the user acting in service, by the parts they lie on (patterns of SA) */
  const uEach: { name: string; g: Loads3; q: Loads3 }[] = [];
  /** horizontal service loads of the user by the part they belong to (they act with its vertical ones) */
  const uhEach: { name: string; when: (typeof W)[number]; i: number; ld: Loads3 }[] = [];
  for (const u of model.user ?? []) {
    const when = u.when ?? 'all';
    if (u.dir) {
      const i = u.dir === 'x' ? 0 : 1;
      const v = u.vec ?? (i === 0 ? [1, 0] : [0, 1]);
      const own = u.case === 'Q' && when !== 'rest' ? emptyLoads3(frame) : null;
      if (own) uhEach.push({ name: u.load.replace(/\.[^.]*$/, ''), when, i, ld: own });
      for (const ld of own ? [uh[when][u.case][i], own] : [uh[when][u.case][i]]) {
        for (const p of u.nodal) {
          ld.nodal[p.node * 6] += p.F * v[0];
          ld.nodal[p.node * 6 + 1] += p.F * v[1];
        }
        for (const l of u.members) ld.member.push({ m: l.m, q: [l.q * v[0], l.q * v[1], 0] });
      }
      continue;
    }
    const ld = u.case === 'G' ? ugw[when] : uqw[when];
    let own: Loads3 | null = null;
    if (when === 'all' || when === 'work') {
      // loads of one part (designer: "D7.g", "D7.q"; a ballast "B1.1", "B1.2") together
      const name = u.load.replace(/\.[^.]*$/, '');
      let it = uEach.find((x) => x.name === name);
      if (!it) uEach.push((it = { name, g: emptyLoads3(frame), q: emptyLoads3(frame) }));
      own = u.case === 'G' ? it.g : it.q;
    }
    let sum = 0;
    for (const p of u.nodal) {
      ld.nodal[p.node * 6 + 2] -= p.F;
      if (own) own.nodal[p.node * 6 + 2] -= p.F;
      sum += p.F;
    }
    for (const l of u.members) {
      ld.member.push({ m: l.m, q: [0, 0, -l.q] });
      own?.member.push({ m: l.m, q: [0, 0, -l.q] });
      sum += l.q * mlen[l.m];
    }
    if (u.case === 'G') userG += sum;
    else userQ += sum;
  }
  /** horizontal user loads of the case in the direction d (along x or y, with the sign of d) */
  const userH = (cs: 'G' | 'Q', d: V3, when: (typeof W)[number] = 'all'): Loads3 => {
    const w = emptyLoads3(frame);
    const i = d[0] !== 0 ? 0 : 1;
    addScaled(w, uh[when][cs][i], Math.sign(d[i]));
    return w;
  };
  /** dynamic horizontal load: share of the load moved by the crane, equal parts at the DHB nodes */
  const dhbForce = (opt.dhb ?? 0) > 0 && (opt.dhbLoad ?? 0) > 0 && model.dhbNodes?.length ? (opt.dhb ?? 0) * (opt.dhbLoad ?? 0) : 0;
  const dhb = (d: V3): Loads3 => {
    const w = emptyLoads3(frame);
    const F = dhbForce / model.dhbNodes.length;
    for (const n of model.dhbNodes) {
      w.nodal[n * 6] += F * d[0];
      w.nodal[n * 6 + 1] += F * d[1];
    }
    return w;
  };
  /** the horizontal service loads of the parts named, in the direction d, for the cases of `whens` */
  const userHOf = (names: Set<string>, d: V3, whens: readonly (typeof W)[number][]): Loads3 => {
    const w = emptyLoads3(frame);
    const i = d[0] !== 0 ? 0 : 1;
    for (const h of uhEach) if (h.i === i && names.has(h.name) && whens.includes(h.when)) addScaled(w, h.ld, Math.sign(d[i]));
    return w;
  };
  return { g, q, s, ug, uq, ugw, uqw, uEach, userH, userHOf, wind, notional, dhb, dhbForce, level, totalG, totalQ, userG, userQ };
}

/** combinations of EN 12811-1 (working and out of service), γ_F = 1.5, with sway imperfection */
export function buildCombos(model: ScaffoldModel, opt: AnalysisOptions): { combos: Combo[]; level: number; totalG: number; totalQ: number; userG: number; userQ: number; dhb: number } {
  const lc = buildLoadCases(model, opt);
  // partial factors: design values, or characteristic values (all 1.0)
  const GF = opt.characteristic ? 1 : GAMMA_F;
  const GFAV = opt.characteristic ? 1 : GAMMA_G_FAV;
  // global sway imperfection 1/200 as in PERI ForceControl (EN 12811-1, 10.2.2.2 would give
  // 0.01·√(0.5 + 1/n) for n standards side by side)
  const psi = opt.secondOrder ? (opt.sway ?? SWAY) : 0;
  const share = opt.loadClass <= 1 ? 0 : opt.loadClass <= 3 ? 0.25 : 0.5;
  const combos: Combo[] = [];
  const dirs = DIRS.filter(([, d]) => (opt.dirs ?? ['x', 'y']).includes(d[0] !== 0 ? 'x' : 'y'));
  const windy = opt.outdoor && opt.qWork > 0;
  /** working: G + Q + working wind (outdoors) or, without wind, the notional horizontal load */
  const working = (name: string, dn: string, d: V3, wind: boolean) => {
    const v = emptyLoads3(model.frame);
    addScaled(v, lc.g, GF);
    addScaled(v, lc.q, GF);
    addScaled(v, lc.ug, GF);
    addScaled(v, lc.uq, GF);
    addScaled(v, lc.ugw.work, GF);
    addScaled(v, lc.uqw.work, GF);
    const c = emptyLoads3(model.frame);
    addScaled(c, v, 1);
    if (wind) addScaled(c, lc.wind(d, 0.4), GF * opt.qWork);
    else if (!lc.dhbForce) addScaled(c, lc.notional(d), GF);
    // dynamic horizontal load (replaces the notional load of the decks)
    if (lc.dhbForce && (opt.dhbDir ?? 'xy').includes(d[0] !== 0 ? 'x' : 'y')) addScaled(c, lc.dhb(d), GF);
    if (psi) addScaled(c, swayOf(v, psi, d, model), 1);
    for (const w of ['all', 'work', wind ? 'wind' : 'calm'] as const) {
      addScaled(c, lc.userH('G', d, w), GF);
      addScaled(c, lc.userH('Q', d, w), GF);
    }
    combos.push({ name: `${name} ${dn}`, loads: c, dir: d });
  };
  for (const [dn, d] of dirs) working('A', dn, d, windy);
  // a day without wind outdoors: the notional horizontal load instead of the working wind
  if (windy && opt.calm) for (const [dn, d] of dirs) working('A0', dn, d, false);
  if (opt.gFavW) {
    // stability in service: the loads where they overturn, the weights where they hold down (patterns)
    const items = [...(lc.totalQ > 0 ? [{ name: 'Q', g: emptyLoads3(model.frame), q: lc.q }] : []), ...lc.uEach];
    const n = items.length;
    const all = (1 << n) - 1;
    const masks = n <= 3 ? [...Array(1 << n).keys()] : [...new Set([0, all, ...items.map((_, i) => 1 << i), ...items.map((_, i) => all & ~(1 << i))])];
    const stab = (name: string, dn: string, d: V3, wind: boolean, mask: number) => {
      const v = emptyLoads3(model.frame);
      addScaled(v, lc.g, GFAV);
      items.forEach((it, i) => {
        const on = !!(mask & (1 << i));
        addScaled(v, it.g, on ? GF : GFAV);
        if (on) addScaled(v, it.q, GF);
      });
      const c = emptyLoads3(model.frame);
      addScaled(c, v, 1);
      if (wind) addScaled(c, lc.wind(d, 0.4), GF * opt.qWork);
      else if (!lc.dhbForce) addScaled(c, lc.notional(d), GF);
      if (lc.dhbForce && (opt.dhbDir ?? 'xy').includes(d[0] !== 0 ? 'x' : 'y')) addScaled(c, lc.dhb(d), GF);
      if (psi) addScaled(c, swayOf(v, psi, d, model), 1);
      const whens = ['all', 'work', wind ? 'wind' : 'calm'] as const;
      for (const w of whens) {
        addScaled(c, lc.userH('G', d, w), GF);
        addScaled(c, lc.userH('Q', d, w), GF);
      }
      // the horizontal service loads of the parts without their service load: not there either
      const off = new Set(items.filter((_, i) => !(mask & (1 << i))).map((it) => it.name));
      addScaled(c, lc.userHOf(off, d, whens), -GF);
      const on = items.filter((_, i) => mask & (1 << i)).map((it) => it.name);
      combos.push({ name: `${name} ${dn} [${on.length ? on.join(' + ') : '–'}]`, loads: c, dir: d });
    };
    for (const mask of masks)
      for (const [dn, d] of dirs) {
        stab('SA', dn, d, windy, mask);
        if (windy && opt.calm) stab('SA0', dn, d, false, mask);
      }
  }
  if (opt.outdoor && opt.qMax > 0) {
    // out of service: permanent loads γ = 1.5 + share of the service load + maximum wind
    for (const [dn, d] of dirs) {
      const v = emptyLoads3(model.frame);
      addScaled(v, lc.g, GF);
      addScaled(v, lc.ug, GF);
      addScaled(v, lc.q, GF * share);
      addScaled(v, lc.uq, GF * share);
      // loads out of service only: in full
      addScaled(v, lc.ugw.rest, GF);
      addScaled(v, lc.uqw.rest, GF);
      if (opt.snow > 0) addScaled(v, lc.s, GF);
      const c = emptyLoads3(model.frame);
      addScaled(c, v, 1);
      addScaled(c, lc.wind(d, 0.2), GF * opt.qMax);
      if (psi) addScaled(c, swayOf(v, psi, d, model), 1);
      addScaled(c, lc.userH('G', d), GF);
      // horizontal service loads of the user: the share as the vertical ones
      addScaled(c, lc.userH('Q', d), GF * share);
      addScaled(c, lc.userH('G', d, 'rest'), GF);
      addScaled(c, lc.userH('Q', d, 'rest'), GF);
      combos.push({ name: `R ${dn}`, loads: c, dir: d });
    }
    // stability (lifting off, overturning): permanent loads favourable γ = 0.9, maximum wind
    if (opt.gFavR)
      for (const [dn, d] of dirs) {
        const v = emptyLoads3(model.frame);
        addScaled(v, lc.g, GFAV);
        addScaled(v, lc.ug, GFAV);
        addScaled(v, lc.ugw.rest, GFAV);
        const c = emptyLoads3(model.frame);
        addScaled(c, v, 1);
        addScaled(c, lc.wind(d, 0.2), GF * opt.qMax);
        if (psi) addScaled(c, swayOf(v, psi, d, model), 1);
        addScaled(c, lc.userH('G', d), GF);
        addScaled(c, lc.userH('G', d, 'rest'), GF);
        combos.push({ name: `S ${dn}`, loads: c, dir: d });
      }
  }
  return { combos, level: lc.level, totalG: lc.totalG, totalQ: lc.totalQ, userG: lc.userG, userQ: lc.userQ, dhb: lc.dhbForce };
}

interface Solved {
  r: { u: Float64Array; members: (MemberResult | null)[]; reactions: Float64Array };
  iterations: number;
  converged: boolean;
  /** bases kept two-sided because lifting off would leave a mechanism */
  noLift: boolean;
  /** the system lost its stability with the second order: mode, member forces then; continued in first order */
  stability?: { node: number; mode: Float64Array | null; N: Float64Array };
  /** members of the standard joints opened under tension at the end */
  open: number[];
}

/** non-linear solution of one combination */
/** most iterations of one combination */
export const MAX_ITERATIONS = 40;
/** limit of the iteration while bases still lift off */
const MAX_LIFT_ITERATIONS = 80;

/** tension of a base that lets it lift off, N */
export const LIFT_TOL = 100;
/** a base changing between bearing and lifted off this often stays lifted off */
const BASE_FLIPS = 6;
/** axial spring of an open standard joint, N/m */
const JOINT_OPEN = 1e3;
/** hybrid model of the standard joints: stiffness taken as rigid (× the spring C_SB) and the least one */
const JOINT_RIGID = 100;
const JOINT_FREE = 1e-3;
/** free rotation of a joint whose pair of standards is not known (the largest of table 34) */
const JOINT_PLAY = 0.026;

/**
 * A scaffold does not move by a metre (or turn by a radian): degrees of freedom moving that far in the
 * first, linear step are nearly free (a mechanism with a little stiffness left). They get weak springs
 * like the free ones, and the combination is run again.
 */
const NEAR_FREE_T = 1;
const NEAR_FREE_R = 1;

export class NearlyFreeError extends Error {
  constructor(public dofs: number[]) {
    super('analysis: nearly free degrees of freedom');
  }
}

/** non-linear solution of one combination; `onStep` after every iteration (its number) */
function solveCombo(fr: Frame3, model: ScaffoldModel, loads0: Loads3, secondOrder0: boolean, onStep?: (it: number) => void, withSlack = false, spliceNoTension = false, spliceSlack = 0, bow?: (Ns: Float64Array) => Loads3): Solved {
  let loads = loads0;
  const { frame, members } = model;
  let secondOrder = secondOrder0;
  let stability: Solved['stability'];
  const nM = frame.members.length;
  const states: (MemberState | undefined)[] = new Array(nM).fill(undefined);
  // connection stiffness [i, j] as [kx, ky, kz] rotational and the vertical spring c_z (Infinity: none);
  // diagonals: −1, 0, +1
  const kc: (number[] | null)[][] = members.map((m, k) =>
    m.conn
      ? [0, 1].map((e) => (m.conn![e] ? [frame.members[k].ends![e]!.k![3], frame.members[k].ends![e]!.k![4], frame.members[k].ends![e]!.k![5], frame.members[k].ends![e]!.k![2]] : null))
      : [null, null],
  );
  const dstate = new Int8Array(nM);
  const jopen = new Uint8Array(nM);
  const jflips = new Uint8Array(nM);
  /** secant axial stiffness of an opened joint with play: opened by the play under any tension */
  const jk = new Float64Array(nM);
  /**
   * standard joints by the hybrid model: 0 rigid, 1 turning freely under the moment of the contact
   * M_KS(N) (up to φ0), 2 on the spring of the spigot; direction of the rotation (local y, z) and the
   * M_KS the step was solved with
   */
  const hybrid = CALIB.jointHybrid;
  const jreg = new Uint8Array(nM);
  const jdir = new Float64Array(2 * nM);
  const jmks = new Float64Array(nM);
  const jphi = new Float64Array(nM);
  const jrflips = new Uint8Array(nM);
  const flips = new Uint8Array(nM);
  let noLift = false;
  const supActive = frame.supports.map(() => true);
  const bflips = new Uint8Array(frame.supports.length);
  /** bases of the step before the last lifting off; no more lifting off after a mechanism */
  let prevActive: boolean[] | null = null;
  let liftFrozen = false;
  const axis = frame.members.map((m) => {
    const a = frame.nodes[m.i];
    const b = frame.nodes[m.j];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    return { t: [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L] as V3, L };
  });
  const makeStates = (Ns: Float64Array | null, first: boolean) => {
    for (let k = 0; k < nM; k++) {
      const m = members[k];
      const st: MemberState = {};
      if (m.floating) st.active = false;
      else if (m.diag) {
        if (dstate[k] === 0) st.active = false;
        else {
          // first step: linear, without slack
          st.elong = first || !withSlack ? 0 : dstate[k] * m.diag.slack;
          // 2: kept switching between tension and compression without slack: the mean of both
          st.eaFactor = dstate[k] === 2 ? (1 + m.diag.eaC / m.diag.eaT) / 2 : dstate[k] > 0 ? 1 : m.diag.eaC / m.diag.eaT;
        }
      } else {
        if (secondOrder && Ns) st.N = Ns[k];
        // a standard joint opened under tension: no axial stiffness, bending through the spigot
        if (m.joint && (jopen[k] || hybrid)) {
          const c = jointK();
          const ax = jopen[k] ? (spliceSlack > 0 ? jk[k] : JOINT_OPEN) : Infinity;
          if (!hybrid) st.k = [[ax, Infinity, Infinity, Infinity, c, c], undefined];
          else if (!jreg[k]) st.k = [[ax, Infinity, Infinity, Infinity, JOINT_RIGID * c, JOINT_RIGID * c], undefined];
          else {
            // tangent of the law M(φ)·e at the state of the step before: along the rotation its slope
            // with the offset (M = k·(φ − φ_off)), across it the secant M / φ
            const phi0 = m.jointPlay ?? JOINT_PLAY;
            const kr = jreg[k] === 1 ? JOINT_FREE * c : c;
            const M = jointMoment(jreg[k] === 1 ? 0 : jphi[k], 1, phi0, c) - jointMoment(0, 1, phi0, c) + jmks[k];
            const kt = jphi[k] > 1e-9 ? Math.min(Math.max(M / jphi[k], JOINT_FREE * c), JOINT_RIGID * c) : JOINT_RIGID * c;
            const off = jreg[k] === 1 ? -jmks[k] / kr : phi0 - jmks[k] / c;
            const [ex, ey] = [jdir[2 * k], jdir[2 * k + 1]];
            st.k = [[ax, Infinity, Infinity, Infinity, kr * ex * ex + kt * ey * ey, kr * ey * ey + kt * ex * ex], undefined];
            st.kyz = [(kr - kt) * ex * ey, undefined];
            st.d0 = [[0, 0, 0, 0, off * ex, off * ey], undefined];
          }
        }
        if (m.conn && (kc[k][0] || kc[k][1])) {
          const e = frame.members[k].ends!;
          st.k = [0, 1].map((i) => (kc[k][i] ? [Infinity, Infinity, kc[k][i]![3], kc[k][i]![0], kc[k][i]![1], kc[k][i]![2]] : e[i]?.k)) as MemberState['k'];
        }
      }
      states[k] = st;
    }
  };
  // first step: diagonals act without slack; then the slack decides whether and how they act
  for (let k = 0; k < nM; k++) if (members[k].diag) dstate[k] = 1;
  let Ns: Float64Array | null = null;
  let r!: Solved['r'];
  let converged = false;
  let it = 0;
  // while bases are still lifting off step by step the iteration may go on longer
  let MAX = MAX_ITERATIONS;
  for (it = 1; it <= MAX; it++) {
    if (it > 1) onStep?.(it - 1);
    makeStates(Ns, it === 1);
    // bow imperfections from the axial forces of the step before
    if (bow && secondOrder && Ns) {
      const b = bow(Ns);
      loads = { nodal: Float64Array.from(loads0.nodal, (v, i) => v + b.nodal[i]), member: [...loads0.member, ...b.member] };
    }
    try {
      r = fr.solve(loads, states, supActive, { reuse: true });
      if (it === 1) {
        const far: number[] = [];
        for (let d = 0; d < r.u.length; d++) if (Math.abs(r.u[d]) > (d % 6 < 3 ? NEAR_FREE_T : NEAR_FREE_R)) far.push(d);
        if (far.length) throw new NearlyFreeError(far);
      }
    } catch (e) {
      if (e instanceof NearlyFreeError) throw e;
      // moved out of all bounds: in first order a nearly free degree of freedom; with the axial forces
      // of the second order the system gives way (handled below as the loss of stability it is)
      if (e instanceof FrameError3 && e.kind === 'displacement' && !(secondOrder && Ns)) throw new NearlyFreeError([e.node * 6 + e.dof]);
      // the bases lifted off in the last step left a mechanism: back to the bases of the step before,
      // no more lifting off (the tension left is reported); without such a step all bases two-sided
      if (e instanceof FrameError3 && !noLift && supActive.some((x) => !x)) {
        if (prevActive && prevActive.some((x, i) => x !== supActive[i]) && !liftFrozen) {
          for (let i = 0; i < supActive.length; i++) supActive[i] = prevActive[i];
          liftFrozen = true;
        } else {
          noLift = true;
          supActive.fill(true);
        }
        it--;
        continue;
      }
      // not positive definite with the axial forces: the system loses its stability (second order).
      // Where it gives way is kept; the combination goes on in first order.
      if (e instanceof FrameError3 && secondOrder && Ns) {
        stability = { node: e.node, mode: e.mode, N: Ns };
        secondOrder = false;
        Ns = null;
        it--;
        continue;
      }
      throw e;
    }
    let changed = false;
    let dk = 0;
    // diagonals: elongation of the member axis between its nodes
    for (let k = 0; k < nM; k++) {
      const m = members[k];
      if (!m.diag) continue;
      const fmk = frame.members[k];
      const t = axis[k].t;
      let d = 0;
      for (let c = 0; c < 3; c++) d += (r.u[fmk.j * 6 + c] - r.u[fmk.i * 6 + c]) * t[c];
      const slack = withSlack ? m.diag.slack : 0;
      const s = d > slack ? 1 : d < -slack ? -1 : 0;
      // a diagonal that keeps switching stays out (its slack is not used up reliably); without slack it
      // only changes between its stiffness in tension and in compression (about no force): it stays in
      // with the mean of both (out it would leave the parts it holds without it)
      if (s !== dstate[k] && flips[k] < 4) {
        flips[k]++;
        dstate[k] = flips[k] < 4 ? s : withSlack ? 0 : 2;
        changed = true;
      }
    }
    // standard joints: open under tension, closed again under compression
    if (spliceNoTension)
      for (let k = 0; k < nM; k++) {
        if (!members[k].joint || members[k].bolted || !r.members[k] || jflips[k] >= 4) continue;
        const N = r.members[k]!.N;
        const want = jopen[k] ? N > 0 : N > LIFT_TOL;
        if (want !== !!jopen[k]) {
          jopen[k] = want ? 1 : 0;
          jflips[k]++;
          changed = true;
          if (want) jk[k] = Math.max(N, LIFT_TOL) / spliceSlack;
        } else if (want && spliceSlack > 0) {
          const t = Math.max(N, LIFT_TOL) / spliceSlack;
          const nk = Math.sqrt(jk[k] * t);
          if (Math.abs(nk - jk[k]) > 0.03 * jk[k]) changed = true;
          jk[k] = nk;
        }
      }
    // standard joints by the hybrid model: where each joint is on its law (rigid up to the moment of
    // the contact M_KS(N), free up to φ0, then the spring) and which way it turns
    if (hybrid)
      for (let k = 0; k < nM; k++) {
        const mr = r.members[k];
        if (!members[k].joint || !mr) continue;
        const mks = jointMoment(0, -mr.N, 0);
        const phi0 = members[k].jointPlay ?? JOINT_PLAY;
        const c = jointK();
        let reg = jreg[k];
        let [ex, ey] = [jdir[2 * k], jdir[2 * k + 1]];
        let phi = 0;
        if (reg === 0) {
          // the end moment on the member is against the rotation of its end
          const M = Math.hypot(mr.fi[4], mr.fi[5]);
          if (M > 1.001 * mks + 0.5) [reg, ex, ey] = [1, -mr.fi[4] / M, -mr.fi[5] / M];
        } else {
          phi = Math.hypot(mr.di[4], mr.di[5]);
          if (mr.di[4] * ex + mr.di[5] * ey <= 0 || phi < 1e-9) reg = 0;
          else [reg, ex, ey] = [phi > phi0 ? 2 : 1, mr.di[4] / phi, mr.di[5] / phi];
        }
        if (reg !== jreg[k]) {
          // a joint that keeps changing stays as it is (as the diagonals and the bases)
          if (jrflips[k] >= 6) continue;
          jrflips[k]++;
          jreg[k] = reg;
          changed = true;
        } else if (reg) {
          // moment the offset stands for: its direction and M_KS(N) have to settle
          const w = (reg === 1 ? mks : Math.abs(c * phi0 - mks)) / JOINT.MRd;
          dk = Math.max(dk, w * Math.hypot(ex - jdir[2 * k], ey - jdir[2 * k + 1]), Math.abs(mks - jmks[k]) / JOINT.MRd);
        }
        jphi[k] = reg ? phi : 0;
        jdir[2 * k] = ex;
        jdir[2 * k + 1] = ey;
        jmks[k] = mks;
      }
    // connections: secant stiffness from the end moments
    const newN = new Float64Array(nM);
    for (let k = 0; k < nM; k++) {
      const mr = r.members[k];
      if (!mr) continue;
      newN[k] = mr.N;
      const m = members[k];
      if (!m.conn) continue;
      for (const e of [0, 1]) {
        const v = m.conn[e];
        const cur = kc[k][e];
        if (!v || !cur) continue;
        const sf = sectionForces(mr, e === 0 ? 0 : mr.L);
        // approval: My positive = tension at the bottom; ours: positive = tension on top
        const target = [connKx(m.head!, sf.Mx), connKy(m.head!, v, -sf.My), connKz(m.head!, v, sf.Mz)];
        // vertical spring: the ledger pushing the rosette down (end force on the member upwards) is
        // compression in the spring
        if (Number.isFinite(cur[3])) target.push(connCz(v, -(e === 0 ? mr.fi[2] : mr.fj[2])));
        for (let c = 0; c < target.length; c++) {
          const nk = 0.5 * (cur[c] + target[c]);
          dk = Math.max(dk, Math.abs(nk - cur[c]) / cur[c]);
          cur[c] = nk;
        }
      }
    }
    // bases: no tension. Released step by step: per iteration only the bases pulled most (at least half
    // of the largest tension, more than LIFT_TOL), so that the transient states of the iteration do not
    // release (nearly) all bases of a light scaffold at once; a released base that is pressed down again
    // bears again
    let minRz = 0;
    for (const b of model.bases) if (supActive[b.sup + 2]) minRz = Math.min(minRz, r.reactions[b.sup + 2]);
    const before = [...supActive];
    let released = false;
    for (const b of model.bases) {
      const Rz = r.reactions[b.sup + 2];
      const uz = r.u[b.node * 6 + 2];
      const on = supActive[b.sup + 2];
      // a base that keeps changing (no force either way) stays lifted off
      const want = noLift ? true : on ? liftFrozen || !(Rz < -LIFT_TOL && Rz <= 0.5 * minRz) : uz < 0 && bflips[b.sup] < BASE_FLIPS;
      if (on && !want) released = true;
      if (want !== on) {
        bflips[b.sup]++;
        // a base lifted off holds nothing, horizontally neither (as PERI ForceControl)
        supActive[b.sup] = supActive[b.sup + 1] = supActive[b.sup + 2] = want;
        changed = true;
      }
    }
    // struts against the building: pushing only. Pulled (the building would have to hold the tube)
    // they are released, across too; pressed against the building again they bear again
    for (const an of model.anchors) {
      if (!an.strut) continue;
      const [sx, sy] = an.strut.sups;
      const [dx, dy] = an.strut.dir;
      const on = supActive[sx];
      const far = frame.supports[sx].node;
      // reaction into the scaffold (the building pushes) positive; movement towards the building positive
      const push = r.reactions[sx] * dx + r.reactions[sy] * dy;
      const toward = -(r.u[far * 6] * dx + r.u[far * 6 + 1] * dy);
      const want = noLift ? true : on ? !(push < -LIFT_TOL) : toward > 0 && bflips[sx] < BASE_FLIPS;
      if (on && !want) released = true;
      if (want !== on) {
        bflips[sx]++;
        supActive[sx] = supActive[sy] = want;
        changed = true;
      }
    }
    if (released) {
      prevActive = before;
      if (it === MAX && MAX < MAX_LIFT_ITERATIONS) MAX++;
    }
    let dN = 0;
    if (secondOrder) {
      if (Ns) for (let k = 0; k < nM; k++) dN = Math.max(dN, Math.abs(newN[k] - Ns[k]) / (Math.abs(newN[k]) + 500));
      else dN = 1;
      Ns = newN;
    }
    const done = !changed && dk < 0.03 && dN < 0.02 && it > 1;
    // second order ending a metre (or a radian) away: the stiffness left with the axial forces is next
    // to nothing (the matrix still factorised) — the system loses its stability as when it does not;
    // the node moving most and the displacements as the mode, the combination again in first order
    if (secondOrder && Ns && (done || it === MAX)) {
      let far = -1;
      let most = 0;
      for (let d = 0; d < r.u.length; d++) {
        const v = Math.abs(r.u[d]) / (d % 6 < 3 ? NEAR_FREE_T : NEAR_FREE_R);
        if (v > most) [most, far] = [v, d];
      }
      if (most > 1) {
        stability = { node: Math.floor(far / 6), mode: Float64Array.from(r.u), N: Ns };
        secondOrder = false;
        Ns = null;
        if (it === MAX) MAX++;
        continue;
      }
    }
    if (done) {
      converged = true;
      break;
    }
  }
  const open: number[] = [];
  for (let k = 0; k < nM; k++) if (jopen[k]) open.push(k);
  return { r, iterations: Math.min(it, MAX), converged, noLift, stability, open };
}

/** set-up of the analysis: solver, combinations, check data; the combinations are run one by one */
export function prepareAnalysis(model: ScaffoldModel, opt: AnalysisOptions, weakIn?: number[], onStep?: (it: number) => void) {
  const { frame, members } = model;
  // mechanisms: weak springs keep the analysis going; their forces show what is not held
  const weak = weakIn ?? weakDofs(model);
  const soft = weak.map((d) => ({ node: Math.floor(d / 6), dof: d % 6, k: d % 6 < 3 ? SOFT_T : SOFT_R }));
  const fr = new Frame3({ ...frame, supports: [...frame.supports, ...soft] });
  const partsAt = new Map<number, Set<string>>();
  frame.members.forEach((m, k) => {
    for (const n of [m.i, m.j]) (partsAt.get(n) ?? partsAt.set(n, new Set()).get(n)!).add(members[k].part);
  });
  const unstable = new Set<string>();
  const { combos, level, totalG, totalQ, userG, userQ, dhb } = buildCombos(model, opt);
  const best = new Map<string, PartCheck>();
  const put = (c: PartCheck) => {
    if (!Number.isFinite(c.eta)) c.eta = 99;
    const key = `${c.part}|${c.check}`;
    const o = best.get(key);
    if (!o || c.eta > o.eta) best.set(key, c);
  };
  const baseRes = new Map<number, BaseResult>();
  const anchorRes = new Map<string, ForceResult>();
  const beamSup = new Map<number, { part: string; node: number; V: number }>();
  const fixRes = new Map<string, FixingResult>();
  const shearRes = new Map<number, ShearDiagram>();
  const pointRes = new Map<string, PointCheck>();
  const putPoint = (p: PointCheck) => {
    if (!Number.isFinite(p.eta)) p.eta = 99;
    const key = `${p.check}|${p.node}`;
    const o = pointRes.get(key);
    if (!o || p.eta > o.eta) pointRes.set(key, p);
  };
  const out: ComboResult[] = [];

  // lateral restraint of the standards: nodes with a ledger, diagonal, anchor or support
  const held = new Uint8Array(frame.nodes.length);
  frame.members.forEach((m, k) => {
    if (members[k].kind !== 'standard') {
      held[m.i] = 1;
      held[m.j] = 1;
    }
  });
  for (const s of frame.supports) held[s.node] = 1;
  // buckling length of every standard member: distance of the held nodes below and above
  const colNodes = new Map<number, number[]>();
  model.nodeColumn.forEach((c, n) => {
    if (c >= 0) (colNodes.get(c) ?? colNodes.set(c, []).get(c)!).push(n);
  });
  const lcr = new Float64Array(frame.members.length);
  for (const ns of colNodes.values()) {
    ns.sort((a, b) => frame.nodes[a][2] - frame.nodes[b][2]);
    const hz = ns.filter((n, i) => held[n] || i === 0 || i === ns.length - 1).map((n) => frame.nodes[n][2]);
    frame.members.forEach((m, k) => {
      if (members[k].kind !== 'standard' || model.nodeColumn[m.i] !== model.nodeColumn[ns[0]]) return;
      const zm = (frame.nodes[m.i][2] + frame.nodes[m.j][2]) / 2;
      let lo = hz[0];
      let hi = hz[hz.length - 1];
      for (const z of hz) {
        if (z <= zm) lo = z;
        if (z >= zm && z < hi) hi = z;
      }
      // a free top (cantilever) buckles with twice its length
      const top = hi === hz[hz.length - 1] && !held[ns[ns.length - 1]];
      lcr[k] = Math.max((hi - lo) * (top ? 2 : 1), 0.25);
    });
  }
  // a plane section: buckling out of its plane between the levels where ledgers, brackets, lattice
  // girders (ULS Flex: their chords in the rosettes, as ledgers) or anchors hold the standard across
  // (the ledgers of the other direction at the same levels, as by hand with the buckling length of
  // the ledger spacing), with the free top as a cantilever
  const lcrOut = new Float64Array(frame.members.length);
  if (model.plane) {
    const across = new Uint8Array(frame.nodes.length);
    // the parts of the lattice girders: their links to the standards hold them as a ledger
    const girderParts = new Set(members.filter((x) => x.kind === 'girder').map((x) => x.part));
    frame.members.forEach((m, k) => {
      const kd = members[k].kind;
      if (kd === 'ledger' || kd === 'bracket' || kd === 'anchor' || kd === 'jack' || kd === 'girder' || (kd === 'link' && girderParts.has(members[k].part)) || members[k].tie) {
        across[m.i] = 1;
        across[m.j] = 1;
      }
    });
    for (const s of frame.supports) if (s.dof === 0 || s.dof === 2) across[s.node] = 1;
    for (const ns of colNodes.values()) {
      const hz = ns.filter((n, i) => across[n] || i === 0).map((n) => frame.nodes[n][2]);
      const zTop = frame.nodes[ns[ns.length - 1]][2];
      frame.members.forEach((m, k) => {
        if (members[k].kind !== 'standard' || model.nodeColumn[m.i] !== model.nodeColumn[ns[0]]) return;
        const zm = (frame.nodes[m.i][2] + frame.nodes[m.j][2]) / 2;
        let lo = hz[0];
        let hi = Infinity;
        for (const z of hz) {
          if (z <= zm) lo = z;
          if (z >= zm && z < hi) hi = z;
        }
        lcrOut[k] = Math.max(hi === Infinity ? 2 * (zTop - lo) : hi - lo, 0.25);
      });
    }
  }
  // bow imperfections: per standard its segments between held nodes (local, L_el/250) and the whole
  // height (global, L_tot/500); equivalent loads q = 8·N·e/L² with the opposite forces at the ends
  const bowSegs: { members: number[]; a: number; b: number; L: number; e: number }[] = [];
  for (const ns of colNodes.values()) {
    const col = model.nodeColumn[ns[0]];
    const mk = frame.members.map((_, k) => k).filter((k) => members[k].kind === 'standard' && model.nodeColumn[frame.members[k].i] === col);
    if (!mk.length) continue;
    const z = (n: number) => frame.nodes[n][2];
    mk.sort((p, q) => z(frame.members[p].i) - z(frame.members[q].i));
    const lowN = frame.members[mk[0]].i;
    const topN = frame.members[mk[mk.length - 1]].j;
    const H = z(topN) - z(lowN);
    if (H > 0.3) bowSegs.push({ members: mk, a: lowN, b: topN, L: H, e: H / 500 });
    let seg: number[] = [];
    let start = lowN;
    for (const k of mk) {
      seg.push(k);
      const j = frame.members[k].j;
      if (held[j] || k === mk[mk.length - 1]) {
        const L = z(j) - z(start);
        if (L > 0.3) bowSegs.push({ members: seg, a: start, b: j, L, e: L / 250 });
        seg = [];
        start = j;
      }
    }
  }
  const bowLoads = (Ns: Float64Array, d: V3): Loads3 => {
    const out = emptyLoads3(frame);
    for (const g of bowSegs) {
      let N = 0;
      for (const k of g.members) N += Math.max(-Ns[k], 0);
      N /= g.members.length;
      if (N <= 0) continue;
      const q = (8 * N * g.e) / (g.L * g.L);
      for (const k of g.members) out.member.push({ m: k, q: [q * d[0], q * d[1], 0] });
      for (const n of [g.a, g.b]) {
        out.nodal[n * 6] -= (q * g.L * d[0]) / 2;
        out.nodal[n * 6 + 1] -= (q * g.L * d[1]) / 2;
      }
    }
    return out;
  };
  // ledger connections by node (for the interaction standard / connection)
  const connAt = new Map<number, { k: number; e: number }[]>();
  frame.members.forEach((m, k) => {
    const c = members[k].conn;
    if (!c) return;
    if (c[0]) (connAt.get(m.i) ?? connAt.set(m.i, []).get(m.i)!).push({ k, e: 0 });
    if (c[1]) (connAt.get(m.j) ?? connAt.set(m.j, []).get(m.j)!).push({ k, e: 1 });
  });
  // ledgers in compression may buckle sideways (EN 1993-1-1, Eq. 6.46) unless decks hold them: per
  // ledger its pieces between the nodes held by the standards or by a ledger across it; L_cr is the
  // system length (the wedge heads end 25 mm before the axes of the standards)
  const ledgerRuns: { part: string; members: number[]; L: number }[] = [];
  {
    const decked = new Set(model.decks.filter((d) => d.carrier !== undefined).map((d) => d.carrier!));
    const heldParts = new Set(model.held ?? []);
    const partsAt = new Map<number, Set<string>>();
    const stdNodes = new Set<number>();
    const free: number[] = [];
    frame.members.forEach((fm, k) => {
      const m = members[k];
      if (m.kind === 'standard') for (const n of [fm.i, fm.j]) stdNodes.add(n);
      if (m.kind !== 'ledger' || m.floating) return;
      for (const n of [fm.i, fm.j]) (partsAt.get(n) ?? partsAt.set(n, new Set()).get(n)!).add(m.part);
      if (m.ledger && !(m.carrier !== undefined && decked.has(m.carrier)) && !heldParts.has(m.part)) free.push(k);
    });
    const run = new Map<number, number>();
    const root = (k: number): number => (run.get(k) === k ? k : root(run.get(k)!));
    for (const k of free) run.set(k, k);
    for (const a of free)
      for (const b of free) {
        if (b <= a || members[a].part !== members[b].part) continue;
        const [fa, fb] = [frame.members[a], frame.members[b]];
        const n = fa.i === fb.i || fa.i === fb.j ? fa.i : fa.j === fb.i || fa.j === fb.j ? fa.j : -1;
        // one ledger going on through a node nothing else holds
        if (n >= 0 && partsAt.get(n)!.size === 1 && !stdNodes.has(n)) run.set(root(b), root(a));
      }
    const by = new Map<number, number[]>();
    for (const k of free) (by.get(root(k)) ?? by.set(root(k), []).get(root(k))!).push(k);
    for (const ks of by.values()) ledgerRuns.push({ part: members[ks[0]].part, members: ks, L: ks.reduce((s0, k) => s0 + model.lengths[k] + 0.025 * (members[k].conn ?? []).filter(Boolean).length, 0) });
  }
  // beams: vertical component of the local axes of their members
  const beamRes: BeamResult[] = [];
  const beamOf: { car: number; res: BeamResult }[] = [];
  const girderRes: BeamResult[] = [];
  model.carriers.forEach((c, k) => {
    if ((c.kind !== 'beam' && c.kind !== 'girder') || !c.points) return;
    const res: BeamResult = { part: c.part, length: c.length, points: c.points.map((p) => ({ t: p.t, support: p.support, F: 0, combo: '' })) };
    (c.kind === 'beam' ? beamRes : girderRes).push(res);
    beamOf.push({ car: k, res });
  });
  // members of the end panels of the girders: part of the girder (their forces at a node of the girder
  // axis are no load on it)
  const panelAt = new Map<number, number[]>();
  members.forEach((m, k) => {
    if (!m.panel) return;
    for (const n of [frame.members[k].i, frame.members[k].j]) (panelAt.get(n) ?? panelAt.set(n, []).get(n)!).push(k);
  });
  const zAxis = (k: number): [number, number, number] => {
    const m = frame.members[k];
    const oi = m.ends?.[0]?.offset ?? [0, 0, 0];
    const oj = m.ends?.[1]?.offset ?? [0, 0, 0];
    const a = frame.nodes[m.i];
    const b = frame.nodes[m.j];
    const { R } = localAxes([a[0] + oi[0], a[1] + oi[1], a[2] + oi[2]], [b[0] + oj[0], b[1] + oj[1], b[2] + oj[2]]);
    return [R[2], R[5], R[8]];
  };
  const stdAt = new Map<number, number[]>();
  frame.members.forEach((m, k) => {
    if (members[k].kind !== 'standard') return;
    for (const n of [m.i, m.j]) (stdAt.get(n) ?? stdAt.set(n, []).get(n)!).push(k);
  });
  // diagonals at the rosettes (node diagonals UBK, bracing diagonals UBS, horizontal diagonals UBH)
  const diagAt = new Map<number, number[]>();
  frame.members.forEach((m, k) => {
    const kd = members[k].kind;
    if (!members[k].diag || !(kd === 'ubk' || kd === 'ubs' || kd === 'ubh')) return;
    for (const n of [m.i, m.j]) if (stdAt.has(n)) (diagAt.get(n) ?? diagAt.set(n, []).get(n)!).push(k);
  });
  const rosetteNodes = [...new Set([...connAt.keys(), ...diagAt.keys()])].filter((n) => stdAt.has(n));

  /** rounds of weak springs added for nearly free degrees of freedom (all combinations) */
  let rounds = 0;
  const runCombo = (cb: Combo) => {
    let sol: Solved;
    try {
      sol = solveCombo(fr, model, cb.loads, opt.secondOrder, onStep, !!opt.diagSlack, !!opt.spliceNoTension && !model.suspended, opt.spliceSlack ?? 0, opt.bows === false ? undefined : (Ns) => bowLoads(Ns, cb.dir));
    } catch (e) {
      // a nearly free degree of freedom (some stiffness left, but far too little): held by a weak
      // spring as the free ones, and the combination again
      if (e instanceof NearlyFreeError && rounds < 8) {
        rounds++;
        const have = new Set(soft.map((q) => q.node * 6 + q.dof));
        for (const d of e.dofs) {
          if (have.has(d)) continue;
          const sp = { node: Math.floor(d / 6), dof: d % 6, k: d % 6 < 3 ? SOFT_T : SOFT_R };
          soft.push(sp);
          fr.addSupport(sp);
        }
        runCombo(cb);
        return;
      }
      if (e instanceof NearlyFreeError || e instanceof FrameError3) {
        const node = e instanceof NearlyFreeError ? Math.floor(e.dofs[0] / 6) : e.node;
        out.push({ name: cb.name, ok: false, iterations: 0, converged: false, errorNode: node, dh: 0, dv: 0, sumV: 0 });
        return;
      }
      throw e;
    }
    const { r } = sol;
    let dh = 0;
    let dv = 0;
    let dhNode = -1;
    let dvNode = -1;
    for (let n = 0; n < frame.nodes.length; n++) {
      const h = Math.hypot(r.u[n * 6], r.u[n * 6 + 1]);
      const v = Math.abs(r.u[n * 6 + 2]);
      if (h > dh) [dh, dhNode] = [h, n];
      if (v > dv) [dv, dvNode] = [v, n];
    }
    let sumV = 0;
    frame.supports.forEach((sp, k) => {
      if (sp.dof === 2) sumV += r.reactions[k];
    });
    // stability lost with the second order: the parts where the system gives way (largest displacements
    // of the mode), with the compression of the standards there against their Euler load
    let stabilityParts: string[] | undefined;
    if (sol.stability) {
      const { mode, node, N } = sol.stability;
      const amp = new Float64Array(frame.nodes.length);
      let top = 0;
      if (mode) for (let n = 0; n < amp.length; n++) top = Math.max(top, (amp[n] = Math.hypot(mode[n * 6], mode[n * 6 + 1], mode[n * 6 + 2])));
      const zone = new Set<number>([node]);
      if (top > 0) for (let n = 0; n < amp.length; n++) if (amp[n] >= 0.3 * top) zone.add(n);
      const found = new Map<string, { eta: number; detail?: string; N?: number }>();
      frame.members.forEach((fmk, k) => {
        if (!zone.has(fmk.i) && !zone.has(fmk.j)) return;
        const m = members[k];
        if (m.floating) return;
        let eta = 1.01;
        let detail: string | undefined;
        if (m.kind === 'standard' && N[k] < 0) {
          const Ncr = (Math.PI ** 2 * E_STEEL * TUBES[m.tube!].I) / lcr[k] ** 2;
          eta = Math.max(1.01, -N[k] / Ncr);
          detail = `N = ${(N[k] / 1e3).toFixed(1)} kN, L_cr = ${lcr[k].toFixed(2)} m, N_cr = ${(Ncr / 1e3).toFixed(1)} kN`;
        }
        const o = found.get(m.part);
        if (!o || eta > o.eta) found.set(m.part, { eta, detail, N: N[k] });
      });
      // the most loaded parts of the zone (a large zone is a sway of the whole scaffold)
      const list = [...found.entries()].sort((a, b) => b[1].eta - a[1].eta).slice(0, 200);
      stabilityParts = list.map(([id]) => id);
      for (const [part, f] of list) put({ part, check: 'stability', eta: f.eta, combo: cb.name, detail: f.detail, N: f.N });
    }
    const openJoints = [...new Set(sol.open.map((k) => members[k].part))];
    out.push({ name: cb.name, ok: true, iterations: sol.iterations, converged: sol.converged, noLift: sol.noLift, stability: stabilityParts, ...(openJoints.length ? { openJoints } : {}), dh, dv, dhNode, dvNode, sumV, ...(opt.keep ? { u: Float64Array.from(r.u), reactions: Float64Array.from(r.reactions), members: r.members } : {}) });

    // utilisation of the standard tube at both ends of a member
    const tubeEta = (k: number, x: number) => {
      const mr = r.members[k]!;
      const T = TUBES[members[k].tube!];
      const sf = sectionForces(mr, x);
      const M = Math.hypot(sf.My, sf.Mz);
      const V = Math.hypot(sf.Vy, sf.Vz);
      // DIN 4420-1, table 7 as PERI ForceControl (handbook 2.1): the shear and the torsion reduce the
      // interaction of N and M by √(1 − v²), v ≤ 0.9; vectorial utilisation of (n, m, v)
      return { eta: tubeCheck(T, sf), N: sf.N, M, V };
    };

    // utilisation of a scaffold tube (S235), the same check with its resistances
    const scaffoldTubeEta = (mr: NonNullable<(typeof r.members)[number]>, x: number) => {
      const sf = sectionForces(mr, x);
      return { eta: tubeCheck(SCAFFOLD_TUBE, sf), N: sf.N, M: Math.hypot(sf.My, sf.Mz), V: Math.hypot(sf.Vy, sf.Vz) };
    };

    frame.members.forEach((_, k) => {
      const mr = r.members[k];
      const m = members[k];
      if (!mr) return;
      if (m.kind === 'standard' || m.kind === 'bracket') {
        // tube of a standard at its ends; at a rosette with ledgers the node check (Gl. 1, I_S) covers
        // it, the lowest piece on a base is checked above its pin (as PERI ForceControl)
        const fk = frame.members[k];
        const xs = m.kind === 'standard' ? [...(connAt.has(fk.i) ? [] : [0]), ...(connAt.has(fk.j) ? [] : [mr.L]), ...(m.tubeAt !== undefined ? [m.tubeAt] : [])] : [0, mr.L];
        for (const x of xs) {
          const t = tubeEta(k, x);
          put({ part: m.part, check: m.kind === 'bracket' ? 'bracket' : 'tube', eta: t.eta, combo: cb.name, N: t.N, M: t.M, V: t.V });
        }
        if (m.kind === 'standard') {
          const T = TUBES[m.tube!];
          const N = Math.min(sectionForces(mr, 0).N, sectionForces(mr, mr.L).N);
          // flexural buckling with χ only in a first-order analysis; with the second order the
          // stability is in the forces of the standards (as PERI ForceControl: no separate χ check)
          const dims = m.tube === 't27' ? [48.3, 2.7, 320] : m.tube === 't36' ? [48.3, 3.6, 355] : [48.3, 3.2, 320];
          if (N < 0 && !opt.secondOrder) {
            const b = standardBuckling(lcr[k], dims[0], dims[1], dims[2]);
            put({ part: m.part, check: 'buckling', eta: -N / Math.min(b.NRd, T.NRd), combo: cb.name, N, detail: `L_cr = ${lcr[k].toFixed(2)} m, χ = ${b.chi.toFixed(2)}` });
          }
          // out of the plane of a section (not in its analysis): χ for the spacing of its ledgers
          if (N < 0 && lcrOut[k] > 0) {
            const b = standardBuckling(lcrOut[k], dims[0], dims[1], dims[2]);
            put({ part: m.part, check: 'buckling', eta: -N / Math.min(b.NRd, T.NRd), combo: cb.name, N, detail: `⊥: L_cr = ${lcrOut[k].toFixed(2)} m, χ = ${b.chi.toFixed(2)}, N_b,Rd = ${(b.NRd / 1e3).toFixed(1)} kN` });
          }
          // a standard on the spigot of a ledger receiver (on a ledger): the force across the spigot
          if (m.spigot) {
            const sf = sectionForces(mr, 0);
            const FH = Math.hypot(sf.Vy, sf.Vz);
            put({ part: m.part, check: 'joint', eta: FH / SPIGOT_FH_RD, combo: cb.name, N: sf.N, V: FH, at: frame.nodes[fk.i], detail: `Zapfen: F_H = ${(FH / 1e3).toFixed(2)} kN, F_H,Rd = ${(SPIGOT_FH_RD / 1e3).toFixed(1)} kN` });
            const VRd = m.uha?.[0];
            if (VRd !== undefined && sf.N < 0) put({ part: m.part, check: 'joint', eta: -sf.N / VRd, combo: cb.name, N: sf.N, at: frame.nodes[fk.i], detail: `UHA mit Zapfen: V_z = ${(-sf.N / 1e3).toFixed(2)} kN, V_z,Rd = ${(VRd / 1e3).toFixed(1)} kN (Z-8.22-863, 3.2.2.1.4)` });
          }
          if (m.joint) {
            const sf = sectionForces(mr, 0);
            const M = Math.hypot(sf.My, sf.Mz);
            // in tension (suspended scaffolds, secured joints): table 26 with one connector and the
            // interaction at the spigot n⁺ + √(m_y² + m_z²) ≤ 1 (Gl. 23)
            const tension = sf.N > 0 ? sf.N / JOINT_TENSION[m.tube!] + M / JOINT.MRd : 0;
            // in compression (as PERI ForceControl): N / N_D,Rd (Gl. 25) and the bending against the
            // spigot with the contact of the tube ends, M / (M_SB,Rd + M_KS,Rd(N)) (Gl. 24, 26)
            const Nc = Math.max(-sf.N, 0);
            const MRd = jointMomentRd(Nc);
            const bend = M / MRd;
            const eta = Math.max(bend, Nc / JOINT.NRd, tension);
            const nj = frame.members[k].i;
            const detail =
              tension >= eta && sf.N > LIFT_TOL
                ? `Gl. 23: N⁺ ${(sf.N / 1e3).toFixed(1)} / ${(JOINT_TENSION[m.tube!] / 1e3).toFixed(1)} kN`
                : bend >= eta
                  ? `Gl. 26: M_Rd = ${(MRd / 10).toFixed(0)} kNcm`
                  : 'Gl. 25';
            put({ part: m.part, check: 'joint', eta, combo: cb.name, N: sf.N, M, at: frame.nodes[nj], detail });
            // the tube above the joint with its bolt holes (net section, as PERI ForceControl)
            put({ part: m.part, check: 'tube', eta: tubeCheck(T, sf, TUBE_NET[m.tube!]), combo: cb.name, N: sf.N, M, V: Math.hypot(sf.Vy, sf.Vz), detail: 'Nettoquerschnitt am Stoß (2 × Ø11)' });
            putPoint({ check: 'joint', part: m.part, node: nj, at: frame.nodes[nj], eta, combo: cb.name });
          }
        }
      } else if (m.kind === 'ledger') {
        const sec = LEDGERS[m.ledger!];
        for (const e of [0, 1]) {
          const x = e === 0 ? 0 : mr.L;
          const sf = sectionForces(mr, x);
          const v = m.connCap?.[e] ?? m.conn?.[e];
          if (v) {
            // forces of the ledger on the node in the convention of the approval
            const f: ConnForces = { N: sf.N, My: -sf.My, Vz: e === 0 ? mr.fi[2] : mr.fj[2], Vy: sf.Vy, Mz: sf.Mz, Mx: sf.Mx };
            const ci2 = connInteraction(m.head!, v, f);
            const fk = frame.members[k];
            put({ part: m.part, check: 'conn', eta: ci2.eta, combo: cb.name, detail: `Gl. ${ci2.eq}: ${Object.entries(ci2.parts).filter(([, x]) => x >= 0.05).map(([n, x]) => `${n} ${x.toFixed(2)}`).join(', ')}`, N: f.N, M: f.My, V: f.Vz, at: frame.nodes[e === 0 ? fk.i : fk.j] });
          }
          // the end in a ledger receiver UHA on another ledger: the vertical force it bears
          const uha = m.uha?.[e];
          if (uha) {
            const Vz = Math.max(e === 0 ? mr.fi[2] : mr.fj[2], 0);
            put({ part: m.part, check: 'conn', eta: Vz / uha, combo: cb.name, V: Vz, at: frame.nodes[e === 0 ? frame.members[k].i : frame.members[k].j], detail: `UHA: V_z = ${(Vz / 1e3).toFixed(2)} kN, V_z,Rd = ${(uha / 1e3).toFixed(1)} kN (Z-8.22-863, 3.2.2.1.4)` });
          }
          // an inner node of the ledger (e.g. a UHA hanging on it): cross-section of the span
          if (!v && m.conn) {
            const sc = ledgerSpanCheck(sec, sf);
            put({ part: m.part, check: 'ledger', eta: sc.eta, combo: cb.name, N: sf.N, M: sf.My, V: sf.Vz, detail: `EN 1993-1-1, Eq. ${sc.eq}` });
            continue;
          }
          // ledger cross-section 50 mm from the axis of the standard (Gl. 11 / 12)
          const w = sec.w;
          const nS = Math.abs(sf.N) / w.N + Math.abs(sf.Mz) / w.Mz;
          const my = Math.abs(sf.My) / w.My;
          const vS = Math.hypot(Math.abs(sf.Vz) / w.Vz + Math.abs(sf.Mx) / w.Mx, Math.abs(sf.Vy) / w.Vy);
          const u = Math.max(nS + 0.9 * my, 0.89 * nS + 0.8 * my + 0.33 * vS, 0.88 * my + 0.37 * vS, my, vS);
          put({ part: m.part, check: 'ledger', eta: u, combo: cb.name, N: sf.N, M: sf.My, V: sf.Vz });
        }
        // in the span: the cross-section as PERI ForceControl checks it (EN 1993-1-1)
        const mid = sectionForces(mr, mr.L / 2);
        const sc = ledgerSpanCheck(sec, mid);
        put({ part: m.part, check: 'ledger', eta: sc.eta, combo: cb.name, N: mid.N, M: mid.My, V: mid.Vz, detail: `EN 1993-1-1, Eq. ${sc.eq}` });
        // a ledger from standard to standard under a line load: permissible load of the PERI
        // Tabellenbuch (single-span beam; governs for the long ledgers)
        if (m.conn?.[0] && m.conn?.[1]) {
          const fk = frame.members[k];
          const Ls = Math.hypot(frame.nodes[fk.j][0] - frame.nodes[fk.i][0], frame.nodes[fk.j][1] - frame.nodes[fk.i][1]);
          const zul = ledgerZulQ(m.head!, m.ledger === 'uhv' || m.ledger === 'uhv2', Ls);
          const q = Math.abs(mr.q[2]) / (opt.characteristic ? 1 : GAMMA_F);
          if (zul && q > 0) put({ part: m.part, check: 'ledger', eta: q / zul, combo: cb.name, N: mid.N, M: mid.My, V: mr.fi[2], detail: `Tabellenbuch: q = ${(q / 1e3).toFixed(2)} kN/m, zul. q = ${(zul / 1e3).toFixed(2)} kN/m` });
        }
      } else if (m.kind === 'jack') {
        // spindle: cosine interaction (DIN 4425, 7.1) at the clamped end; a spindle pair through a
        // platform carries compression only
        for (const x of [0, mr.L]) {
          const sf = sectionForces(mr, x);
          const M = Math.hypot(sf.My, sf.Mz);
          // as PERI ForceControl: the spindle as a tube (DIN 4420-1, table 7) with its resistances;
          // head jacks under beams also N / N_c,Rd
          const head = m.jack === 'head' && !m.link;
          const tube = tubeCheck(head ? JACK_CHECK.head : JACK_CHECK.foot, sf);
          const comp = head ? Math.max(-sf.N, 0) / JACK_CHECK.head.NcRd : 0;
          put({ part: m.part, check: 'jack', eta: Math.max(tube, comp), combo: cb.name, N: sf.N, M, V: Math.hypot(sf.Vy, sf.Vz), detail: comp >= tube && head ? 'EN 1993-1-1, 6.9' : 'DIN 4420-1, Tab. 7' });
        }
        if (m.link && mr.N > 100) put({ part: m.part, check: 'uplift', eta: 1.01, combo: cb.name, N: mr.N });
      } else if (m.diag) {
        const N = mr.N;
        put({ part: m.part, check: 'diagonal', eta: N >= 0 ? N / m.diag.nT : -N / m.diag.nC, combo: cb.name, N });
      } else if (m.kind === 'tube' && !m.anchorChain) {
        const N = mr.N;
        put({ part: m.part, check: 'coupler', eta: Math.abs(N) / COUPLER_RD, combo: cb.name, N, detail: 'EN 12811-1, C.1' });
      }
      if ((m.kind === 'anchor' || m.kind === 'tube') && !frame.members[k].truss) {
        // scaffold tube of S235 in bending, with the torsion (as PERI ForceControl: DIN 4420-1, table 7)
        for (const x of [0, mr.L]) {
          const t = scaffoldTubeEta(mr, x);
          put({ part: m.part, check: 'scaffoldTube', eta: t.eta, combo: cb.name, N: t.N, M: t.M, V: t.V, detail: 'Ø48,3×3,2 S235, DIN 4420-1 Tab. 7' });
        }
      }
    });

    // ledgers in compression that nothing holds sideways: flexural buckling about the weak axis; of
    // the reinforced ledgers UHV their top chord (its share of N and the couple of the bending)
    for (const run of ledgerRuns) {
      const key = members[run.members[0]].ledger!;
      const top = key === 'uhv' || key === 'uhv2' ? UHV_TOP[key] : undefined;
      let N = 0;
      for (const k of run.members) {
        const mr = r.members[k];
        if (!mr) continue;
        for (const x of [0, mr.L / 2, mr.L]) {
          const sf = sectionForces(mr, x);
          // (My positive: tension on top)
          N = Math.min(N, top ? sf.N * top.share + sf.My / top.h : sf.N);
        }
      }
      if (!(N < -1)) continue;
      if (top) {
        const NbRd = uhvTopBuckling(key as 'uhv' | 'uhv2', run.L);
        put({ part: run.part, check: 'ledger', eta: -N / NbRd, combo: cb.name, N, detail: `EN 1993-1-1, Eq. 6.46: Obergurt seitlich nicht gehalten, L_cr = ${run.L.toFixed(2)} m, N_b,Rd = ${(NbRd / 1e3).toFixed(1)} kN` });
        continue;
      }
      const b = ledgerBuckling(LEDGERS[key], run.L);
      if (b) put({ part: run.part, check: 'ledger', eta: -N / b.NbRd, combo: cb.name, N, detail: `EN 1993-1-1, Eq. 6.46: L_cr = ${run.L.toFixed(2)} m, χ = ${b.chi.toFixed(2)}, N_b,Rd = ${(b.NbRd / 1e3).toFixed(1)} kN` });
    }

    // decks: the load class of the analysis against the class allowed for the span (table 29)
    if (opt.p > 0) for (const d of model.deckClasses) put({ part: d.part, check: 'deck', eta: opt.p / CLASS_Q[d.cls], combo: cb.name, detail: `Tab. 29: LK ≤ ${d.cls} (${(CLASS_Q[d.cls] / 1e3).toFixed(2)} kN/m²)` });

    // anchors: the force to the building (first piece of the tube) and the share of each coupler at
    // the standards (difference of the forces of the tube either side of it)
    for (const an of model.anchors) {
      const N = r.members[an.chain[0]]?.N ?? 0;
      // the force of each coupler: the resultant of its link from the tube to the standard
      const worst = { eta: 0, eq: 'C.1' as 'C.1' | '10' };
      const F = an.links.map((k) => {
        const ml = r.members[k];
        if (!ml) return 0;
        const sf = sectionForces(ml, 0);
        // the link lies across the tube and the standard: N pulls the coupler apart, the shears
        // are the slips along the tube and along the standard
        const u = couplerUtilisation(sf.N, sf.Vy, sf.Vz, sf.Mx);
        if (u.eta > worst.eta) Object.assign(worst, u);
        return Math.hypot(sf.Vy, sf.Vz);
      });
      const Fmax = Math.max(...F);
      // a scaffold anchor UWT: its hook at the building (ForceControl handbook 5.8)
      const hook = an.uwt ? uwtHookUtilisation(N) : 0;
      const eta = Math.max(worst.eta, hook);
      put({
        part: an.part,
        check: 'anchor',
        eta,
        combo: cb.name,
        N,
        detail: hook > worst.eta ? `Haken UWT: N = ${(N / 1e3).toFixed(2)} kN (zul. 11.85 kN)` : `EN 12811-1, ${worst.eq === '10' ? 'Eq. 10' : 'C.1'}${F.length > 1 ? `; ${F.length} Kupplungen: ${F.map((f) => (f / 1e3).toFixed(2)).join(' / ')} kN` : ''}`,
      });
      const o = anchorRes.get(an.part);
      if (!o) anchorRes.set(an.part, { part: an.part, Nmax: N, Nmin: N, eta, combo: cb.name, couplers: F.length, Fc: Fmax });
      else {
        o.Nmax = Math.max(o.Nmax, N);
        o.Nmin = Math.min(o.Nmin, N);
        if (eta > o.eta) {
          o.eta = eta;
          o.combo = cb.name;
          o.Fc = Fmax;
        }
      }
    }

    // brackets UCM: permissible line load and single load at the tip of the PERI Tabellenbuch
    for (const car of model.carriers) {
      if (car.kind !== 'bracket' || !car.members.length) continue;
      const first = frame.members[car.members[0]];
      const lastK = car.members[car.members.length - 1];
      const last = frame.members[lastK];
      const B = Math.hypot(frame.nodes[last.j][0] - frame.nodes[first.i][0], frame.nodes[last.j][1] - frame.nodes[first.i][1]);
      const zul = bracketZul(B);
      const ml = r.members[lastK];
      if (!zul || !ml) continue;
      const gF = opt.characteristic ? 1 : GAMMA_F;
      const q = Math.max(...car.members.map((k) => Math.abs(r.members[k]?.q[2] ?? 0))) / gF;
      const F = Math.abs(sectionForces(ml, ml.L).Vz) / gF;
      if (q + F <= 0) continue;
      put({ part: car.part, check: 'bracket', eta: q / zul.q + F / zul.F, combo: cb.name, V: F * gF, detail: `Tabellenbuch: q = ${(q / 1e3).toFixed(2)} / ${(zul.q / 1e3).toFixed(1)} kN/m, F = ${(F / 1e3).toFixed(2)} / ${(zul.F / 1e3).toFixed(2)} kN` });
    }

    // shear force of the beam members at their ends (the larger of the two local components)
    if (opt.diagrams)
      frame.members.forEach((fk, k) => {
        const mr = r.members[k];
        const m = members[k];
        if (!mr || fk.truss || !(m.kind === 'standard' || m.kind === 'ledger' || m.kind === 'bracket' || m.kind === 'beam')) return;
        const s0 = sectionForces(mr, 0);
        const s1 = sectionForces(mr, mr.L);
        const z = Math.max(Math.abs(s0.Vz), Math.abs(s1.Vz)) >= Math.max(Math.abs(s0.Vy), Math.abs(s1.Vy));
        const V0 = z ? s0.Vz : s0.Vy;
        const V1 = z ? s1.Vz : s1.Vy;
        const o = shearRes.get(k);
        if (!o || Math.max(Math.abs(V0), Math.abs(V1)) > Math.max(Math.abs(o.V0), Math.abs(o.V1))) shearRes.set(k, { member: k, part: m.part, kind: m.kind, a: frame.nodes[fk.i], b: frame.nodes[fk.j], V0, V1, combo: cb.name });
      });

    // interaction standard tube / ledger connection at the rosette (Gl. 1)
    for (const [n, cs] of connAt) {
      let IS = 0;
      let part = '';
      for (const k of stdAt.get(n) ?? []) {
        const x = frame.members[k].i === n ? 0 : r.members[k]!.L;
        const t = tubeEta(k, x);
        if (t.eta >= IS) {
          IS = t.eta;
          part = members[k].part;
        }
      }
      if (!part) continue;
      let worst = 0;
      for (const { k, e } of cs) {
        const mr = r.members[k]!;
        const m = members[k];
        const R = connResistance(m.head!, (m.connCap?.[e] ?? m.conn![e])!);
        const My = -sectionForces(mr, e === 0 ? 0 : mr.L).My;
        worst = Math.max(worst, My >= 0 ? (R.alphaPos * My) / R.MyPos : (R.alphaNeg * -My) / R.MyNeg);
      }
      put({ part, check: 'node', eta: worst + IS, combo: cb.name, detail: `α·I_A = ${worst.toFixed(2)}, I_S = ${IS.toFixed(2)}`, at: frame.nodes[n] });
      putPoint({ check: 'node', part, node: n, at: frame.nodes[n], eta: worst + IS, combo: cb.name });
    }

    // rosette (3.2.5 / 3.2.6): tension and shear from the ledgers and diagonals around the node
    // (Gl. 15 / 22), sum of the vertical forces (Gl. 16 / 21), diagonals without a ledger beside them
    // (Gl. 17 / 18), opposite ledger connections (Gl. 19 / 20)
    for (const n of rosetteNodes) {
      const part = (stdAt.get(n) ?? []).map((k) => members[k].part)[0];
      if (!part) continue;
      const here = frame.nodes[n];
      const out = (k: number): V3 => {
        const fk = frame.members[k];
        const o = frame.nodes[fk.i === n ? fk.j : fk.i];
        const L = Math.hypot(o[0] - here[0], o[1] - here[1], o[2] - here[2]) || 1;
        return [(o[0] - here[0]) / L, (o[1] - here[1]) / L, (o[2] - here[2]) / L];
      };
      const plan = (t: V3) => Math.atan2(t[1], t[0]);
      const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      // ledger connections: forces in the convention of the approval
      const leds = (connAt.get(n) ?? []).flatMap(({ k, e }) => {
        const mr = r.members[k];
        const m = members[k];
        if (!mr) return [];
        const sf = sectionForces(mr, e === 0 ? 0 : mr.L);
        const v = (m.connCap?.[e] ?? m.conn![e])!;
        const My = -sf.My;
        const Vz = e === 0 ? mr.fi[2] : mr.fj[2];
        return [{ k, e, head: m.head!, v, ang: plan(out(k)), N: sf.N, My, Vz, NRo: rosetteTension(m.head!, sf.N, My) }];
      });
      // diagonals at the node: vertical (UBK, UBS) with their angle to the horizontal, horizontal (UBH)
      const diags = (diagAt.get(n) ?? []).flatMap((k) => {
        const mr = r.members[k];
        if (!mr) return [];
        const t = out(k);
        const kind = members[k].kind;
        return [{ k, N: mr.N, ang: plan(t), sin: Math.abs(t[2]), cos: Math.hypot(t[0], t[1]), down: -mr.N * t[2], vert: kind !== 'ubh' }];
      });
      const variant: Variant = leds[0]?.v ?? '1a';
      const R = rosetteBase(variant);
      const NEAR = (15 * Math.PI) / 180;
      let eta = 0;
      let detail = '';
      const take = (v: number, d: string) => {
        if (v > eta) [eta, detail] = [v, d];
      };
      // Gl. 15 (rosette 8 mm) / Gl. 22 (Rosette-2): every ledger once as A
      for (const A of leds) {
        const side = leds.filter((q) => q !== A && Math.abs(between(q.ang, A.ang) - Math.PI / 2) < NEAR);
        // diagonals beside A (in the plane of A or of a ledger across it): the two with the largest share
        const ds = diags
          .filter((d) => between(d.ang, A.ang) < Math.PI / 2 + NEAR)
          .map((d) => (d.vert ? { n: (Math.max(d.N, 0) * d.cos) / R.N, v: ((R.six ? 1 : 0.6) * Math.abs(d.N) * d.sin) / R.V } : { n: Math.max(d.N, 0) / R.N, v: 0 }))
          .sort((p, q) => q.n + q.v - (p.n + p.v));
        const fB = R.six ? 1 : 0.2;
        // Rosette-2: one ledger B and one diagonal a (the worse ones); 8 mm: B and D, a and d
        const sides = (R.six ? side.sort((p, q) => q.NRo + Math.max(q.Vz, 0) - (p.NRo + Math.max(p.Vz, 0))).slice(0, 1) : side).slice(0, 2);
        const dd = ds.slice(0, R.six ? 1 : 2);
        const nn = A.NRo / R.N + sides.reduce((s0, q) => s0 + (fB * q.NRo) / R.N, 0) + dd.reduce((s0, q) => s0 + q.n, 0);
        const vv = Math.max(A.Vz, 0) / R.V + sides.reduce((s0, q) => s0 + (fB * Math.max(q.Vz, 0)) / R.V, 0) + dd.reduce((s0, q) => s0 + q.v, 0);
        take(Math.hypot(nn, vv), `Gl. ${R.six ? 22 : 15}: n ${nn.toFixed(2)}, v ${vv.toFixed(2)}`);
        // Gl. 19 / 20: the ledger opposite (180°), moments of the same sign
        const C = leds.find((q) => q !== A && between(q.ang, A.ang) > Math.PI - NEAR);
        if (C) {
          // different ledgers opposite each other: the less favourable resistance (approval, 3.2.5.4)
          const [Ra, Rb] = [connResistance(A.head, A.v), connResistance(C.head, C.v)];
          const Rc = { NPos: Math.min(Ra.NPos, Rb.NPos), NNeg: Math.min(Ra.NNeg, Rb.NNeg), MyPos: Math.min(Ra.MyPos, Rb.MyPos), MyNeg: Math.min(Ra.MyNeg, Rb.MyNeg) };
          const [wa, wc] = [oppositeOmega(A.head, A.v), oppositeOmega(C.head, C.v)];
          const [wp, wn] = [Math.max(wa[0], wc[0]), Math.max(wa[1], wc[1])];
          if (A.My > 0 && C.My > 0) take(Math.max(-A.N, 0) / Rc.NNeg + (A.My + wp * C.My) / Rc.MyPos, 'Gl. 19');
          if (A.My < 0 && C.My < 0) take(Math.max(A.N, 0) / Rc.NPos + (-A.My + wn * -C.My) / Rc.MyNeg, 'Gl. 20');
        }
      }
      // Gl. 16 / 21: sum of the vertical forces of the ledgers and vertical diagonals on the rosette
      const vd = diags.filter((d) => d.vert);
      if (leds.length || vd.length) {
        const sum = Math.abs(leds.reduce((s0, q) => s0 + q.Vz, 0) + vd.reduce((s0, d) => s0 + d.down, 0));
        take(sum / (R.sum * R.V), `Gl. ${R.six ? 21 : 16}: ΣV ${(sum / 1e3).toFixed(1)} kN`);
      }
      // Gl. 17: vertical diagonals without a ledger parallel to them; Gl. 18: two of them in one plane
      const lone = vd.filter((d) => !leds.some((q) => between(q.ang, d.ang) < NEAR));
      if (lone.length) {
        take(lone.reduce((s0, d) => s0 + Math.abs(d.N) * d.sin, 0) / (0.7 * R.V), 'Gl. 17');
        for (const a of lone) {
          const pair = lone.filter((d) => d !== a && between(d.ang, a.ang) < NEAR).sort((p, q) => Math.abs(q.N) * q.sin - Math.abs(p.N) * p.sin)[0];
          if (pair) take((Math.abs(a.N) * a.sin + Math.abs(pair.N) * pair.sin) / (0.35 * R.V), 'Gl. 18');
        }
      }
      if (eta > 0) put({ part, check: 'rosette', eta, combo: cb.name, detail, at: here });
    }

    // beams: vertical force of every node on the beam members there
    for (const { car, res } of beamOf) {
      const c = model.carriers[car];
      c.points!.forEach((p, pi) => {
        let Fz = 0;
        for (const k of [...c.members, ...(c.kind === 'girder' ? (panelAt.get(p.node) ?? []) : [])]) {
          const mr = r.members[k];
          if (!mr) continue;
          const z = zAxis(k);
          if (frame.members[k].i === p.node) Fz += z[0] * mr.fi[0] + z[1] * mr.fi[1] + z[2] * mr.fi[2];
          if (frame.members[k].j === p.node) Fz += z[0] * mr.fj[0] + z[1] * mr.fj[1] + z[2] * mr.fj[2];
        }
        // support: pushes the beam up; load: pushes it down
        const F = p.support ? Fz : -Fz;
        if (F > res.points[pi].F) {
          res.points[pi].F = F;
          res.points[pi].combo = cb.name;
        }
      });
    }

    // bases and assumed supports
    for (const b of model.bases) {
      const V = r.reactions[b.sup + 2];
      const H = Math.hypot(r.reactions[b.sup], r.reactions[b.sup + 1]);
      // lifted off (released) or pulled (kept two-sided): uplift
      const lifted = (V === 0 && r.u[b.node * 6 + 2] > 1e-7) || V < -LIFT_TOL;
      const o = baseRes.get(b.node);
      if (!o) baseRes.set(b.node, { part: b.part, node: b.node, Vmax: V, Vmin: V, H, combo: cb.name, ...(lifted ? { lifted: true } : {}) });
      else {
        if (V > o.Vmax) {
          o.Vmax = V;
          o.combo = cb.name;
        }
        o.Vmin = Math.min(o.Vmin, V);
        if (lifted) o.lifted = true;
        o.H = Math.max(o.H, H);
      }
      // a base that lifts off is allowed (one-sided support, as in PERI ForceControl); a base that
      // has to hold the scaffold down (kept two-sided: lifting off would leave a mechanism) is not
      if (V < -LIFT_TOL) put({ part: b.part, check: 'uplift', eta: 1.01, combo: cb.name, N: V });
    }
    for (const f of model.fixings ?? []) {
      // reaction of the support = force of the building on the scaffold; the scaffold on the building: opposite
      const R: [number, number, number] = [0, 0, 0];
      for (const s of f.sups) R['xyz'.indexOf(s.dir)] = -r.reactions[s.sup];
      // a tie: its force along it (tension pulls the building towards the scaffold)
      if (f.tie) {
        const N = r.members[f.tie.member]?.N ?? 0;
        for (let i = 0; i < 3; i++) R[i] = -N * f.tie.vec[i];
      }
      const F = Math.hypot(...R);
      const key = `${f.id}|${f.part}`;
      const o = fixRes.get(key);
      const eta = f.limit ? F / f.limit : undefined;
      if (!o || F > o.F) fixRes.set(key, { id: f.id, part: f.part, node: f.node, R, F, combo: cb.name, ...(eta !== undefined ? { eta } : {}) });
      if (eta !== undefined) put({ part: f.part, check: 'fixing', eta, combo: cb.name, V: F });
    }
    for (const s of model.assumedSupports) {
      const V = r.reactions[s.sup + 2];
      const o = beamSup.get(s.node);
      if (!o || V > o.V) beamSup.set(s.node, { part: s.part, node: s.node, V });
    }
    // weak springs of mechanisms that carry something: the parts there are not held
    soft.forEach((sp, i) => {
      const F = Math.abs(r.reactions[frame.supports.length + i]);
      const lim = sp.dof < 3 ? SOFT_F : SOFT_M;
      if (!(F > lim)) return;
      for (const part of partsAt.get(sp.node) ?? []) {
        unstable.add(part);
        put({ part, check: 'unstable', eta: Math.max(1.01, F / lim / 10), combo: cb.name, detail: `${'xyz'[sp.dof % 3]}${sp.dof < 3 ? '' : ' (rot)'}`, ...(sp.dof < 3 ? { V: F } : { M: F }) });
      }
    });
  };
  const finish = (): ScaffoldResult => {
    const eta: Record<string, number> = {};
    for (const c of best.values()) eta[c.part] = Math.max(eta[c.part] ?? 0, c.eta);
    return {
      combos: out,
      checks: [...best.values()].sort((a, b) => b.eta - a.eta),
      eta,
      bases: [...baseRes.values()],
      anchors: [...anchorRes.values()],
      fixings: [...fixRes.values()],
      points: [...pointRes.values()],
      ...(opt.diagrams ? { shear: [...shearRes.values()] } : {}),
      beamSupports: [...beamSup.values()],
      beams: beamRes,
      ...(girderRes.length ? { girders: girderRes } : {}),
      level,
      totalG,
      totalQ,
      userG,
      userQ,
      dhb,
      unknowns: fr.unknowns,
      weak: soft.length,
      factorisations: fr.factorisations,
      pcg: fr.pcgStats,
      unstable: [...unstable],
    };
  };
  return { combos, runCombo, finish };
}

/** Run all combinations and checks. `progress` is called before every combination. */
export function analyzeScaffoldModel(model: ScaffoldModel, opt: AnalysisOptions, progress?: (done: number, total: number) => void): ScaffoldResult {
  const a = prepareAnalysis(model, opt);
  a.combos.forEach((cb, k) => {
    progress?.(k, a.combos.length);
    a.runCombo(cb);
  });
  return a.finish();
}

/** The same, yielding to the browser between the combinations (progress display) */
export async function analyzeScaffoldModelAsync(model: ScaffoldModel, opt: AnalysisOptions, progress: (done: number, total: number) => void): Promise<ScaffoldResult> {
  const a = prepareAnalysis(model, opt);
  for (let k = 0; k < a.combos.length; k++) {
    progress(k, a.combos.length);
    await new Promise((r) => setTimeout(r, 15));
    a.runCombo(a.combos[k]);
  }
  progress(a.combos.length, a.combos.length);
  return a.finish();
}

/**
 * Results of parts of the combinations (e.g. from several workers) combined into one: the largest
 * utilisation of every part and check, envelopes of the support and member forces.
 */
export function mergeResults(parts: ScaffoldResult[], order: string[]): ScaffoldResult {
  const [first] = parts;
  const best = new Map<string, PartCheck>();
  const bases = new Map<number, BaseResult>();
  const anchors = new Map<string, ForceResult>();
  const fixings = new Map<string, FixingResult>();
  const points = new Map<string, PointCheck>();
  const shear = new Map<number, ShearDiagram>();
  const beamSup = new Map<number, { part: string; node: number; V: number }>();
  const beams: BeamResult[] = first.beams.map((b) => ({ ...b, points: b.points.map((p) => ({ ...p, F: -Infinity })) }));
  const girders: BeamResult[] | undefined = first.girders?.map((b) => ({ ...b, points: b.points.map((p) => ({ ...p, F: -Infinity })) }));
  const unstable = new Set<string>();
  let factorisations = 0;
  const pcg: [number, number] = [0, 0];
  for (const r of parts) {
    for (const s of r.shear ?? []) {
      const o = shear.get(s.member);
      if (!o || Math.max(Math.abs(s.V0), Math.abs(s.V1)) > Math.max(Math.abs(o.V0), Math.abs(o.V1))) shear.set(s.member, s);
    }
    for (const p of r.points ?? []) {
      const key = `${p.check}|${p.node}`;
      const o = points.get(key);
      if (!o || p.eta > o.eta) points.set(key, p);
    }
    for (const c of r.checks) {
      const key = `${c.part}|${c.check}`;
      const o = best.get(key);
      if (!o || c.eta > o.eta) best.set(key, c);
    }
    for (const b of r.bases) {
      const o = bases.get(b.node);
      if (!o) bases.set(b.node, { ...b });
      else {
        if (b.Vmax > o.Vmax) [o.Vmax, o.combo] = [b.Vmax, b.combo];
        o.Vmin = Math.min(o.Vmin, b.Vmin);
        o.H = Math.max(o.H, b.H);
        if (b.lifted) o.lifted = true;
      }
    }
    for (const a of r.anchors) {
      const o = anchors.get(a.part);
      if (!o) anchors.set(a.part, { ...a });
      else {
        o.Nmax = Math.max(o.Nmax, a.Nmax);
        o.Nmin = Math.min(o.Nmin, a.Nmin);
        if (a.eta > o.eta) [o.eta, o.combo, o.Fc] = [a.eta, a.combo, a.Fc];
      }
    }
    for (const f of r.fixings ?? []) {
      const key = `${f.id}|${f.part}`;
      const o = fixings.get(key);
      if (!o || f.F > o.F) fixings.set(key, f);
    }
    for (const s of r.beamSupports) {
      const o = beamSup.get(s.node);
      if (!o || s.V > o.V) beamSup.set(s.node, s);
    }
    r.beams.forEach((b, k) =>
      b.points.forEach((p, i) => {
        const q = beams[k].points[i];
        if (p.F > q.F) [q.F, q.combo] = [p.F, p.combo];
      }),
    );
    r.girders?.forEach((b, k) =>
      b.points.forEach((p, i) => {
        const q = girders![k].points[i];
        if (p.F > q.F) [q.F, q.combo] = [p.F, p.combo];
      }),
    );
    for (const u of r.unstable) unstable.add(u);
    factorisations += r.factorisations;
    pcg[0] += r.pcg[0];
    pcg[1] += r.pcg[1];
  }
  for (const b of [...beams, ...(girders ?? [])]) for (const p of b.points) if (!Number.isFinite(p.F)) p.F = 0;
  const eta: Record<string, number> = {};
  for (const c of best.values()) eta[c.part] = Math.max(eta[c.part] ?? 0, c.eta);
  const combos = parts.flatMap((r) => r.combos).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return {
    ...first,
    combos,
    checks: [...best.values()].sort((a, b) => b.eta - a.eta),
    eta,
    bases: [...bases.values()],
    anchors: [...anchors.values()],
    fixings: [...fixings.values()],
    points: [...points.values()],
    ...(first.shear ? { shear: [...shear.values()] } : {}),
    beamSupports: [...beamSup.values()],
    beams,
    ...(girders ? { girders } : {}),
    unstable: [...unstable],
    factorisations,
    pcg,
  };
}
