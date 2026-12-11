/**
 * A section of a PERI UP scaffold drawn in the designer (side view, x horizontal, z up): the parts and
 * where they snap, the decks with their field width and working load, anchors and supports; and the
 * drawing made of it for the analysis of the scaffold mode (as if it came from PERI CAD).
 */
import type { PartGeom, ScaffoldDoc, ScaffoldPart, V3 } from '../scaffold/pericad';
import type { UserFixing, UserLoad } from '../scaffold/userLoads';
import { LOAD_CLASSES } from '../scaffold/catalog';
import { CATALOG, CLAMP_ARTICLE, CLAMP_CLEAR, COUPLER, FLEX_CONN, FLEX_H, HEAD, ON_SPIGOT, SPIGOT, UBL_DZ, UVB_H, byArticle, partGeom, tubeArticle, type CatalogPart } from './catalog';

export interface Placed {
  id: string;
  article: string;
  /**
   * standard / base: axis and bottom; jack: axis and base plate; ledger: axis of the left standard and
   * the rosette; bracket: axis of its standard and the rosette; diagonal: axis and rosette of the lower
   * end; tube: first end; spigot: point on the ledger (its rosette height); ULS Flex element: its left
   * system point (axis of the standard or connector) and the lower rosette; connector: axis and lower
   * rosette
   */
  x: number;
  z: number;
  /** bracket: towards +x (1) or −x (−1); diagonal: the upper end towards +x (1) or −x (−1); ULS Flex
   * end element: its head (into the standard) at the left (1) or right (−1) */
  dir?: 1 | -1;
  /**
   * diagonal: side of the rosettes it is wedged on (1: front, −1: back): two diagonals of a bay on both
   * sides of the rosettes make a double diagonal (UBK can be fixed so)
   */
  side?: 1 | -1;
  /** tube: second end */
  x2?: number;
  z2?: number;
  /** jack: base plate to the bottom of the standard on it, m */
  ext?: number;
  /** clamp rosette set with a ledger, connector set with a ULS Flex element (removed with the last part
   * on it) */
  auto?: boolean;
  /** ledger / bracket / ULS Flex element: decks on it */
  deck?: {
    /** field width (length of the decks across the section), m */
    width: number;
    work: boolean;
    /** load class EN 12811-1 of this deck (kept with it; without: the class of the settings) */
    cls?: number;
    /** decks on both sides of the part (default) or on one side only (end frame of a row) */
    sides?: 1 | 2;
    /** both sides: field width on the other side, m (without: the same as width) */
    width2?: number;
  };
}

export interface DesignAnchor {
  id: string;
  /** the standard and the height of the anchor */
  part: string;
  z: number;
  /**
   * side of the building (wall) in the side view: 180 – on the left (←), 0 – on the right (→);
   * undefined: away from the middle of the section (older sections)
   */
  angle?: number;
  /** design resistance, N (optional) */
  limit?: number;
}

/** sides of the wall an anchor goes to: left (180°), right (0°) */
export const ANCHOR_ANGLES = [180, 0];

/** direction of an anchor as drawn: its angle, else horizontal away from the middle of the section */
export function anchorAngle(d: Design, a: DesignAnchor): number {
  if (a.angle !== undefined) return ((a.angle % 360) + 360) % 360;
  const xs = standards(d).map((s) => s.x);
  const x = standards(d).find((s) => s.part.id === a.part)?.x ?? 0;
  return x <= (Math.min(...xs) + Math.max(...xs)) / 2 ? 180 : 0;
}

/**
 * Ballast lying on a ledger or bracket (blocks of concrete, water tanks …): its weight acts on the
 * section as a permanent load, favourable (γ = 0.9) in the combinations of stability out of service.
 */
export interface DesignBallast {
  id: string;
  /** the ledger or bracket it lies on */
  part: string;
  /** middle of the ballast along the part, m */
  x: number;
  /** length of the ballast along the part, m */
  w: number;
  /** weight on this section, kg; none: the least weight needed is calculated (G min) */
  kg?: number;
}

/**
 * A point load set by hand on a part (a structure on top, a hoist, material set down …): a force at a
 * point of a ledger, bracket, lattice girder, standard or tube, downwards or horizontal in the plane of
 * the section, permanent (G) or variable (Q). It acts in every combination of the analysis with its
 * partial factor (G 1.35 / 1.0, Q 1.5) as the loads of the decks.
 */
export interface DesignLoad {
  id: string;
  /** the part it acts on */
  part: string;
  /** point of the force on the part (side view), m */
  x: number;
  z: number;
  /** force, N: downwards (negative: upwards); horizontal: its size, in each combination in the
   * direction of the wind / notional load */
  F: number;
  case: 'G' | 'Q';
  /** downwards (default) or horizontal along x */
  dir?: 'z' | 'x';
}

/** force of a new point load, N */
export const LOAD_F = 1000;

/** length of a new ballast along its part, m */
export const BALLAST_W = 0.8;
/** gravity, m/s² (weight of a ballast in kg as a force) */
export const GRAVITY = 9.81;
/** weights of the ballast are calculated to this step, kg */
export const BALLAST_STEP = 10;

export interface DesignSettings {
  /** load class EN 12811-1 given to new decks (each deck keeps its own) */
  loadClass: number;
  /** self weight of the decks, N/m² */
  g: number;
  /** field width given to new decks (length of the decks across the section), m */
  field: number;
  /** outdoors (working wind 0.2 kN/m² and the maximum wind) or indoors (notional horizontal load) */
  outdoor: boolean;
  /** peak velocity pressure of the maximum wind, N/m² (0: no out-of-service combinations) */
  qMax: number;
  /**
   * standard joints secured with bolts (carry tension; default, also for older sections without it);
   * false: contact joints without tension (as PERI ForceControl)
   */
  secured?: boolean;
  /**
   * decks on both sides of the section (a frame inside a row of fields; default) or on one side (end
   * frame): given to all decks of the levels and brackets when chosen, and to new decks; a deck can
   * still be changed on its own
   */
  sides?: 1 | 2;
}

export interface Design {
  name: string;
  parts: Placed[];
  anchors: DesignAnchor[];
  /** ballast on ledgers and brackets (older sections: none) */
  ballast?: DesignBallast[];
  /** point loads set by hand (older sections: none) */
  loads?: DesignLoad[];
  settings: DesignSettings;
}

export const DEFAULT_SETTINGS: DesignSettings = { loadClass: 3, g: 300, field: 2.5, outdoor: true, qMax: 0, secured: true };

/** a deck as the settings give it to a new decked part: field width, load class, sides */
export const newDeck = (d: Design): NonNullable<Placed['deck']> => ({ width: d.settings.field, work: false, cls: d.settings.loadClass, ...(d.settings.sides === 1 ? { sides: 1 as const } : {}) });

/** the sides of the decks chosen for the whole section: in the settings and on every deck */
export const withSides = (d: Design, sides: 1 | 2): Design => ({
  ...d,
  settings: { ...d.settings, sides },
  parts: d.parts.map((p) => (p.deck ? { ...p, deck: { ...p.deck, sides } } : p)),
});

export const emptyDesign = (): Design => ({ name: '', parts: [], anchors: [], ballast: [], loads: [], settings: { ...DEFAULT_SETTINGS } });

const EPS = 0.006;
const near = (a: number, b: number, t = EPS) => Math.abs(a - b) <= t;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export const cat = (p: Placed): CatalogPart => byArticle.get(p.article)!;

// ---------------------------------------------------------------- geometry of the placed parts

/** standards and base standards: axis, bottom, top (system), rosettes (absolute heights) */
export interface StandardInfo {
  part: Placed;
  x: number;
  z0: number;
  z1: number;
  rosettes: number[];
  spigot: boolean;
}

export function standards(d: Design): StandardInfo[] {
  // clamp rosettes UEV: rosettes of the standard they are clamped on
  const clamps = d.parts.filter((p) => cat(p)?.kind === 'clamp');
  return d.parts
    .filter((p) => cat(p)?.kind === 'standard' || cat(p)?.kind === 'base')
    .map((p) => {
      const c = cat(p);
      const z0 = p.z;
      const z1 = r3(p.z + c.L);
      const own = (c.rosettes ?? []).map((r) => r3(p.z + r));
      const clamped = clamps.filter((q) => near(q.x, p.x, 0.02) && q.z > z0 + 0.01 && q.z < z1 - 0.01).map((q) => r3(q.z));
      const rosettes = clamped.length ? [...new Set([...own, ...clamped])].sort((a, b) => a - b) : own;
      return { part: p, x: p.x, z0, z1, rosettes, spigot: !!c.spigot };
    });
}

/** clamp rosettes set with ledgers that no ledger, bracket or diagonal uses any more */
export function orphanClamps(d: Design): string[] {
  const used = (x: number, z: number) =>
    d.parts.some((p) => {
      const k = cat(p)?.kind;
      if (k !== 'ledger' && k !== 'bracket' && k !== 'diagonal') return false;
      const [x0, z0, x1, z1] = ends(p);
      return (near(x0, x) && near(z0, z)) || (k !== 'bracket' && near(x1, x) && near(z1, z));
    });
  // a connector set with a ULS Flex element: while an element ends there
  const flexEnd = (x: number, z: number) => d.parts.some((p) => cat(p)?.kind === 'girder' && near(p.z, z) && (near(p.x, x) || near(p.x + cat(p).L, x)));
  return d.parts
    .filter((p) => p.auto && ((cat(p)?.kind === 'clamp' && !used(p.x, p.z)) || (cat(p)?.kind === 'connector' && !flexEnd(p.x, p.z))))
    .map((p) => p.id);
}

/** all rosettes of the section: (x, z) and their standard */
export function rosettes(d: Design): { x: number; z: number; std: string }[] {
  return standards(d).flatMap((s) => s.rosettes.map((z) => ({ x: s.x, z, std: s.part.id })));
}

/** points a standard can stand on: top of a standard / base, jack, bracket spigot, spigot on a ledger */
export function seats(d: Design): { x: number; z: number; by: string }[] {
  const out: { x: number; z: number; by: string }[] = [];
  for (const p of d.parts) {
    const c = cat(p);
    if (!c) continue;
    if ((c.kind === 'standard' || c.kind === 'base') && c.spigot) out.push({ x: p.x, z: r3(p.z + c.L), by: p.id });
    else if (c.kind === 'jack') out.push({ x: p.x, z: r3(p.z + (p.ext ?? 0.2)), by: p.id });
    else if (c.kind === 'bracket' && c.bracketSpigot) out.push({ x: r3(p.x + (p.dir ?? 1) * c.L), z: r3(p.z + ON_SPIGOT), by: p.id });
    else if (c.kind === 'spigot') out.push({ x: p.x, z: r3(p.z + ON_SPIGOT), by: p.id });
    else if (c.kind === 'connector') out.push({ x: p.x, z: r3(p.z + FLEX_CONN.seat), by: p.id });
  }
  return out;
}

/** end points of a part in the side view (for drawing and hit tests) */
export function ends(p: Placed): [number, number, number, number] {
  const c = cat(p);
  switch (c.kind) {
    case 'standard':
    case 'base':
      return [p.x, p.z, p.x, p.z + c.L];
    case 'jack':
      return [p.x, p.z, p.x, p.z + (p.ext ?? 0.2)];
    case 'ledger':
      return [p.x, p.z, p.x + c.L, p.z];
    case 'bracket':
      return [p.x, p.z, p.x + (p.dir ?? 1) * c.L, p.z];
    case 'diagonal':
      return [p.x, p.z, p.x + (p.dir ?? 1) * c.L, p.z + (c.H ?? 2)];
    case 'ubl': {
      // x: axis of the left standard of the bay, z: rosette of the lower ledger; the ends on the ledgers
      const a = p.x + HEAD.ubl;
      const b = p.x + c.L - HEAD.ubl;
      return (p.dir ?? 1) > 0 ? [a, p.z + UBL_DZ, b, p.z + (c.H ?? 2) + UBL_DZ] : [b, p.z + UBL_DZ, a, p.z + (c.H ?? 2) + UBL_DZ];
    }
    case 'tube':
      return [p.x, p.z, p.x2 ?? p.x, p.z2 ?? p.z];
    case 'spigot':
      return [p.x, p.z, p.x, p.z + ON_SPIGOT];
    case 'clamp':
      return [p.x - 0.09, p.z, p.x + 0.09, p.z];
    case 'girder':
      // the upper rosettes: the decks lie on the top chord
      return [p.x, p.z + FLEX_H, p.x + c.L, p.z + FLEX_H];
    case 'connector':
      return [p.x, p.z + FLEX_CONN.bottom, p.x, p.z + FLEX_CONN.top];
  }
}

/** article of the ULS Flex connector */
export const FLEX_CONN_ARTICLE = '124806';

/** ULS Flex connectors: axis, lower rosette, its two rosettes, bottom and top of the tube */
export function connectors(d: Design): { part: Placed; x: number; z: number; bottom: number; top: number }[] {
  return d.parts.filter((p) => cat(p)?.kind === 'connector').map((p) => ({ part: p, x: p.x, z: p.z, bottom: r3(p.z + FLEX_CONN.bottom), top: r3(p.z + FLEX_CONN.top) }));
}

/**
 * Points a ULS Flex element can be wedged into: two rosettes 0.5 m apart on one axis (lower one at z), of
 * standards (also two stacked ones) or of a connector
 */
export function flexPairs(d: Design): { x: number; z: number; std: boolean }[] {
  const ros = rosettes(d);
  const out: { x: number; z: number; std: boolean }[] = [];
  for (const r of ros) if (ros.some((q) => near(q.x, r.x) && near(q.z, r.z + FLEX_H))) out.push({ x: r.x, z: r.z, std: true });
  for (const c of connectors(d)) if (!out.some((q) => near(q.x, c.x) && near(q.z, c.z))) out.push({ x: c.x, z: c.z, std: false });
  return out;
}

/** the ULS Flex elements in a line: girders (elements at one height joined end to end), left to right */
export function flexGirders(d: Design): Placed[][] {
  const els = d.parts.filter((p) => cat(p)?.kind === 'girder').sort((a, b) => a.x - b.x);
  const out: Placed[][] = [];
  for (const p of els) {
    const g = out.find((q) => near(q[0].z, p.z) && q.some((e) => near(e.x + cat(e).L, p.x) || near(p.x + cat(p).L, e.x)));
    if (g) g.push(p);
    else out.push([p]);
  }
  return out;
}

/** standards hanging under a ULS Flex connector (their top at its bottom, bolted to it) */
export function underConnectors(d: Design): StandardInfo[] {
  const cs = connectors(d);
  return standards(d).filter((s) => cat(s.part).kind === 'standard' && cs.some((c) => near(c.x, s.x, 0.02) && near(c.bottom, s.z1, 0.02)));
}

// ---------------------------------------------------------------- snapping

/** a candidate placement of a catalogue part and how far it is from the pointer */
export interface Candidate {
  part: Omit<Placed, 'id'>;
  d: number;
  /** the placement is possible (false: shown in red with the reason) */
  ok: boolean;
  /** why not (key of designer.why) */
  why?: string;
  /** parts set with it: clamp rosettes UEV at the ends of a ledger off the rosettes */
  extra?: Omit<Placed, 'id'>[];
}

/** options of the snapping */
export interface SnapOptions {
  /** ledgers between two standards a ledger length apart at any height: an end without a rosette gets a
   * clamp rosette UEV */
  ledgerFree?: boolean;
}

const segDist = (px: number, pz: number, [ax, az, bx, bz]: [number, number, number, number]) => {
  const dx = bx - ax;
  const dz = bz - az;
  const L2 = dx * dx + dz * dz;
  const t = L2 ? Math.min(Math.max(((px - ax) * dx + (pz - az) * dz) / L2, 0), 1) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
};

/**
 * Rosette grid of the section: the heights of the rosettes repeat every 0.5 m. The bottom of a new
 * standard (length L, first rosette `first` above its bottom, pointer at x = px, bottom about z) such
 * that its rosettes lie on the levels of the standard it will be joined to: the nearest one across, and
 * of those (a column of several, columns on jacks of different extension) the one at its height. Never
 * below the ground: then the lowest position on the grid above it (a standard off the grid takes no
 * ledger).
 */
function gridZ(d: Design, z: number, first: number, px: number, L = 0): number {
  const stds = standards(d).filter((s) => s.rosettes.length);
  if (!stds.length) return Math.max(0, Math.round(z / 0.05) * 0.05);
  // vertical gap between the new standard and another one (0 where they overlap)
  const gap = (s: StandardInfo) => Math.max(0, s.z0 - (z + L), z - s.z1);
  const near1 = stds.reduce((a, b) => {
    const dx = Math.abs(b.x - px) - Math.abs(a.x - px);
    if (Math.abs(dx) > 0.01) return dx < 0 ? b : a;
    return gap(b) < gap(a) ? b : a;
  });
  // its top rosette (UVB 49 has one more 0.25 m below the grid)
  const ref = near1.rosettes[near1.rosettes.length - 1] - first;
  let k = Math.round((z - ref) / 0.5);
  while (ref + k * 0.5 < -1e-6) k++;
  return r3(ref + k * 0.5);
}

/** x of a new standard or jack: 0.25 m steps from the nearest standard or jack (the system lengths of the
 * ledgers), else on a 5 cm grid */
function gridX(d: Design, px: number): number {
  const xs = d.parts.filter((p) => ['standard', 'base', 'jack'].includes(cat(p)?.kind)).map((p) => p.x);
  if (!xs.length) return r3(Math.round(px / 0.05) * 0.05);
  const ref = xs.reduce((a, b) => (Math.abs(b - px) < Math.abs(a - px) ? b : a));
  return r3(ref + Math.round((px - ref) / 0.25) * 0.25);
}

/** a free ledger snaps to the rosettes within this distance of the pointer, m (they are 0.5 m apart) */
const ROS_MAGNET = 0.15;

/**
 * Ledgers between two standards a ledger length apart, at any height where both have their tube: at a
 * rosette near the pointer (magnetic: ROS_MAGNET, both ends in rosettes first), else in 5 cm steps. An end without a rosette at that
 * height gets a clamp rosette UEV 180° (not closer than 10 cm to another rosette or to the end of the
 * tube).
 */
function freeLedgers(d: Design, c: CatalogPart, px: number, pz: number): Candidate[] {
  const out: Candidate[] = [];
  const stds = standards(d);
  for (const a of stds)
    for (const b of stds) {
      if (!near(b.x, a.x + c.L)) continue;
      const lo = Math.max(a.z0, b.z0);
      const hi = Math.min(a.z1, b.z1);
      if (hi - lo < 0.1) continue;
      // magnetic to the rosettes: a height with rosettes at both ends near the pointer first, then a
      // rosette of either standard (within ROS_MAGNET), else in 5 cm steps between them
      const ros = [...a.rosettes, ...b.rosettes].filter((r) => r > lo && r < hi && Math.abs(r - pz) <= ROS_MAGNET);
      const both = ros.filter((r) => a.rosettes.some((q) => near(q, r)) && b.rosettes.some((q) => near(q, r)));
      const pick = (list: number[]) => list.reduce<number | null>((m, r) => (m === null || Math.abs(r - pz) < Math.abs(m - pz) ? r : m), null);
      const nr = pick(both) ?? pick(ros);
      const z = nr ?? r3(Math.min(Math.max(Math.round(pz / 0.05) * 0.05, lo + CLAMP_CLEAR), hi - CLAMP_CLEAR));
      if (d.parts.some((p) => cat(p)?.kind === 'ledger' && near(p.x, a.x) && near(p.z, z) && near(cat(p).L, c.L))) continue;
      const extra: Omit<Placed, 'id'>[] = [];
      let why: string | undefined;
      for (const s of [a, b]) {
        if (s.rosettes.some((r) => near(r, z))) continue;
        if (cat(s.part).kind !== 'standard' || z < s.z0 + CLAMP_CLEAR - 1e-6 || z > s.z1 - CLAMP_CLEAR + 1e-6) why ??= 'clampEnd';
        else if (s.rosettes.some((r) => Math.abs(r - z) < CLAMP_CLEAR - 1e-6)) why ??= 'clampNear';
        extra.push({ article: CLAMP_ARTICLE, x: s.x, z, auto: true });
      }
      out.push({
        part: { article: c.article, x: a.x, z, deck: newDeck(d) },
        d: segDist(px, pz, [a.x, z, b.x, z]),
        ok: !why,
        ...(why ? { why } : {}),
        ...(extra.length ? { extra } : {}),
      });
    }
  return out;
}

/**
 * Where a catalogue part goes for the pointer at (px, pz): the nearest snap of its kind, or null.
 * `reach`: largest distance from the pointer, m.
 */
export function snap(d: Design, c: CatalogPart, px: number, pz: number, reach = 0.6, opts: SnapOptions = {}): Candidate | null {
  const cands: Candidate[] = [];
  const stds = standards(d);
  const occupied = (x: number, z: number) => stds.some((s) => near(s.x, x, 0.02) && s.z0 < z + 0.01 && s.z0 > z - 0.01);
  switch (c.kind) {
    case 'standard':
    case 'base': {
      const first = c.kind === 'base' ? 0.12 : (c.rosettes?.[0] ?? 0.38);
      for (const s of seats(d)) {
        if (occupied(s.x, s.z)) continue;
        cands.push({ part: { article: c.article, x: s.x, z: s.z }, d: Math.hypot(px - s.x, pz - (s.z + c.L / 2)) * 0.6, ok: true });
      }
      // hanging under a ULS Flex connector (bolted to it)
      if (c.kind === 'standard')
        for (const k of connectors(d)) {
          if (standards(d).some((s) => near(s.x, k.x, 0.02) && near(s.z1, k.bottom, 0.02))) continue;
          const z = r3(k.bottom - c.L);
          cands.push({ part: { article: c.article, x: k.x, z }, d: Math.hypot(px - k.x, pz - (z + c.L / 2)) * 0.6, ok: true });
        }
      // free: on the rosette grid of the others, 0.25 m steps from them (lengths of the ledgers)
      const x = gridX(d, px);
      const z = gridZ(d, pz - c.L / 2, c.kind === 'base' ? (c.rosettes?.[c.rosettes.length - 1] ?? 0.12) : first, px, c.L);
      cands.push({ part: { article: c.article, x: r3(x), z }, d: reach * 0.95, ok: true });
      break;
    }
    case 'jack': {
      // under a standard that stands on nothing, else free on the ground
      for (const s of stds) {
        if (seats(d).some((q) => near(q.x, s.x, 0.02) && near(q.z, s.z0, 0.02))) continue;
        // down to the ground where the spindle reaches it, else as far as it goes
        const ext = Math.min(Math.max(s.z0, 0.05), c.ext ?? 0.3);
        cands.push({ part: { article: c.article, x: s.x, z: r3(s.z0 - ext), ext: r3(ext) }, d: Math.hypot(px - s.x, pz - s.z0), ok: true });
      }
      cands.push({ part: { article: c.article, x: gridX(d, px), z: 0, ext: 0.2 }, d: reach * 0.95, ok: true });
      break;
    }
    case 'clamp': {
      // on a standard at the pointer (5 cm steps), clear of its rosettes and of the ends of its tube
      for (const s of stds) {
        if (cat(s.part).kind !== 'standard') continue;
        const lo = s.z0 + CLAMP_CLEAR;
        const hi = s.z1 - CLAMP_CLEAR;
        if (hi < lo) continue;
        const z = r3(Math.min(Math.max(Math.round(pz / 0.05) * 0.05, lo), hi));
        const clash = s.rosettes.some((r) => Math.abs(r - z) < CLAMP_CLEAR - 1e-6);
        cands.push({ part: { article: c.article, x: s.x, z }, d: Math.hypot(px - s.x, pz - z), ok: !clash, ...(clash ? { why: 'clampNear' } : {}) });
      }
      break;
    }
    case 'ledger': {
      if (opts.ledgerFree) {
        cands.push(...freeLedgers(d, c, px, pz));
        break;
      }
      const ros = rosettes(d);
      for (const r of ros) {
        const other = ros.find((q) => near(q.x, r.x + c.L) && near(q.z, r.z));
        if (!other) continue;
        if (d.parts.some((p) => cat(p)?.kind === 'ledger' && near(p.x, r.x) && near(p.z, r.z) && near(cat(p).L, c.L))) continue;
        cands.push({ part: { article: c.article, x: r.x, z: r.z, deck: newDeck(d) }, d: segDist(px, pz, [r.x, r.z, r.x + c.L, r.z]), ok: true });
      }
      break;
    }
    case 'bracket': {
      for (const r of rosettes(d)) {
        const dir: 1 | -1 = px >= r.x ? 1 : -1;
        cands.push({ part: { article: c.article, x: r.x, z: r.z, dir, deck: newDeck(d) }, d: segDist(px, pz, [r.x, r.z, r.x + dir * c.L, r.z]), ok: true });
      }
      break;
    }
    case 'diagonal': {
      const ros = rosettes(d);
      for (const r of ros)
        for (const dir of [1, -1] as const) {
          const up = ros.find((q) => near(q.x, r.x + dir * c.L) && near(q.z, r.z + (c.H ?? 2)));
          if (!up) continue;
          // a diagonal of the bay on the front already: this one on the back of the rosettes (double)
          const there = d.parts.filter((p) => cat(p)?.kind === 'diagonal' && near(p.x, r.x) && near(p.z, r.z) && (p.dir ?? 1) === dir && near(cat(p).L, c.L) && near(cat(p).H ?? 2, c.H ?? 2));
          if (there.length >= 2) continue;
          const side: 1 | -1 = there.length && (there[0].side ?? 1) === 1 ? -1 : 1;
          cands.push({ part: { article: c.article, x: r.x, z: r.z, dir, ...(side < 0 ? { side } : {}) }, d: segDist(px, pz, [r.x, r.z, up.x, up.z]), ok: true });
        }
      break;
    }
    case 'ubl': {
      // a ledger diagonal sits on two ledgers of the same bay (not on brackets nor on the ledger of a
      // bracket built from a diagonal: no hanging standard in the bay)
      const hang = new Set(hangingStandards(d));
      const stdAt = (x: number) => standards(d).filter((s) => near(s.x, x, 0.01));
      const ledgers = d.parts.filter((p) => cat(p)?.kind === 'ledger' && near(cat(p).L, c.L));
      for (const lo of ledgers) {
        const up = ledgers.find((q) => near(q.x, lo.x) && near(q.z, lo.z + (c.H ?? 2)));
        if (!up) continue;
        if ([...stdAt(lo.x), ...stdAt(lo.x + c.L)].some((s) => hang.has(s.part.id))) continue;
        for (const dir of [1, -1] as const) {
          if (d.parts.some((p) => cat(p)?.kind === 'ubl' && near(p.x, lo.x) && near(p.z, lo.z) && (p.dir ?? 1) === dir)) continue;
          const part = { article: c.article, x: lo.x, z: lo.z, dir };
          cands.push({ part, d: segDist(px, pz, ends({ ...part, id: '' })), ok: true });
        }
      }
      break;
    }
    case 'spigot': {
      for (const p of d.parts) {
        const pc = cat(p);
        if (pc?.kind !== 'ledger') continue;
        // on the ledger at a quarter metre from its standards
        for (let s = 0.25; s < pc.L - 0.1; s += 0.25) cands.push({ part: { article: c.article, x: r3(p.x + s), z: p.z }, d: Math.hypot(px - p.x - s, pz - p.z), ok: true });
      }
      break;
    }
    case 'girder': {
      // from two rosettes 0.5 m apart (standard or connector) towards the pointer; at the other end the
      // rosettes there, else a connector set with it. The end element has its head in a standard.
      const pairs = flexPairs(d);
      const els = d.parts.filter((p) => cat(p)?.kind === 'girder');
      for (const a of pairs)
        for (const dir of [1, -1] as const) {
          const x0 = r3(dir > 0 ? a.x : a.x - c.L);
          const x1 = r3(x0 + c.L);
          const farX = dir > 0 ? x1 : x0;
          if (els.some((p) => near(p.z, a.z) && Math.min(p.x + cat(p).L, x1) - Math.max(p.x, x0) > 0.05)) continue;
          const far = pairs.find((q) => near(q.x, farX) && near(q.z, a.z));
          // a standard at the other end without the two rosettes there: the element cannot go in
          const blocked = !far && standards(d).some((s) => near(s.x, farX, 0.02) && s.z0 < a.z + FLEX_H + 0.1 && s.z1 > a.z - 0.1);
          const extra: Omit<Placed, 'id'>[] = far || blocked ? [] : [{ article: FLEX_CONN_ARTICLE, x: farX, z: a.z, auto: true }];
          let why: string | undefined = blocked ? 'flexRosettes' : undefined;
          let pdir: 1 | -1 | undefined;
          if (c.flex === 'end') {
            // the head into the standard: at the start or at the other end
            const headLeft = (dir > 0 && a.std) || (dir < 0 && !!far?.std);
            const headRight = (dir < 0 && a.std) || (dir > 0 && !!far?.std);
            if (!headLeft && !headRight) why ??= 'flexEnd';
            pdir = headLeft || !headRight ? 1 : -1;
          }
          const part: Omit<Placed, 'id'> = { article: c.article, x: x0, z: a.z, ...(pdir === -1 ? { dir: pdir } : {}), deck: newDeck(d) };
          const dd = Math.hypot(px - (x0 + x1) / 2, pz - (a.z + FLEX_H / 2)) * 0.8;
          cands.push({ part, d: dd, ok: !why, ...(why ? { why } : {}), ...(extra.length ? { extra } : {}) });
        }
      break;
    }
    case 'connector': {
      // at an end of a ULS Flex element without rosettes there
      const pairs = flexPairs(d);
      for (const p of d.parts) {
        if (cat(p)?.kind !== 'girder') continue;
        for (const x of [p.x, r3(p.x + cat(p).L)]) {
          if (pairs.some((q) => near(q.x, x) && near(q.z, p.z))) continue;
          cands.push({ part: { article: c.article, x, z: p.z }, d: Math.hypot(px - x, pz - (p.z + FLEX_H / 2)), ok: true });
        }
      }
      break;
    }
    case 'tube':
      // tubes are drawn by two points (tubePoint)
      break;
  }
  const best = cands.filter((x) => x.d <= reach).sort((a, b) => a.d - b.d)[0];
  return best ?? null;
}

/** a point of a tube: on the axis of a standard (to 5 cm), else null */
export function tubePoint(d: Design, px: number, pz: number): { x: number; z: number; std: string } | null {
  let best: { x: number; z: number; std: string; d: number } | null = null;
  for (const s of standards(d)) {
    const z = Math.min(Math.max(Math.round(pz / 0.05) * 0.05, s.z0 + 0.05), s.z1);
    const dd = Math.hypot(px - s.x, pz - z);
    if (dd < 0.4 && (!best || dd < best.d)) best = { x: s.x, z: r3(z), std: s.part.id, d: dd };
  }
  return best && { x: best.x, z: best.z, std: best.std };
}

/** the part nearest to the pointer (for selecting), within `reach` */
export function hit(d: Design, px: number, pz: number, reach = 0.15): Placed | null {
  let best: { p: Placed; d: number } | null = null;
  for (const p of d.parts) {
    let dd = segDist(px, pz, ends(p));
    // a ULS Flex element anywhere between its chords
    if (cat(p)?.kind === 'girder' && px > p.x && px < p.x + cat(p).L && pz > p.z && pz < p.z + FLEX_H + 0.05) dd = Math.min(dd, 0.6 * reach);
    if (dd <= reach && (!best || dd < best.d)) best = { p, d: dd };
  }
  return best?.p ?? null;
}

// ---------------------------------------------------------------- checks of the section

/** parts holding a standard at its rosettes or along its axis: ledgers, brackets, diagonals, tubes */
export function holders(d: Design, s: StandardInfo): string[] {
  const out: string[] = [];
  const onRos = (x: number, z: number) => near(x, s.x) && s.rosettes.some((r) => near(r, z));
  for (const p of d.parts) {
    const c = cat(p);
    if (!c || p.id === s.part.id) continue;
    const [x0, z0, x1, z1] = ends(p);
    if (c.kind === 'ledger' && (onRos(x0, z0) || onRos(x1, z1))) out.push(p.id);
    else if (c.kind === 'bracket' && onRos(x0, z0)) out.push(p.id);
    else if (c.kind === 'diagonal' && (onRos(x0, z0) || onRos(x1, z1))) out.push(p.id);
    else if (c.kind === 'tube' && [[x0, z0], [x1, z1]].some(([x, z]) => near(x, s.x) && z >= s.z0 - 0.01 && z <= s.z1 + 0.01)) out.push(p.id);
  }
  return out;
}

/**
 * standards that stand on nothing (neither on a seat nor on the ground) but hang on two or more parts:
 * the post of a bracket built from a diagonal and a ledger
 */
export function hangingStandards(d: Design): string[] {
  const st = seats(d);
  const free = (s: StandardInfo) => s.z0 > 0.001 && !st.some((q) => near(q.x, s.x, 0.02) && near(q.z, s.z0, 0.02));
  // and standards hanging under a ULS Flex connector
  const under = new Set(underConnectors(d).map((s) => s.part.id));
  return standards(d)
    .filter((s) => free(s) && (holders(d, s).length >= 2 || under.has(s.part.id)))
    .map((s) => s.part.id);
}

export interface DesignIssue {
  key: string;
  parts: string[];
  severity: 'error' | 'warning';
}

/** what the section misses before it can be calculated */
export function designIssues(d: Design): DesignIssue[] {
  const out: DesignIssue[] = [];
  const stds = standards(d);
  if (!stds.length) return [{ key: 'noStandards', parts: [], severity: 'error' }];
  const st = seats(d);
  // standards on nothing: on a support only if they stand on a jack or on the ground
  const hang = new Set(hangingStandards(d));
  const loose = stds.filter((s) => s.z0 > 0.001 && !hang.has(s.part.id) && !st.some((q) => near(q.x, s.x, 0.02) && near(q.z, s.z0, 0.02)));
  if (loose.length) out.push({ key: 'floating', parts: loose.map((s) => s.part.id), severity: 'error' });
  const decks = d.parts.filter((p) => p.deck);
  if (!decks.length) out.push({ key: 'noDecks', parts: [], severity: 'warning' });
  else if (!decks.some((p) => p.deck!.work)) out.push({ key: 'noWork', parts: [], severity: 'warning' });
  if (!d.parts.some((p) => ['diagonal', 'ubl', 'tube'].includes(cat(p)?.kind)) && !d.anchors.length) out.push({ key: 'noBracing', parts: [], severity: 'warning' });
  // ULS Flex: a girder is closed by an end element (ULS 50 Flex) in a standard at each end
  const open = flexGirders(d).filter((g) => cat(g[0]).flex !== 'end' || cat(g[g.length - 1]).flex !== 'end' || g.length < 2);
  if (open.length) out.push({ key: 'flexEnds', parts: open.flat().map((p) => p.id), severity: 'warning' });
  return out;
}

// ---------------------------------------------------------------- loads of the decks

/** working load of the deck of a part, N/m² (its own load class, else that of the settings) */
export const deckClass = (d: Design, p: Placed) => p.deck?.cls ?? d.settings.loadClass;
export const deckLoad = (d: Design, p: Placed) => (LOAD_CLASSES[deckClass(d, p)] ?? 2) * 1e3;
/**
 * Width of decks a part carries, m: each deck spans between the ledgers of two frames and puts half of
 * itself on each, so decks on both sides give half of each field, decks on one side half of one field.
 */
export const deckSpan = (p: Placed) => {
  if (!p.deck) return 0;
  const w = Math.max(p.deck.width, 0);
  return p.deck.sides === 1 ? w / 2 : (w + Math.max(p.deck.width2 ?? w, 0)) / 2;
};

/** velocity pressure of the working wind (EN 12811-1, 6.2.7.4.2), N/m², and the force coefficient */
export const WORK_WIND = 200;
const WIND_CF = 1.2;

export interface LevelLoads {
  z: number;
  /** the decked part the horizontal loads of the level act along */
  on: Placed;
  /** wind on the level in service, N: band of 0.4 m at a working level (equipment and material, EN
   * 12811-1 6.2.7.4.2), else 0.2 m (toeboard, ledger), over the field width */
  windWork: number;
  /** notional horizontal load 2.5 % of the working load, at least 0.3 kN (EN 12811-1, 6.2.3), acting
   * without wind: indoors, and outdoors on a day without wind (combinations A0) */
  notional: number;
  /** the notional load by the working parts of the level (shares of their working loads): it acts with
   * the working load of its part */
  notionalBy: { part: Placed; F: number }[];
  /** maximum wind on the level out of service, N: band of 0.2 m over the field width */
  windMax: number;
}

/**
 * Horizontal loads of the decked levels. The section stands for one field of the scaffold: the wind
 * hits the decks, toeboards and ledgers along the field width, not only the tubes of the section.
 */
export function horizontalLoads(d: Design): LevelLoads[] {
  const levels: Placed[][] = [];
  for (const p of d.parts) {
    if (deckSpan(p) <= 0) continue;
    const l = levels.find((x) => Math.abs(ends(x[0])[1] - ends(p)[1]) < 0.3);
    if (l) l.push(p);
    else levels.push([p]);
  }
  const len = (p: Placed) => Math.abs(ends(p)[2] - ends(p)[0]);
  return levels.map((ps) => {
    const b = Math.max(...ps.map(deckSpan));
    const working = ps.filter((p) => p.deck!.work);
    const Q = working.reduce((s, p) => s + deckLoad(d, p) * deckSpan(p) * len(p), 0);
    const notional = working.length ? Math.max(0.025 * Q, 300) : 0;
    const windWork = d.settings.outdoor ? WIND_CF * WORK_WIND * (working.length ? 0.4 : 0.2) * b : 0;
    return {
      z: ends(ps[0])[1],
      on: ps.reduce((a, c) => (len(c) > len(a) ? c : a)),
      windWork,
      notional,
      notionalBy: working.map((p) => ({ part: p, F: Q > 0 ? (notional * deckLoad(d, p) * deckSpan(p) * len(p)) / Q : notional / working.length })),
      windMax: d.settings.outdoor ? WIND_CF * d.settings.qMax * 0.2 * b : 0,
    };
  });
}

/** largest load class of the working decks (share of the working load out of service) */
export const maxLoadClass = (d: Design) => Math.max(0, ...d.parts.filter((p) => p.deck?.work).map((p) => deckClass(d, p))) || d.settings.loadClass;

// ---------------------------------------------------------------- the drawing for the analysis

const ROT_X = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const ROT_Y = [0, -1, 0, 1, 0, 0, 0, 0, 1];
const ROT_NX = [-1, 0, 0, 0, -1, 0, 0, 0, 1];
// ---------------------------------------------------------------- ballast

/** span of a ledger or bracket along x (smaller, larger), or null for other parts */
function carrierSpan(p: Placed): [number, number] | null {
  const k = cat(p)?.kind;
  if (k !== 'ledger' && k !== 'bracket' && k !== 'girder') return null;
  const [x0, , x1] = ends(p);
  return [Math.min(x0, x1), Math.max(x0, x1)];
}

/**
 * Place of a ballast near the pointer: on the ledger or bracket under it (the pointer on the part or up
 * to `above` over it), its middle at the pointer but the whole ballast on the part.
 */
export function ballastAt(d: Design, px: number, pz: number, w = BALLAST_W, above = 0.8, reach = 0.15): Omit<DesignBallast, 'id' | 'kg'> | null {
  let best: { p: Placed; dz: number; span: [number, number] } | null = null;
  for (const p of d.parts) {
    const span = carrierSpan(p);
    if (!span || px < span[0] - 0.02 || px > span[1] + 0.02) continue;
    const dz = pz - ends(p)[1];
    if (dz < -reach || dz > above) continue;
    if (!best || Math.abs(dz) < Math.abs(best.dz)) best = { p, dz, span };
  }
  if (!best) return null;
  return { part: best.p.id, ...fitBallast(best.span, px, w) };
}

/** a ballast of length w with its middle near x kept on the span (shorter when the span is short) */
function fitBallast([a, b]: [number, number], x: number, w: number) {
  const ww = r3(Math.min(Math.max(w, 0.05), (b - a) * 0.9));
  return { x: r3(Math.min(Math.max(x, a + ww / 2), b - ww / 2)), w: ww };
}

/** a ballast proposed by the analysis: where it lies and its weight */
export type BallastPlace = Omit<DesignBallast, 'id' | 'kg'> & {
  kg: number;
  /** the standard it is to hold down (x of its axis) */
  at: number;
  /** why: a support lifts off (uplift), the section overturns (tip) */
  why: 'uplift' | 'tip';
};

/**
 * A ballast beside a standard: on the lowest ledger or bracket ending at it (its axis at `x`), as near
 * to the standard as it fits; of two at the same level the one on the side away from `away`. `share`:
 * the part of its weight the standard gets (the ledger a single span, the bracket all of it).
 */
export function ballastBeside(d: Design, x: number, away?: number, w = BALLAST_W): (Omit<DesignBallast, 'id' | 'kg'> & { share: number }) | null {
  const c: { p: Placed; z: number; span: [number, number]; side: number }[] = [];
  for (const p of d.parts) {
    const span = carrierSpan(p);
    if (!span) continue;
    const k = cat(p).kind;
    const at = k === 'bracket' ? Math.abs(p.x - x) <= 0.05 : Math.abs(span[0] - x) <= 0.05 || Math.abs(span[1] - x) <= 0.05;
    if (!at) continue;
    c.push({ p, z: ends(p)[1], span, side: Math.sign((span[0] + span[1]) / 2 - x) });
  }
  if (!c.length) return null;
  const want = away === undefined ? 0 : Math.sign(x - away);
  c.sort((a, b) => a.z - b.z || (want ? (b.side === want ? 1 : 0) - (a.side === want ? 1 : 0) : 0) || b.span[1] - b.span[0] - (a.span[1] - a.span[0]));
  const best = c[0];
  const [a, b] = best.span;
  const near0 = Math.abs(a - x) <= Math.abs(b - x);
  const fit = fitBallast(best.span, near0 ? a : b, w);
  const L = b - a;
  const share = cat(best.p).kind === 'bracket' || L <= 1e-9 ? 1 : Math.min(Math.max(1 - Math.abs(fit.x - x) / L, 0), 1);
  return { part: best.p.id, ...fit, share };
}

/** a ballast moved or resized, still lying on its part */
export function fitBallastOn(d: Design, b: DesignBallast): DesignBallast {
  const p = d.parts.find((q) => q.id === b.part);
  const span = p && carrierSpan(p);
  return span ? { ...b, ...fitBallast(span, b.x, b.w) } : b;
}

/** height of the top of the part a ballast lies on (for the drawing) */
export const ballastBase = (d: Design, b: DesignBallast) => {
  const p = d.parts.find((q) => q.id === b.part);
  return (p ? ends(p)[1] : 0) + 0.09;
};

/**
 * Loads of the ballast: its weight in two equal parts at its quarter points (as spread over its length),
 * permanent. A ballast without weight (G min to be found) gets `kgMissing` (none: no load).
 */
export function ballastLoads(d: Design, kgMissing?: number): UserLoad[] {
  const out: UserLoad[] = [];
  for (const b of d.ballast ?? []) {
    const kg = b.kg ?? kgMissing;
    const p = d.parts.find((q) => q.id === b.part);
    const span = p && carrierSpan(p);
    if (!kg || kg <= 0 || !span) continue;
    const L = span[1] - span[0];
    [-1, 1].forEach((s, i) => {
      const at = Math.min(Math.max((b.x + (s * b.w) / 4 - span[0]) / L, 0), 1);
      out.push({ id: `${b.id}.${i + 1}`, name: `Ballast ${b.id}`, case: 'G', kind: 'point', value: (kg * GRAVITY) / 2, at, parts: [b.part] });
    });
  }
  return out;
}

/** ballast whose weight the analysis is to find (G min) */
export const ballastToFind = (d: Design) => (d.ballast ?? []).filter((b) => b.kg === undefined);

/**
 * What the ballast has to make pass: the section does not overturn — in every combination, with the
 * combinations SA of the stability in service (permanent loads γ = 0.9, the service loads where they
 * overturn), no base has to hold it down (`uplift`), none lifts off, and lifting off leaves no
 * mechanism (`unstable`). A loss of stability of the frame (no bracing) is no matter of the ballast:
 * more weight makes it worse.
 */
export const BALLAST_CHECKS = ['uplift', 'unstable'];
export const ballastHolds = (r: { checks: { check: string; eta: number }[]; bases: { lifted?: boolean }[] }) =>
  !r.checks.some((c) => BALLAST_CHECKS.includes(c.check) && c.eta > 1) && !r.bases.some((b) => b.lifted);

/**
 * Least weight (multiple of `step`) for which `ok` holds, searched by doubling and halving: 0 when no
 * ballast is needed, null when even `max` is not enough.
 */
export async function leastBallast(ok: (kg: number) => Promise<boolean>, step = BALLAST_STEP, start = 250, max = 51200): Promise<number | null> {
  if (await ok(0)) return 0;
  let lo = 0;
  let hi = start;
  while (!(await ok(hi))) {
    lo = hi;
    hi *= 2;
    if (hi > max) return null;
  }
  while (hi - lo > step) {
    const mid = Math.ceil((lo + hi) / 2 / step) * step;
    if (mid >= hi) break;
    if (await ok(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** what of an analysis the ballast search reads */
export interface BallastRun {
  checks: { check: string; eta: number; part: string }[];
  bases: { part: string; Vmax: number; lifted?: boolean }[];
}

/**
 * Where ballast holds the section down in the frame analysis, and how much: ballast is put beside each
 * support that lifts off (or would have to be held down), the least weight on each is searched as G min
 * (the same on each); supports that lift with that ballast still get one too (up to three rounds).
 * null: no ledger or bracket there, or no weight up to the limit holds it.
 */
export async function planBallast(d: Design, r: BallastRun, solve: (d: Design, kg: number) => Promise<BallastRun>): Promise<BallastPlace[] | null> {
  const xOf = (id: string) => d.parts.find((p) => p.id === id)?.x;
  const lifting = (q: BallastRun) => {
    const ids = new Set([...q.bases.filter((b) => b.lifted).map((b) => b.part), ...q.checks.filter((c) => c.check === 'uplift' && c.eta > 1 && q.bases.some((b) => b.part === c.part)).map((c) => c.part)]);
    return [...ids].map(xOf).filter((x): x is number => x !== undefined);
  };
  const heavy = r.bases.reduce<BallastRun['bases'][number] | undefined>((a, b) => (!a || b.Vmax > a.Vmax ? b : a), undefined);
  const away = heavy ? xOf(heavy.part) : undefined;
  const at: number[] = [];
  const addAt = (xs: number[]) => {
    let n = 0;
    for (const x of xs)
      if (!at.some((q) => Math.abs(q - x) < 0.02)) {
        at.push(x);
        n++;
      }
    return n;
  };
  if (!addAt(lifting(r))) return null;
  for (let round = 0; round < 3; round++) {
    const places = at.map((x) => ({ x, p: ballastBeside(d, x, away) })).filter((q) => q.p);
    if (!places.length) return null;
    const d2: Design = { ...d, ballast: [...(d.ballast ?? []), ...places.map((q, i) => ({ id: `plan${i + 1}`, part: q.p!.part, x: q.p!.x, w: q.p!.w }))] };
    const kg = await leastBallast(async (k) => ballastHolds(await solve(d2, k)));
    if (kg !== null) return kg > 0 ? places.map((q) => ({ part: q.p!.part, x: q.p!.x, w: q.p!.w, kg, at: q.x, why: 'uplift' as const })) : [];
    if (!addAt(lifting(await solve(d2, 51200)))) return null;
  }
  return null;
}

// ---------------------------------------------------------------- point loads

/** kinds of parts a point load can be set on */
const LOAD_KINDS = ['ledger', 'bracket', 'girder', 'standard', 'base', 'tube'];

/** axis of a part carrying a point load in a stable order (smaller x, then z first, as the analysis) */
function loadAxis(p: Placed): [number, number, number, number] | null {
  if (!LOAD_KINDS.includes(cat(p)?.kind)) return null;
  const [x0, z0, x1, z1] = ends(p);
  return x0 < x1 - 1e-6 || (Math.abs(x0 - x1) <= 1e-6 && z0 <= z1) ? [x0, z0, x1, z1] : [x1, z1, x0, z0];
}

/** the point of the axis at the distance a from its start (5 cm steps when snapped) */
function onAxis([ax, az, bx, bz]: [number, number, number, number], a: number) {
  const L = Math.hypot(bx - ax, bz - az) || 1;
  const t = Math.min(Math.max(a / L, 0), 1);
  return { x: r3(ax + t * (bx - ax)), z: r3(az + t * (bz - az)) };
}

/** distance of a point load from the start of its part (left end; lower end of a vertical part), m */
export function loadPos(d: Design, l: Pick<DesignLoad, 'part' | 'x' | 'z'>): number {
  const p = d.parts.find((q) => q.id === l.part);
  const ax = p && loadAxis(p);
  if (!ax) return 0;
  const L = Math.hypot(ax[2] - ax[0], ax[3] - ax[1]) || 1;
  return r3(Math.min(Math.max(((l.x - ax[0]) * (ax[2] - ax[0]) + (l.z - ax[1]) * (ax[3] - ax[1])) / L, 0), L));
}

/** length of the part of a point load (its axis), m */
export function loadPartLength(d: Design, l: Pick<DesignLoad, 'part'>): number {
  const p = d.parts.find((q) => q.id === l.part);
  const ax = p && loadAxis(p);
  return ax ? r3(Math.hypot(ax[2] - ax[0], ax[3] - ax[1])) : 0;
}

/** a point load moved to the distance a from the start of its part (kept on the part) */
export function loadMoved(d: Design, l: DesignLoad, a: number): DesignLoad {
  const p = d.parts.find((q) => q.id === l.part);
  const ax = p && loadAxis(p);
  return ax ? { ...l, ...onAxis(ax, a) } : l;
}

/**
 * Place of a point load near the pointer: on the nearest ledger, bracket, girder, standard or tube
 * within `reach`, at the point of its axis nearest to the pointer (in steps of 5 cm along it).
 */
export function loadAt(d: Design, px: number, pz: number, reach = 0.25): { part: string; x: number; z: number } | null {
  let best: { p: Placed; ax: [number, number, number, number]; d: number } | null = null;
  for (const p of d.parts) {
    const ax = loadAxis(p);
    if (!ax) continue;
    const dd = segDist(px, pz, ax);
    // a girder is drawn with its height: the pointer anywhere on it
    const dg = cat(p).kind === 'girder' && pz <= ax[1] + 0.05 && pz >= ax[1] - FLEX_H - 0.05 && px >= Math.min(ax[0], ax[2]) && px <= Math.max(ax[0], ax[2]) ? 0.01 : dd;
    if (dg <= reach && (!best || dg < best.d)) best = { p, ax, d: dg };
  }
  if (!best) return null;
  const [ax, az, bx, bz] = best.ax;
  const L = Math.hypot(bx - ax, bz - az) || 1;
  const a = ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / L;
  return { part: best.p.id, ...onAxis(best.ax, Math.round(a / 0.05) * 0.05) };
}

/** share of a standard's length (with its spigot) at the height z, as the analysis takes it (anchors, loads) */
function standardAt(s: StandardInfo, z: number): number {
  const len = s.z1 - s.z0 + (s.spigot && cat(s.part).kind === 'standard' ? SPIGOT : 0);
  const base = cat(s.part).kind === 'base' ? UVB_H : len;
  return Math.min(Math.max((z - s.z0) / base, 0), 1);
}

/** the point loads for the analysis: at their share of the part's length */
export function pointLoads(d: Design): UserLoad[] {
  const out: UserLoad[] = [];
  const stds = new Map(standards(d).map((s) => [s.part.id, s]));
  for (const l of d.loads ?? []) {
    const p = d.parts.find((q) => q.id === l.part);
    const ax = p && loadAxis(p);
    if (!p || !ax || !l.F) continue;
    const s = stds.get(p.id);
    const L = Math.hypot(ax[2] - ax[0], ax[3] - ax[1]) || 1;
    const at = s ? standardAt(s, l.z) : Math.min(Math.max(loadPos(d, l) / L, 0), 1);
    out.push({ id: l.id, name: l.id, case: l.case, kind: 'point', value: l.F, at, parts: [l.part], ...(l.dir === 'x' ? { dir: 'x' as const } : {}) });
  }
  return out;
}

const mat = (R: number[], t: V3) => [R[0], R[1], R[2], t[0], R[3], R[4], R[5], t[1], R[6], R[7], R[8], t[2]];

export interface DesignDoc {
  doc: ScaffoldDoc;
  loads: UserLoad[];
  fixings: UserFixing[];
  /** standards hanging on their ledgers and diagonals (no support under them), the posts of the ULS
   * Flex connectors */
  hanging: string[];
  /** standards bolted at their bottom (posts of connectors with a standard hanging under them) */
  bolted: string[];
}

/** ULS Flex: the joint of two elements at a standard, as a connector without weight for the analysis */
const FLEX_AT_STANDARD = { article: 'ULSFLEX-STD', name: 'ULS Flex Knoten am Stiel', desc: 'ULS Flex Verbinder am Stiel' };
/** the tube of a connector with standards on it or under it, as a standard (part of their column) */
const FLEX_POST = { article: 'ULSFLEX-POST', name: 'Stiel im Verbinder', desc: 'Vertikalstiel im Verbinder' };

/**
 * The section as a drawing of PERI CAD (parts with their system geometry) with the loads of its decks
 * (line loads on the ledgers and brackets: self weight and working load times the field width) and
 * its anchors (fixings in x), the ballast with its weight (`kgMissing`: the weight tried for a ballast
 * without one). The analysis holds it out of its plane (ModelOptions.plane).
 */
export function designDoc(d: Design, kgMissing?: number): DesignDoc {
  const parts: ScaffoldPart[] = [];
  const geom: Record<string, PartGeom> = {};
  const add = (id: string, c: { article: string; name: string; desc: string }, m: number[], g?: PartGeom) => {
    parts.push({ id, article: c.article, name: c.name, desc: c.desc, layer: 'DESIGN', m, ...(g ? { geom: g } : {}) });
  };
  for (const p of d.parts) {
    const c = cat(p);
    if (!c) continue;
    if (c.kind !== 'tube') geom[c.article] ??= partGeom(c);
    switch (c.kind) {
      case 'standard':
      case 'base':
        add(p.id, c, mat(ROT_Y, [p.x + 0.08, -0.08, p.z]));
        break;
      case 'jack':
        // its own spindle length: the extension decides where the standard on it begins
        add(p.id, c, mat(ROT_X, [p.x - 0.075, -0.075, p.z]), partGeom(c, Math.max(c.L, (p.ext ?? 0.2) + 0.2)));
        break;
      case 'ledger':
        add(p.id, c, mat(ROT_X, [p.x + HEAD.ledger, -0.015, p.z]));
        break;
      case 'bracket':
        add(p.id, c, (p.dir ?? 1) > 0 ? mat(ROT_X, [p.x, -0.015, p.z]) : mat(ROT_NX, [p.x, 0.015, p.z]));
        break;
      case 'diagonal':
        {
          // in front of the plane of the standards (+y) or behind it (−y): the side of the rosette
          const y = (p.side ?? 1) > 0 ? 0.05 : -0.05;
          add(p.id, c, (p.dir ?? 1) > 0 ? mat(ROT_X, [p.x + HEAD.ubk, y - 0.05, p.z]) : mat(ROT_NX, [p.x - HEAD.ubk, y + 0.05, p.z]));
        }
        break;
      case 'ubl':
        add(p.id, c, (p.dir ?? 1) > 0 ? mat(ROT_X, [p.x + HEAD.ubl, 0, p.z + UBL_DZ]) : mat(ROT_NX, [p.x + c.L - HEAD.ubl, 0, p.z + UBL_DZ]));
        break;
      case 'spigot':
        add(p.id, c, mat(ROT_X, [p.x, 0, p.z]));
        break;
      case 'clamp':
        add(p.id, c, mat(ROT_X, [p.x, 0, p.z]));
        break;
      case 'girder':
        // the end element with its head at the right: mirrored
        add(p.id, c, (p.dir ?? 1) > 0 ? mat(ROT_X, [p.x, 0, p.z]) : mat(ROT_NX, [p.x + c.L, 0, p.z]));
        break;
      case 'connector':
        add(p.id, c, mat(ROT_X, [p.x, 0, p.z + FLEX_CONN.bottom]));
        break;
      case 'tube': {
        const x2 = p.x2 ?? p.x;
        const z2 = p.z2 ?? p.z;
        // beside the standards; its couplers at both ends
        const L = Math.hypot(x2 - p.x, z2 - p.z);
        if (L < 0.05) break;
        const cs = (x2 - p.x) / L;
        const sn = (z2 - p.z) / L;
        const t = tubeArticle(L);
        add(p.id, { article: t.article, name: t.name, desc: t.name }, mat([cs, 0, -sn, 0, 1, 0, sn, 0, cs], [p.x, 0.06, p.z]), partGeom(c, L));
        add(`${p.id}.c1`, COUPLER, mat(ROT_X, [p.x, 0.06, p.z]));
        add(`${p.id}.c2`, COUPLER, mat(ROT_X, [x2, 0.06, z2]));
        break;
      }
    }
  }
  geom[COUPLER.article] ??= { lines: [], rosettes: [] };
  // ULS Flex: elements joined at a standard (no connector there) — the standard is the connector; the
  // analysis takes the element lengths from the connectors: one without weight on its axis
  const conns = connectors(d);
  const connCat = byArticle.get(FLEX_CONN_ARTICLE)!;
  const joints = new Map<string, { x: number; z: number }>();
  const pairs = flexPairs(d);
  for (const p of d.parts) {
    const c = cat(p);
    if (c?.kind !== 'girder') continue;
    const xs = c.flex === 'end' ? [(p.dir ?? 1) > 0 ? p.x + c.L : p.x] : [p.x, p.x + c.L];
    for (const x of xs) if (!conns.some((k) => near(k.x, x) && near(k.z, p.z)) && pairs.some((q) => q.std && near(q.x, x) && near(q.z, p.z))) joints.set(`${r3(x)}|${r3(p.z)}`, { x: r3(x), z: p.z });
  }
  [...joints.values()].forEach((j, k) => add(`ULS${k + 1}`, FLEX_AT_STANDARD, mat(ROT_X, [j.x, 0, j.z + FLEX_CONN.bottom]), partGeom(connCat)));
  // a connector with standards on it or under it: they go on through its tube (a post in the column of
  // the standards); one hanging under it is bolted to it
  const stds = standards(d);
  const bolted: string[] = [];
  const posts: string[] = [];
  for (const k of conns) {
    const on = stds.some((s) => near(s.x, k.x, 0.02) && near(s.z0, k.part.z + FLEX_CONN.seat, 0.02));
    const under = stds.some((s) => near(s.x, k.x, 0.02) && near(s.z1, k.bottom, 0.02));
    if (!on && !under) continue;
    const id = `${k.part.id}.post`;
    add(id, FLEX_POST, mat(ROT_X, [k.x, 0, k.bottom]), { lines: [[[0, 0, 0], [0, 0, FLEX_CONN.seat - FLEX_CONN.bottom]]], rosettes: [] });
    posts.push(id);
    if (under) bolted.push(id);
  }
  // decks: self weight on all, working load of their class where it works (line loads along the
  // ledger / bracket)
  const loads: UserLoad[] = [];
  for (const p of d.parts) {
    const w = deckSpan(p);
    if (!p.deck || w <= 0) continue;
    loads.push({ id: `${p.id}.g`, name: `G ${p.id}`, case: 'G', kind: 'line', value: d.settings.g * w, at: 0.5, parts: [p.id], decks: true });
    if (p.deck.work) loads.push({ id: `${p.id}.q`, name: `Q ${p.id}`, case: 'Q', kind: 'line', value: deckLoad(d, p) * w, at: 0.5, parts: [p.id], decks: true });
  }
  // ballast: its weight (or the one tried for G min)
  loads.push(...ballastLoads(d, kgMissing));
  // point loads set by hand
  loads.push(...pointLoads(d));
  // horizontal loads of each decked level, in the direction of each combination, along its longest
  // decked part
  for (const lv of horizontalLoads(d)) {
    const L = Math.max(Math.abs(ends(lv.on)[2] - ends(lv.on)[0]), 0.1);
    const put = (key: string, cs: 'G' | 'Q', when: 'wind' | 'calm' | 'rest', F: number, on = lv.on, len = L) => {
      if (F > 0) loads.push({ id: `${on.id}.${key}`, name: `${key} ${on.id}`, case: cs, kind: 'line', value: F / len, at: 0.5, parts: [on.id], dir: 'x', when });
    };
    put('wind', 'G', 'wind', lv.windWork);
    // the notional load along each working part: it goes with the working load of that part
    for (const h of lv.notionalBy) put('H', 'Q', 'calm', h.F, h.part, Math.max(Math.abs(ends(h.part)[2] - ends(h.part)[0]), 0.1));
    put('windMax', 'G', 'rest', lv.windMax);
  }
  const stdById = new Map(standards(d).map((s) => [s.part.id, s]));
  const fixings: UserFixing[] = [];
  for (const a of d.anchors) {
    const s = stdById.get(a.part);
    if (!s) continue;
    // horizontal or vertical: held in that axis (both ways); inclined: a tie in its direction
    const ang = anchorAngle(d, a);
    const axis = ang % 180 === 0 ? (['x'] as const) : ang % 180 === 90 ? (['z'] as const) : null;
    const rad = (ang * Math.PI) / 180;
    fixings.push({
      id: a.id,
      name: a.id,
      parts: [a.part],
      at: standardAt(s, a.z),
      dirs: axis ? [...axis] : [],
      ...(axis ? {} : { vec: [Math.cos(rad), 0, Math.sin(rad)] as [number, number, number] }),
      ...(a.limit ? { limit: a.limit } : {}),
    });
  }
  return { doc: { fileName: d.name || 'design', parts, geom }, loads, fixings, hanging: [...hangingStandards(d), ...posts], bolted };
}

/** the lines of the parts in the side view (x, z), from the same geometry as the drawing for the analysis */
export function sideLines(doc: ScaffoldDoc): Map<string, [number, number, number, number][]> {
  const out = new Map<string, [number, number, number, number][]>();
  for (const p of doc.parts) {
    const g = p.geom ?? doc.geom[p.article];
    if (!g) continue;
    const m = p.m;
    const X = (v: V3) => m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3];
    const Z = (v: V3) => m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11];
    // couplers belong to their tube
    const id = p.id.replace(/\.c\d$/, '');
    const list = out.get(id) ?? [];
    for (const [a, b] of g.lines) list.push([X(a), Z(a), X(b), Z(b)]);
    out.set(id, list);
  }
  return out;
}

/** example: section of a facade scaffold, two standards 0.75 m apart, 4 m, bracket inside, two anchors */
export function exampleDesign(): Design {
  const d = emptyDesign();
  d.name = 'Fassadengerüst 0,75 m';
  let n = 0;
  const place = (name: string, px: number, pz: number) => {
    const c = snap(d, CATALOG.find((x) => x.name === name)!, px, pz);
    if (c) d.parts.push({ id: `D${++n}`, ...c.part });
  };
  for (const x of [0, 0.75]) {
    place('UJB 38-50/30', x, 0);
    place('UVB 25', x, 0.3);
    place('UVR-2 200', x, 1.4);
    place('UVR-2 200', x, 3.4);
  }
  const levels = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
  const l2 = levels.find((v) => v > 1.9)!;
  const l4 = levels.find((v) => v > 3.9)!;
  for (const z of [levels[0], l2, l4]) place('UH-2 75', 0.375, z);
  for (const p of d.parts) if (p.deck && p.z > 1) p.deck.work = p.z === l4;
  place('UCM 50 mit Zapfen', -0.25, l2);
  place('UCM 50 mit Zapfen', -0.25, l4);
  const inner = d.parts.filter((p) => p.x === 0 && p.article === '132234');
  d.anchors.push({ id: 'A1', part: inner.find((p) => p.z < 2)!.id, z: l2 });
  d.anchors.push({ id: 'A2', part: inner.find((p) => p.z > 2)!.id, z: l4 });
  return d;
}

/** parts list of the section: article, name, count, weight */
export function designBom(d: Design): { article: string; name: string; count: number; kg?: number }[] {
  const rows = new Map<string, { article: string; name: string; count: number; kg?: number }>();
  const put = (article: string, name: string, kg?: number, n = 1) => {
    const r = rows.get(article) ?? { article, name, count: 0, kg };
    r.count += n;
    rows.set(article, r);
  };
  for (const p of d.parts) {
    const c = cat(p);
    if (!c) continue;
    if (c.kind === 'tube') {
      const L = Math.hypot((p.x2 ?? p.x) - p.x, (p.z2 ?? p.z) - p.z);
      const t = tubeArticle(L);
      put(t.article, t.name, 3.55 * Math.max(L, 0.1));
      put(COUPLER.article, COUPLER.desc, 1.12, 2);
    } else put(c.article, c.desc, c.kg);
  }
  return [...rows.values()].sort((a, b) => a.article.localeCompare(b.article));
}

export { CATALOG };
