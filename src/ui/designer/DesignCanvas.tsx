import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { byArticle, FLEX_H } from '../../designer/catalog';
import { anchorAngle, ballastAt, ballastBase, cat, connectors, deckClass, designDoc, ends, hit, LOAD_F, loadAt, rosettes, seats, sideLines, snap, standards, tubePoint, type Candidate, type BallastPlace, type Design, type DesignBallast, type DesignLoad, type Placed } from '../../designer/design';
import { useDesigner } from '../../designer/store';
import { useFmt } from '../hooks';
import { DESIGN_COLOR } from './PartIcon';

/** the tool of the canvas: select, a catalogue part (article), a tube on couplers, an anchor, a ballast, a point load */
export type Tool = { kind: 'select' } | { kind: 'part'; article: string } | { kind: 'tube' } | { kind: 'anchor' } | { kind: 'ballast' } | { kind: 'load' } | { kind: 'paste' };

/** height of a ballast as drawn, m */
const BALLAST_H = 0.45;
const BALLAST_COLOR = '#a16207';
const LOAD_COLOR = '#ea580c';
/** length of the arrow of a point load as drawn, px */
const LOAD_PX = 40;

/** point load: an arrow onto its point (downwards, upwards; horizontal: both ways, the direction of the
 * wind), its force */
function LoadMark({ id, x, y, dir, up, on, ghost, label }: { id: string; x: number; y: number; dir: 'z' | 'x'; up?: boolean; on?: boolean; ghost?: boolean; label: string }) {
  const color = ghost ? '#16a34a' : on ? '#d946ef' : LOAD_COLOR;
  const L = LOAD_PX;
  const head = (tx: number, ty: number, ux: number, uy: number) => `M ${tx - ux * 7 - uy * 4} ${ty - uy * 7 + ux * 4} L ${tx} ${ty} L ${tx - ux * 7 + uy * 4} ${ty - uy * 7 - ux * 4}`;
  return (
    <g data-testid={ghost ? 'designer-load-ghost' : `designer-load-${id}`} opacity={ghost ? 0.8 : 1}>
      {dir === 'x' ? (
        <>
          <line x1={x - L} y1={y} x2={x - 2} y2={y} stroke={color} strokeWidth={2.2} strokeDasharray={ghost ? '5 3' : undefined} />
          <path d={head(x - 2, y, 1, 0)} fill="none" stroke={color} strokeWidth={2.2} />
          <path d={head(x - L, y, -1, 0)} fill="none" stroke={color} strokeWidth={2.2} />
        </>
      ) : (
        <>
          <line x1={x} y1={y - L} x2={x} y2={y - 2} stroke={color} strokeWidth={2.2} strokeDasharray={ghost ? '5 3' : undefined} />
          {up ? <path d={head(x, y - L, 0, -1)} fill="none" stroke={color} strokeWidth={2.2} /> : <path d={head(x, y - 2, 0, 1)} fill="none" stroke={color} strokeWidth={2.2} />}
        </>
      )}
      <circle cx={x} cy={y} r={2.5} fill={color} />
      <text x={dir === 'x' ? x - L / 2 : x + 6} y={dir === 'x' ? y - 6 : y - L + 8} textAnchor={dir === 'x' ? 'middle' : 'start'} className="text-[10px] font-semibold" fill={color} stroke="#fff" strokeWidth={2.5} paintOrder="stroke" data-testid={ghost ? undefined : `designer-load-label-${id}`}>
        {label}
      </text>
    </g>
  );
}

/** side of the wall from the point of the anchor to the pointer: left (180°) or right (0°) */
const angleTo = (p: { x: number; z: number }, x: number) => (x < p.x ? 180 : 0);

/** anchor: a tie from the standard in its direction to the building (hatched) */
function AnchorMark({ id, x, y, angle, on, ghost, force }: { id: string; x: number; y: number; angle: number; on?: boolean; ghost?: boolean; force?: string }) {
  const r = (angle * Math.PI) / 180;
  const ux = Math.cos(r);
  const uy = -Math.sin(r);
  const L = 28;
  const ex = x + ux * L;
  const ey = y + uy * L;
  // the wall across the tie, hatched on the far side
  const px = -uy;
  const py = ux;
  const color = ghost ? '#16a34a' : '#e11d48';
  return (
    <g data-testid={ghost ? 'designer-anchor-ghost' : `designer-anchor-${id}`} data-angle={angle} opacity={ghost ? 0.8 : 1}>
      {on && <line x1={x} y1={y} x2={ex} y2={ey} stroke="#d946ef" strokeWidth={8} strokeOpacity={0.3} />}
      <line x1={x} y1={y} x2={ex} y2={ey} stroke={color} strokeWidth={2.5} strokeDasharray={ghost ? '5 3' : undefined} />
      <circle cx={x} cy={y} r={3} fill={color} />
      <line x1={ex - px * 10} y1={ey - py * 10} x2={ex + px * 10} y2={ey + py * 10} stroke={color} strokeWidth={2.5} />
      {[-7, 0, 7].map((o) => (
        <line key={o} x1={ex + px * o} y1={ey + py * o} x2={ex + px * o + ux * 6 - px * 4} y2={ey + py * o + uy * 6 - py * 4} stroke={color} strokeWidth={1} />
      ))}
      {id && (
        <text x={ex + ux * 12} y={ey + uy * 12 + 3} textAnchor={ux < -0.3 ? 'end' : ux > 0.3 ? 'start' : 'middle'} className="text-[10px] font-semibold" fill={color}>
          {id}
        </text>
      )}
      {force && (
        <text x={ex + ux * 12} y={ey + uy * 12 + 15} textAnchor={ux < -0.3 ? 'end' : ux > 0.3 ? 'start' : 'middle'} className="text-[10px]" fill={color} data-testid={`designer-anchor-force-${id}`}>
          {force}
        </text>
      )}
    </g>
  );
}

/** bottom chord, posts and diagonals of a reinforced ledger UHV (side view; chord axes 11 cm apart) */
const uhvLines = (x: number, z: number, L: number): [number, number, number, number][] => {
  const zt = z + 0.03;
  const zb = zt - 0.11;
  const a = x + 0.2;
  const b = x + L - 0.2;
  const m = x + L / 2;
  return [
    [a, zb, b, zb],
    [a, zb, a - 0.08, zt],
    [b, zb, b + 0.08, zt],
    [m, zb, m, zt],
    [a, zb, (a + m) / 2, zt],
    [(a + m) / 2, zt, m, zb],
    [m, zb, (b + m) / 2, zt],
    [(b + m) / 2, zt, b, zb],
  ];
};

const etaColor = (eta: number) => (eta > 1 ? '#dc2626' : eta > 0.7 ? '#f59e0b' : '#16a34a');

interface View {
  /** world point at the centre of the canvas and pixels per metre */
  cx: number;
  cz: number;
  s: number;
}

/** the whole section in view; `bottom`: pixels kept free under the ground (reactions, the hint) */
function fit(d: Design, w: number, h: number, bottom = 0): View {
  const pts = d.parts.flatMap((p) => {
    const e = ends(p);
    return [
      [e[0], e[1]],
      [e[2], e[3]],
    ];
  });
  if (!pts.length) return { cx: 1, cz: 2, s: Math.min(w / 4, h / 5) };
  const xs = pts.map((p) => p[0]);
  const zs = [...pts.map((p) => p[1]), 0];
  const x0 = Math.min(...xs) - 1;
  const x1 = Math.max(...xs) + 1;
  const z1 = Math.max(...zs) + 0.8;
  let z0 = Math.min(...zs) - 0.4;
  let sc = Math.min(w / (x1 - x0), h / (z1 - z0), 400);
  if (bottom > 0) {
    z0 = Math.min(...zs) - Math.max(0.4, (bottom + 30) / sc);
    sc = Math.min(w / (x1 - x0), h / (z1 - z0), 400);
  }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, s: sc };
}

/**
 * Side view of the section: grid and ground, the parts from their system geometry, decks with their
 * field width and working load, anchors and supports; the part of the tool follows the pointer,
 * snapped (green) or not placeable (red). With a result: the parts coloured by their utilisation.
 */
export function DesignCanvas({
  tool,
  setTool,
  selected,
  setSelected,
  eta,
  points = [],
  reactions = [],
  anchorForces,
  shear = [],
  unstable = [],
  gmin,
  suggested,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: string[];
  setSelected: (ids: string[]) => void;
  eta: Map<string, number> | null;
  /** checks at a point: nodes of the rosettes and joints of the standards */
  points?: { x: number; z: number; eta: number; check: string; part: string; node: number }[];
  /** reactions of the supports (largest V, smallest V, largest H), N, at the base of a part */
  reactions?: { part: string; Vmax: number; Vmin: number; H?: number; lifted?: boolean }[];
  /** largest force of each anchor, N */
  anchorForces?: Map<string, number>;
  /** shear force of the members at their ends, N (side view: x, z of the ends) */
  shear?: { member: number; part: string; kind: string; a: number[]; b: number[]; V0: number; V1: number; combo: string }[];
  /** parts of the mode in which the section loses its stability */
  unstable?: string[];
  /** least weight found for the ballast without a weight, kg (null: none holds; undefined: not calculated) */
  gmin?: number | null;
  /** ballast the analysis proposes: drawn as ghosts with their weight */
  suggested?: BallastPlace[];
}) {
  const fmt = useFmt();
  const dz = useDesigner();
  const d = dz.design;
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [view, setView] = useState<View | null>(null);
  const [ptr, setPtr] = useState<{ x: number; z: number } | null>(null);
  const [tubeStart, setTubeStart] = useState<{ x: number; z: number } | null>(null);
  /** anchor being set: its point on the standard (the second click gives its direction) */
  const [anchorStart, setAnchorStart] = useState<{ x: number; z: number; std: string } | null>(null);
  const drag = useRef<{ x: number; y: number; v: View; moved: boolean; pan: boolean } | null>(null);
  /** rubber band of the selection (screen pixels) */
  const [band, setBand] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const v = view ?? fit(d, size.w, size.h, reactions.length ? 70 : 0);
  const X = (x: number) => size.w / 2 + (x - v.cx) * v.s;
  const Y = (z: number) => size.h / 2 - (z - v.cz) * v.s;
  const toWorld = (px: number, py: number) => ({ x: v.cx + (px - size.w / 2) / v.s, z: v.cz - (py - size.h / 2) / v.s });

  const { lines, stds, ros } = useMemo(() => ({ lines: sideLines(designDoc(d).doc), stds: standards(d), ros: rosettes(d) }), [d]);
  const part = tool.kind === 'part' ? byArticle.get(tool.article) : undefined;
  const reach = Math.max(0.6, 30 / v.s);
  const ledgerFree = !!dz.view.ledgerFree;
  const snapOpts = useMemo(() => ({ ledgerFree }), [ledgerFree]);
  const cand: Candidate | null = useMemo(() => (part && ptr ? snap(d, part, ptr.x, ptr.z, reach, snapOpts) : null), [d, part, ptr, reach, snapOpts]);
  const ghost = useMemo(() => {
    if (!cand) return [];
    const g: Design = { ...d, parts: [{ ...cand.part, id: '_ghost' }, ...(cand.extra ?? []).map((p) => ({ ...p, id: '_ghost' }))], anchors: [] };
    return sideLines(designDoc(g).doc).get('_ghost') ?? [];
  }, [cand, d]);
  const tp = (tool.kind === 'tube' || tool.kind === 'anchor') && ptr ? tubePoint(d, ptr.x, ptr.z) : null;
  const ballastGhost = tool.kind === 'ballast' && ptr ? ballastAt(d, ptr.x, ptr.z) : null;
  const loadReach = Math.max(0.12, 14 / v.s);
  const loadGhost = tool.kind === 'load' && ptr ? loadAt(d, ptr.x, ptr.z, loadReach) : null;
  /** the point load under a point (its arrow as drawn) */
  const loadHit = (x: number, z: number) => {
    const r = Math.max(0.05, 6 / v.s);
    const L = LOAD_PX / v.s;
    return (d.loads ?? []).find((l) => (l.dir === 'x' ? Math.abs(z - l.z) <= r && x >= l.x - L - r && x <= l.x + r : Math.abs(x - l.x) <= r && z >= l.z - r && z <= l.z + L + r));
  };
  /** the ballast under a point (its block as drawn) */
  const ballastHit = (x: number, z: number) =>
    (d.ballast ?? []).find((b) => {
      const z0 = ballastBase(d, b);
      return Math.abs(x - b.x) <= b.w / 2 && z >= z0 && z <= z0 + BALLAST_H;
    });
  // pasting: the copied group by its lower left corner at the pointer, 0.25 m across and 0.5 m up (the
  // rosettes stay on the grid of the others)
  const clip = dz.clipboard;
  const pasteAt = useMemo(() => {
    if (tool.kind !== 'paste' || !clip || !ptr) return null;
    const x0 = Math.min(...clip.parts.flatMap((p) => [ends(p)[0], ends(p)[2]]));
    const z0 = Math.min(...clip.parts.flatMap((p) => [ends(p)[1], ends(p)[3]]));
    return { dx: Math.round((ptr.x - x0) / 0.25) * 0.25, dz: Math.round((ptr.z - z0) / 0.5) * 0.5, x0, z0 };
  }, [tool.kind, clip, ptr]);
  const pasteGhost = useMemo(() => {
    if (!pasteAt || !clip) return [];
    const parts = clip.parts.map((p) => ({ ...p, id: `_p${p.id}`, x: p.x + pasteAt.dx, z: p.z + pasteAt.dz, ...(p.x2 !== undefined ? { x2: p.x2 + pasteAt.dx, z2: (p.z2 ?? p.z) + pasteAt.dz } : {}) }));
    return [...sideLines(designDoc({ ...d, parts, anchors: [] }).doc).values()].flat();
  }, [pasteAt, clip, d]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, select, textarea')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selected.length) {
        e.preventDefault();
        dz.copy(selected);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && dz.clipboard) {
        e.preventDefault();
        setTool({ kind: 'paste' });
        return;
      }
      if (e.key === 'Escape') {
        setTubeStart(null);
        setAnchorStart(null);
        setTool({ kind: 'select' });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.length) {
        e.preventDefault();
        dz.removeParts(selected);
        setSelected([]);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        dz.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        dz.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, dz, setSelected, setTool]);

  // zoom with the wheel at the pointer; the listener is not passive, so the page does not scroll
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    e.preventDefault();
    const { px, py } = local(e);
    const w = toWorld(px, py);
    const s = Math.min(Math.max(v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 20), 1500);
    setView({ s, cx: w.x - (px - size.w / 2) / s, cz: w.z + (py - size.h / 2) / s });
  };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { px: e.clientX - r.left, py: e.clientY - r.top };
  };
  const click = (x: number, z: number, add: boolean) => {
    if (tool.kind === 'part') {
      // the snap at the point of the click (not the one drawn: the pointer may not have been redrawn yet)
      const c = part ? snap(d, part, x, z, reach, snapOpts) : null;
      if (!c?.ok) return;
      const [id] = c.extra?.length ? dz.addParts([c.part, ...c.extra]) : [dz.addPart(c.part)];
      setSelected([id]);
    } else if (tool.kind === 'tube') {
      const q = tubePoint(d, x, z);
      if (!q) return;
      if (!tubeStart) setTubeStart({ x: q.x, z: q.z });
      else if (Math.hypot(q.x - tubeStart.x, q.z - tubeStart.z) > 0.2) {
        const id = dz.addPart({ article: '026415', x: tubeStart.x, z: tubeStart.z, x2: q.x, z2: q.z });
        setSelected([id]);
        setTubeStart(null);
      }
    } else if (tool.kind === 'paste') {
      if (!pasteAt) return;
      setSelected(dz.paste(pasteAt.dx, pasteAt.dz));
    } else if (tool.kind === 'ballast') {
      const b = ballastAt(d, x, z);
      if (b) setSelected([dz.addBallast(b)]);
    } else if (tool.kind === 'load') {
      const l = loadAt(d, x, z, loadReach);
      if (l) setSelected([dz.addLoad({ ...l, F: LOAD_F, case: 'Q' })]);
    } else if (tool.kind === 'anchor') {
      if (!anchorStart) {
        const q = tubePoint(d, x, z);
        if (q) setAnchorStart(q);
      } else {
        dz.addAnchor({ part: anchorStart.std, z: anchorStart.z, angle: angleTo(anchorStart, x) });
        setAnchorStart(null);
      }
    } else {
      // an anchor (its tie towards the wall) before the parts under it
      const reachA = Math.max(0.1, 10 / v.s);
      const an = d.anchors.find((a) => {
        const s = stds.find((q) => q.part.id === a.part);
        if (!s) return false;
        const dir = anchorAngle(d, a) === 180 ? -1 : 1;
        const tx = s.x + (dir * 28) / v.s;
        return z >= a.z - reachA && z <= a.z + reachA && x >= Math.min(s.x, tx) - reachA / 2 && x <= Math.max(s.x, tx) + reachA / 2 && Math.abs(x - s.x) > 4 / v.s;
      });
      const id = an?.id ?? loadHit(x, z)?.id ?? ballastHit(x, z)?.id ?? hit(d, x, z, Math.max(0.12, 8 / v.s))?.id;
      if (!id) setSelected([]);
      else if (add) setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
      else setSelected([id]);
    }
  };

  // drawing helpers
  const seg = (l: [number, number, number, number], k: number, color: string, w: number, extra: Record<string, unknown> = {}) => (
    <line key={k} x1={X(l[0])} y1={Y(l[1])} x2={X(l[2])} y2={Y(l[3])} stroke={color} strokeWidth={w} strokeLinecap="round" {...extra} />
  );
  const grid: ReactElement[] = [];
  {
    const w0 = toWorld(0, size.h);
    const w1 = toWorld(size.w, 0);
    // thin lines every 25 cm (hidden when they would run together), thick ones every metre
    const step = 0.25 * v.s >= 6 ? 0.25 : 1;
    const metre = (t: number) => Math.abs(t - Math.round(t)) < 1e-6;
    const line = (t: number, key: string, vertical: boolean) => {
      const m = metre(t);
      const a = { stroke: 'currentColor', strokeOpacity: m ? 0.28 : 0.09, strokeWidth: m ? 1.3 : 0.6, 'data-grid': m ? 'm' : 'q' };
      return vertical ? <line key={key} x1={X(t)} y1={0} x2={X(t)} y2={size.h} {...a} /> : <line key={key} x1={0} y1={Y(t)} x2={size.w} y2={Y(t)} {...a} />;
    };
    for (let k = Math.ceil(w0.x / step); k * step <= w1.x; k++) grid.push(line(Math.round(k * step * 1000) / 1000, `gx${k}`, true));
    for (let k = Math.ceil(w0.z / step); k * step <= w1.z; k++) grid.push(line(Math.round(k * step * 1000) / 1000, `gz${k}`, false));
  }
  const partColor = (p: Placed) => {
    const e = eta?.get(p.id);
    return e !== undefined ? etaColor(e) : DESIGN_COLOR[cat(p).kind];
  };
  const ballastLabel = (b: DesignBallast) =>
    b.kg !== undefined ? `G = ${fmt.num(b.kg, 0)} kg` : gmin === undefined ? 'G min = ?' : gmin === null ? `G min > ${fmt.num(51200, 0)} kg` : `G min = ${fmt.num(gmin, 0)} kg`;
  const loadLabel = (l: Pick<DesignLoad, 'F' | 'case'>) => `${l.case} = ${fmt.q(Math.abs(l.F), 'force', 1)}`;
  const ballastMark = (b: DesignBallast, z0: number, label: string, on = false, ghost = false, testId?: string) => {
    const x0 = X(b.x - b.w / 2);
    const y0 = Y(z0 + BALLAST_H);
    const w = b.w * v.s;
    const h = BALLAST_H * v.s;
    const color = ghost ? '#16a34a' : on ? '#d946ef' : BALLAST_COLOR;
    return (
      <g key={b.id || 'ghost'} data-testid={testId ?? (ghost ? 'designer-ballast-ghost' : `designer-ballast-${b.id}`)} opacity={ghost ? 0.75 : 1}>
        <rect x={x0} y={y0} width={w} height={h} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={on ? 2.5 : 1.5} strokeDasharray={ghost ? '6 3' : undefined} />
        <text x={x0 + w / 2} y={y0 + h / 2 + 4} textAnchor="middle" className="text-[10px] font-semibold" fill={color} stroke="#fff" strokeWidth={2.5} paintOrder="stroke" data-testid={ghost ? undefined : `designer-ballast-label-${b.id}`}>
          {label}
        </text>
      </g>
    );
  };
  // supports: jack plates and standards on the ground
  const supports = [
    ...d.parts.filter((p) => cat(p)?.kind === 'jack').map((p) => ({ x: p.x, z: p.z })),
    ...stds.filter((s) => s.z0 <= 0.001 && !seats(d).some((q) => Math.abs(q.x - s.x) < 0.02 && Math.abs(q.z - s.z0) < 0.02)).map((s) => ({ x: s.x, z: s.z0 })),
  ];

  return (
    <div
      ref={box}
      className="relative h-[60vh] min-h-[420px] w-full touch-none overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-500 select-none dark:border-slate-700 dark:bg-slate-950"
      data-testid="designer-canvas"
      style={{ cursor: tool.kind === 'select' ? 'default' : 'crosshair' }}
      onPointerDown={(e) => {
        const { px, py } = local(e);
        // right or middle button: pan; left button on the empty drawing with the select tool: rubber band
        drag.current = { x: px, y: py, v, moved: false, pan: e.button !== 0 };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const { px, py } = local(e);
        const g = drag.current;
        if (g && e.buttons) {
          if (Math.hypot(px - g.x, py - g.y) > 4) g.moved = true;
          if (g.moved && g.pan) setView({ ...g.v, cx: g.v.cx - (px - g.x) / g.v.s, cz: g.v.cz + (py - g.y) / g.v.s });
          else if (g.moved && tool.kind === 'select') setBand({ x0: g.x, y0: g.y, x1: px, y1: py });
        }
        setPtr(toWorld(px, py));
      }}
      onPointerUp={(e) => {
        const g = drag.current;
        drag.current = null;
        if (band) {
          // the parts lying wholly inside the band
          const a = toWorld(Math.min(band.x0, band.x1), Math.max(band.y0, band.y1));
          const b = toWorld(Math.max(band.x0, band.x1), Math.min(band.y0, band.y1));
          const inside = (x: number, z: number) => x >= a.x && x <= b.x && z >= a.z && z <= b.z;
          const ids = [
            ...d.parts
              .filter((p) => {
                const [x0, z0, x1, z1] = ends(p);
                return inside(x0, z0) && inside(x1, z1);
              })
              .map((p) => p.id),
            // anchors with their point inside
            ...d.anchors.filter((a) => inside(stds.find((q) => q.part.id === a.part)?.x ?? NaN, a.z)).map((a) => a.id),
            ...(d.ballast ?? []).filter((b) => inside(b.x, ballastBase(d, b))).map((b) => b.id),
            ...(d.loads ?? []).filter((l) => inside(l.x, l.z)).map((l) => l.id),
          ];
          setSelected(e.ctrlKey || e.shiftKey || e.metaKey ? [...new Set([...selected, ...ids])] : ids);
          setBand(null);
          return;
        }
        if (g?.moved || e.button !== 0) return;
        const { px, py } = local(e);
        const w = toWorld(px, py);
        click(w.x, w.z, e.ctrlKey || e.shiftKey || e.metaKey);
      }}
      onPointerLeave={() => setPtr(null)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg width={size.w} height={size.h} className="absolute inset-0" data-testid="designer-svg">
        {grid}
        {/* ground */}
        <line x1={0} y1={Y(0)} x2={size.w} y2={Y(0)} stroke="#78716c" strokeWidth={1.5} />
        <rect x={0} y={Y(0)} width={size.w} height={Math.max(size.h - Y(0), 0)} fill="#78716c" fillOpacity={0.06} />
        {/* decks with their field width and working load */}
        {d.parts
          .filter((p) => p.deck)
          .map((p) => {
            const [x0, z0, x1] = ends(p);
            const a = Math.min(x0, x1);
            const b = Math.max(x0, x1);
            const top = z0 + 0.09;
            return (
              <g key={`deck${p.id}`} data-testid={`designer-deck-${p.id}`}>
                <rect x={X(a)} y={Y(top)} width={(b - a) * v.s} height={Math.max(0.05 * v.s, 3)} fill={p.deck!.work ? '#93c5fd' : '#d6d3d1'} stroke="#78716c" strokeWidth={0.5} />
                {p.deck!.work &&
                  [0.2, 0.5, 0.8].map((t) => {
                    const x = a + t * (b - a);
                    return (
                      <g key={t}>
                        <line x1={X(x)} y1={Y(top + 0.35)} x2={X(x)} y2={Y(top + 0.06)} stroke="#2563eb" strokeWidth={1.3} />
                        <path d={`M ${X(x) - 3} ${Y(top + 0.12)} L ${X(x)} ${Y(top + 0.06)} L ${X(x) + 3} ${Y(top + 0.12)}`} fill="none" stroke="#2563eb" strokeWidth={1.3} />
                      </g>
                    );
                  })}
                {v.s > 60 && (
                  <text x={X((a + b) / 2)} y={Y(top) - 3 - (p.deck!.work ? 0.36 * v.s : 0)} textAnchor="middle" className="fill-slate-600 text-[10px] dark:fill-slate-300" data-testid={`designer-deck-label-${p.id}`}>
                    {p.deck!.work && (
                      <tspan className="font-semibold" fill="#2563eb">
                        {fmt.t('designer.classShort', { n: deckClass(d, p) })} ·{' '}
                      </tspan>
                    )}
                    b = {fmt.num(p.deck!.width, 2)} | {p.deck!.sides === 1 ? '–' : fmt.num(p.deck!.width2 ?? p.deck!.width, 2)} m
                    <title>{fmt.t(p.deck!.sides === 1 ? 'designer.props.sidesOne' : 'designer.props.sidesBoth')}</title>
                  </text>
                )}
              </g>
            );
          })}
        {/* parts */}
        {d.parts.map((p) => {
          const ls = lines.get(p.id) ?? [];
          const on = selected.includes(p.id);
          const k = cat(p)?.kind;
          const w = k === 'standard' || k === 'base' ? 4 : k === 'diagonal' || k === 'tube' ? 2.2 : 3;
          return (
            <g key={p.id} data-testid={`designer-part-${p.id}`} data-article={p.article} data-x={p.x} data-z={p.z} data-side={p.side ?? 1} data-eta={eta?.get(p.id)?.toFixed(4)}>
              {on && ls.map((l, i) => seg(l, i, '#d946ef', w + 6, { strokeOpacity: 0.35 }))}
              {unstable.includes(p.id) && ls.map((l, i) => seg(l, 500 + i, '#dc2626', w + 5, { strokeOpacity: 0.3, strokeDasharray: '2 5' }))}
              {/* reinforced ledger UHV: its bottom chord and posts, and its name */}
              {k === 'ledger' && /UHV/.test(cat(p).name) && (
                <g data-testid={`designer-uhv-${p.id}`}>
                  {uhvLines(p.x, p.z, cat(p).L).map((l, i) => seg(l, 600 + i, partColor(p), i === 0 ? 2.4 : 1.6))}
                  {v.s > 60 && (
                    <text x={X(p.x + cat(p).L / 2)} y={Y(p.z - 0.11) + 13} textAnchor="middle" className="text-[10px] font-semibold" fill={partColor(p)}>
                      UHV
                    </text>
                  )}
                </g>
              )}
              {ls.map((l, i) => seg(l, i, partColor(p), k === 'jack' && i < 4 ? 5 : w, (p.side ?? 1) < 0 ? { strokeDasharray: '7 4' } : {}))}
            </g>
          );
        })}
        {/* rosettes */}
        {[...ros, ...connectors(d).flatMap((c) => [{ x: c.x, z: c.z }, { x: c.x, z: c.z + FLEX_H }])].map((r, k) => (
          <circle key={`r${k}`} cx={X(r.x)} cy={Y(r.z)} r={Math.max(2.5, Math.min(0.045 * v.s, 6))} fill="#fff" stroke="#334155" strokeWidth={1.2} />
        ))}
        {/* utilisation */}
        {eta &&
          v.s > 50 &&
          d.parts.map((p) => {
            const e = eta.get(p.id);
            if (e === undefined || e < 0.3) return null;
            const [x0, z0, x1, z1] = ends(p);
            return (
              <text key={`eta${p.id}`} x={X((x0 + x1) / 2) + 6} y={Y((z0 + z1) / 2) - 4} className="text-[10px] font-semibold" fill={etaColor(e)} data-testid={`designer-eta-${p.id}`}>
                {Math.round(e * 100)} %
              </text>
            );
          })}
        {/* shear force of the ledgers, brackets and standards: diagram across the member, end values */}
        {(() => {
          const max = Math.max(0, ...shear.map((q) => Math.max(Math.abs(q.V0), Math.abs(q.V1))));
          if (max < 50) return null;
          const k = 34 / max;
          return shear
            .filter((q) => Math.max(Math.abs(q.V0), Math.abs(q.V1)) >= Math.max(300, 0.09 * max))
            .map((q) => {
              const ax = X(q.a[0]);
              const ay = Y(q.a[2]);
              const bx = X(q.b[0]);
              const by = Y(q.b[2]);
              const L = Math.hypot(bx - ax, by - ay) || 1;
              // across the member: upwards for a ledger, to the left for a standard
              const nx = (by - ay) / L;
              const ny = -(bx - ax) / L;
              const p0 = [ax + nx * q.V0 * k, ay + ny * q.V0 * k];
              const p1 = [bx + nx * q.V1 * k, by + ny * q.V1 * k];
              const lab = (pt: number[], V: number, key: string) =>
                Math.abs(V) >= Math.max(300, 0.15 * max) ? (
                  <text key={key} x={pt[0] + nx * 9 * Math.sign(V)} y={pt[1] + ny * 9 * Math.sign(V) + 3} textAnchor="middle" className="text-[9px]" fill="#7c3aed" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">
                    {fmt.num(Math.abs(V) / 1e3, 1)}
                  </text>
                ) : null;
              return (
                <g key={`sh${q.member}`} data-testid={`designer-shear-${q.part}`}>
                  <path d={`M ${ax} ${ay} L ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]} L ${bx} ${by} Z`} fill="#7c3aed" fillOpacity={0.12} stroke="#7c3aed" strokeWidth={1} />
                  {lab(p0, q.V0, 'a')}
                  {lab(p1, q.V1, 'b')}
                </g>
              );
            });
        })()}
        {/* loss of stability: said on the drawing (the parts of the mode are marked) */}
        {unstable.length > 0 && (
          <text x={size.w / 2} y={22} textAnchor="middle" className="text-[12px] font-semibold" fill="#dc2626" stroke="#fff" strokeWidth={3} paintOrder="stroke" data-testid="designer-unstable">
            ⚠ {fmt.t('designer.unstable')}
          </text>
        )}
        {/* nodes of the rosettes and joints of the standards, by their utilisation */}
        {points.map((q, k) => (
            <g key={`pt${k}`} data-testid={`designer-point-${q.check}-${q.node}`} data-part={q.part}>
              <circle cx={X(q.x)} cy={Y(q.z)} r={q.check === 'joint' ? 5 : 7} fill="none" stroke={etaColor(q.eta)} strokeWidth={q.eta >= 0.25 ? 2.5 : 1.5} />
              {v.s > 50 && (
                <text x={X(q.x) + (q.check === 'joint' ? 9 : -9)} y={Y(q.z) + (q.check === 'joint' ? -6 : 3)} textAnchor={q.check === 'joint' ? 'start' : 'end'} className={q.eta >= 0.5 ? 'text-[10px] font-semibold' : 'text-[9px]'} fill={etaColor(q.eta)}>
                  {fmt.t(q.check === 'joint' ? 'designer.pointJoint' : 'designer.pointNode')} {Math.round(q.eta * 100)} %
                </text>
              )}
            </g>
          ))}
        {/* supports */}
        {supports.map((s, k) => (
          <path key={`s${k}`} d={`M ${X(s.x)} ${Y(s.z)} l -7 11 h 14 z`} fill="none" stroke="#475569" strokeWidth={1.5} />
        ))}
        {/* reactions of the supports: largest V (uplift if any), largest H */}
        {reactions.map((r) => {
          const p = d.parts.find((q) => q.id === r.part);
          if (!p) return null;
          const x = X(p.x);
          const y = Y(p.z) + 22;
          return (
            <g key={`re${r.part}`} data-testid={`designer-reaction-${r.part}`}>
              <line x1={x} y1={y + 26} x2={x} y2={y + 4} stroke="#0f766e" strokeWidth={2} />
              <path d={`M ${x - 4} ${y + 10} L ${x} ${y + 3} L ${x + 4} ${y + 10}`} fill="none" stroke="#0f766e" strokeWidth={2} />
              <text x={x + 7} y={y + 12} className="text-[10px] font-semibold" fill="#0f766e">
                V = {fmt.q(r.Vmax, 'force', 1)}
              </text>
              {r.H !== undefined && (
                <text x={x + 7} y={y + 24} className="text-[10px]" fill="#0f766e">
                  H = {fmt.q(r.H, 'force', 1)}
                </text>
              )}
              {(r.lifted || r.Vmin < -1) && (
                <text x={x + 7} y={y + 36} className="text-[10px] font-semibold" fill="#b45309">
                  {r.Vmin < -1 ? `V_min = ${fmt.q(r.Vmin, 'force', 1)}` : fmt.t('designer.lifted')}
                </text>
              )}
            </g>
          );
        })}
        {/* ballast on its ledger or bracket: its weight, or G min (to be calculated / found) */}
        {(d.ballast ?? []).map((b) => ballastMark(b, ballastBase(d, b), ballastLabel(b), selected.includes(b.id) || selected.includes(b.part)))}
        {(suggested ?? []).map((b, i) => ballastMark({ ...b, id: `plan${i}` }, ballastBase(d, { ...b, id: '' }), `+ ${fmt.num(b.kg, 0)} kg`, false, true, `designer-ballast-suggest-${i}`))}
        {ballastGhost && ballastMark({ ...ballastGhost, id: '' }, ballastBase(d, { ...ballastGhost, id: '' }), 'G', false, true)}
        {/* point loads set by hand: an arrow onto their point, their force */}
        {(d.loads ?? []).map((l) => (
          <LoadMark key={l.id} id={l.id} x={X(l.x)} y={Y(l.z)} dir={l.dir ?? 'z'} up={l.F < 0} on={selected.includes(l.id) || selected.includes(l.part)} label={loadLabel(l)} />
        ))}
        {loadGhost && <LoadMark id="" x={X(loadGhost.x)} y={Y(loadGhost.z)} dir="z" ghost label={loadLabel({ F: LOAD_F, case: 'Q' })} />}
        {/* anchors: from the standard towards the building, in their direction */}
        {d.anchors.map((a) => {
          const s = stds.find((q) => q.part.id === a.part);
          if (!s) return null;
          const F = anchorForces?.get(a.id);
          return <AnchorMark key={a.id} id={a.id} x={X(s.x)} y={Y(a.z)} angle={anchorAngle(d, a)} on={selected.includes(a.id) || selected.includes(a.part)} force={F !== undefined ? fmt.q(F, 'force', 1) : undefined} />;
        })}
        {tool.kind === 'anchor' && anchorStart && ptr && <AnchorMark id="" x={X(anchorStart.x)} y={Y(anchorStart.z)} angle={angleTo(anchorStart, ptr.x)} ghost />}
        {/* the copied parts at the place of the pointer */}
        {pasteGhost.map((l, i) => seg(l, 1000 + i, '#16a34a', 3, { strokeOpacity: 0.7, strokeDasharray: '6 3' }))}
        {/* distance of the copy from the original: from corner to corner */}
        {pasteAt && (pasteAt.dx !== 0 || pasteAt.dz !== 0) && (
          <g data-testid="designer-paste-offset">
            <line x1={X(pasteAt.x0)} y1={Y(pasteAt.z0)} x2={X(pasteAt.x0 + pasteAt.dx)} y2={Y(pasteAt.z0 + pasteAt.dz)} stroke="#16a34a" strokeWidth={1.5} strokeDasharray="3 3" />
            <circle cx={X(pasteAt.x0)} cy={Y(pasteAt.z0)} r={3.5} fill="#16a34a" />
            <circle cx={X(pasteAt.x0 + pasteAt.dx)} cy={Y(pasteAt.z0 + pasteAt.dz)} r={3.5} fill="#16a34a" />
            <text x={X(pasteAt.x0 + pasteAt.dx / 2) + 6} y={Y(pasteAt.z0 + pasteAt.dz / 2) - 6} className="text-[11px] font-semibold" fill="#15803d" stroke="#fff" strokeWidth={3} paintOrder="stroke">
              Δx = {fmt.num(pasteAt.dx, 2)} m · Δz = {fmt.num(pasteAt.dz, 2)} m
            </text>
          </g>
        )}
        {band && (
          <rect x={Math.min(band.x0, band.x1)} y={Math.min(band.y0, band.y1)} width={Math.abs(band.x1 - band.x0)} height={Math.abs(band.y1 - band.y0)} fill="#d946ef" fillOpacity={0.08} stroke="#d946ef" strokeDasharray="4 3" data-testid="designer-band" />
        )}
        {/* the part of the tool */}
        {ghost.map((l, i) => seg(l, i, cand?.ok ? '#16a34a' : '#dc2626', 3, { strokeOpacity: 0.75, strokeDasharray: '6 3' }))}
        {tool.kind === 'tube' && tubeStart && tp && seg([tubeStart.x, tubeStart.z, tp.x, tp.z], -1, '#16a34a', 2.5, { strokeDasharray: '6 3' })}
        {(tool.kind === 'tube' || tool.kind === 'anchor') && tp && <circle cx={X(tp.x)} cy={Y(tp.z)} r={6} fill="none" stroke={tool.kind === 'anchor' ? '#e11d48' : '#16a34a'} strokeWidth={2} />}
      </svg>
      <div className="pointer-events-none absolute bottom-2 start-2 rounded bg-white/85 px-2 py-1 text-[11px] text-slate-600 dark:bg-slate-900/85 dark:text-slate-300" data-testid="designer-hint">
        {ptr && (
          <span className="num me-2">
            {pasteAt ? `Δx = ${fmt.num(pasteAt.dx, 2)} · Δz = ${fmt.num(pasteAt.dz, 2)} m` : `x = ${fmt.num(ptr.x, 2)} · z = ${fmt.num(ptr.z, 2)} m`}
          </span>
        )}
        {fmt.t(
          tool.kind === 'part'
            ? part && !cand
              ? 'designer.hint.noSnap'
              : cand && !cand.ok && cand.why
                ? `designer.why.${cand.why}`
                : cand?.extra?.length
                  ? 'designer.hint.clamps'
                  : 'designer.hint.part'
            : tool.kind === 'paste'
              ? 'designer.hint.paste'
              : tool.kind === 'tube'
              ? tubeStart
                ? 'designer.hint.tube2'
                : 'designer.hint.tube1'
              : tool.kind === 'ballast'
                ? 'designer.hint.ballast'
                : tool.kind === 'load'
                ? 'designer.hint.load'
                : tool.kind === 'anchor'
                ? anchorStart
                  ? 'designer.hint.anchor2'
                  : 'designer.hint.anchor'
                : 'designer.hint.select',
        )}
      </div>
      <div className="absolute end-2 top-2 flex items-center gap-1">
        {part?.kind === 'ledger' && (
          <label className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" title={fmt.t('designer.ledgerFreeHint')}>
            <input type="checkbox" checked={ledgerFree} onChange={(e) => dz.setView({ ledgerFree: e.target.checked })} data-testid="designer-ledger-free" />
            {fmt.t('designer.ledgerFree')}
          </label>
        )}
        <button type="button" className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200" onClick={() => setView(null)} data-testid="designer-fit">
          {fmt.t('designer.fit')}
        </button>
      </div>
    </div>
  );
}
