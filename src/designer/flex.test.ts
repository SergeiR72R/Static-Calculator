import { describe, expect, it } from 'vitest';
import { analyzeScaffold } from '../scaffold/structure';
import { buildScaffoldModel } from '../scaffold/model';
import { analyzeScaffoldModel, DEFAULT_ANALYSIS } from '../scaffold/analysis';
import { CATALOG } from './catalog';
import { designGirders } from './girders';
import { designDoc, designIssues, emptyDesign, exampleDesign, loadAt, loadMoved, loadPos, pointLoads, rosettes, snap, standards, type Design, type Placed } from './design';

const art = (name: string) => CATALOG.find((c) => c.name === name)!;

/** a part placed where it snaps near the point (with the parts set with it); the new parts */
function place(d: Design, name: string, px: number, pz: number): Placed[] {
  const c = snap(d, art(name), px, pz);
  if (!c) throw new Error(`no snap for ${name} at ${px}, ${pz}`);
  if (!c.ok) throw new Error(`${name} not placeable: ${c.why}`);
  const out: Placed[] = [c.part, ...(c.extra ?? [])].map((p, i) => ({ ...p, id: `D${d.parts.length + 1 + i}` }));
  d.parts.push(...out);
  return out;
}

/** two towers (0 / 0.75 and 4.75 / 5.5 m) and a ULS Flex girder 50 + 150 + 150 + 50 between them */
function bridge() {
  const d = emptyDesign();
  for (const x of [0, 0.75, 4.75, 5.5]) {
    place(d, 'UJB 38-50/30', x, 0);
    place(d, 'UVB 24', x, 0.3);
    place(d, 'UVR 200', x, 1.4);
    place(d, 'UVR 200', x, 3.4);
  }
  const lv = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
  for (const z of [lv[0], lv.find((v) => v > 1.9)!, lv.find((v) => v > 3.9)!]) {
    place(d, 'UH 75 Plus', 0.375, z);
    place(d, 'UH 75 Plus', 5.1, z);
  }
  place(d, 'UBK 75/200', 0.3, lv[0] + 1);
  place(d, 'UBK 75/200', 5.1, lv[0] + 1);
  const zg = lv.find((v) => v > 2.9)!;
  const els = [place(d, 'ULS 50 Flex', 1.0, zg + 0.25), place(d, 'ULS 150 Flex', 2.0, zg + 0.25), place(d, 'ULS 150 Flex', 3.5, zg + 0.25), place(d, 'ULS 50 Flex', 4.5, zg + 0.25)];
  return { d, zg, els };
}

function run(d: Design) {
  const dd = designDoc(d);
  const st = analyzeScaffold(dd.doc, { tol: 0.02 });
  const model = buildScaffoldModel(st, dd.loads, [], { fixings: dd.fixings, plane: true, planLoads: false, capByArticle: true, hanging: dd.hanging, bolted: dd.bolted });
  const r = analyzeScaffoldModel(model, { ...DEFAULT_ANALYSIS, p: 0, qWork: 200, dhb: 0, dirs: ['x'], calm: true, gFavW: true }, undefined);
  return { dd, st, model, r, girders: designGirders(d, st, r) };
}

describe('designer: ULS Flex lattice girders', () => {
  it('elements wedge into the rosettes of the standards and join with connectors; an end element starts at a standard', () => {
    const { d, zg, els } = bridge();
    // the end elements set no connector at their head (in the standard), the others one at each free end
    const conns = d.parts.filter((p) => p.article === '124806');
    expect(conns.map((c) => c.x).sort((a, b) => a - b)).toEqual([1.25, 2.75, 4.25]);
    expect(conns.every((c) => Math.abs(c.z - zg) < 1e-6)).toBe(true);
    // the right end element turned: its head into the standard on the right
    expect(els[3][0].dir).toBe(-1);
    expect(designIssues(d).map((i) => i.key)).not.toContain('flexEnds');
    // an intermediate element alone is no closed girder
    const e = emptyDesign();
    e.parts = d.parts.filter((p) => p.id !== els[3][0].id);
    expect(designIssues(e).map((i) => i.key)).toContain('flexEnds');
  });

  it('the girder carries its decks and loads to the towers; the table of PERI checks it (q at the decks, F at the connectors)', () => {
    const { d, els } = bridge();
    const { st, r, girders } = run(d);
    expect(st.girders).toHaveLength(1);
    expect(st.girders[0].flex).toEqual([1.5, 1.5]);
    expect(st.girders[0].L).toBeCloseTo(4, 6);
    expect(r.girders).toHaveLength(1);
    expect(girders).toHaveLength(1);
    // self weight only: far below the permissible loads
    expect(girders[0].eta).toBeGreaterThan(0);
    expect(girders[0].eta).toBeLessThan(0.3);
    expect(girders[0].parts.sort()).toEqual(d.parts.filter((p) => ['124805', '124781', '124806'].includes(p.article)).map((p) => p.id).sort());
    // working decks class 3 (2 kN/m²) on both sides of 2.5 m: q = 2 · 2.5 = 5 kN/m > 4.124 kN/m of the table
    for (const e of [els[1][0], els[2][0]]) e.deck = { width: 2.5, work: true, cls: 3 };
    const g = run(d).girders[0];
    const qk = 2 * 2.5 + 0.2 * 2.5;
    expect(g.eta).toBeGreaterThan(qk / 4.124 - 0.2);
    expect(g.eta).toBeLessThan(qk / 4.124 + 0.4);
    expect(g.state).not.toBe('ok');
  });

  it('a standard on a connector and one hanging under it (bolted): the junction is a load point of the girder', () => {
    const { d, zg } = bridge();
    const up = place(d, 'UVR 100', 2.75, zg + 1.2);
    const dn = place(d, 'UVR 100', 2.75, zg - 0.8);
    expect(up[0].z).toBeCloseTo(zg + 0.62, 6);
    const { dd, r, girders } = run(d);
    expect(dd.hanging).toContain(dn[0].id);
    expect(dd.bolted.length).toBe(1);
    expect(dd.hanging).toContain(dd.bolted[0]);
    expect(r.girders).toHaveLength(1);
    // the towers carry it at both ends; nothing at the junction but its weight
    const pts = r.girders![0].points;
    expect(pts.filter((p) => p.support)).toHaveLength(2);
    expect(girders[0].eta).toBeLessThan(0.3);
    expect(standards(d).some((s) => s.part.id === dn[0].id)).toBe(true);
  });
});

describe('designer: a lone standard carrying a ULS Flex girder', () => {
  it('is held across the section at the girder (as by ledgers): buckling out of the plane between the girder and the base', () => {
    const d = emptyDesign();
    for (const x of [0, 4, 6]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 300', x, 1.5);
      place(d, 'UVR 200', x, 4);
    }
    const lv = [...new Set(rosettes(d).filter((r) => r.x === 4).map((r) => r.z))].sort((a, b) => a - b);
    const at = (z: number) => lv.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    for (const z of [0.33, 2.33, 4.33]) place(d, 'UH 200 Plus', 5, at(z))[0].deck = { width: 2.5, work: z > 4, cls: 3 };
    place(d, 'UBK 200/200', 5, at(1.33));
    place(d, 'UBK 200/200', 5, at(3.33));
    const zg = at(2.33);
    for (const [name, x] of [['ULS 50 Flex', 0.25], ['ULS 150 Flex', 1.2], ['ULS 150 Flex', 2.7], ['ULS 50 Flex', 3.75]] as const) place(d, name, x, zg + 0.25)[0].deck = { width: 2.5, work: false, cls: 3 };
    const lone = d.parts.find((p) => p.x === 0 && p.article === art('UVR 300').article)!;
    const { r } = run(d);
    const lcr = r.checks.filter((c) => c.part === lone.id && c.check === 'buckling').map((c) => Number(/L_cr = ([\d.]+)/.exec(c.detail ?? '')?.[1]));
    expect(lcr.length).toBeGreaterThan(0);
    // between the base and the lower chord of the girder (not twice the height of the free column)
    for (const l of lcr) expect(l).toBeLessThanOrEqual(zg + 0.01);
    expect(Math.max(...r.checks.filter((c) => c.part === lone.id).map((c) => c.eta))).toBeLessThan(1);
  });
});

describe('designer: point loads', () => {
  it('a point load snaps to the axis of a part in 5 cm steps and stays on it', () => {
    const d = exampleDesign();
    const ledger = d.parts.find((p) => p.article === art('UH-2 75').article)!;
    expect(ledger).toBeTruthy();
    const l = loadAt(d, ledger.x + 0.33, ledger.z + 0.05)!;
    expect(l.part).toBe(ledger.id);
    expect(l.z).toBeCloseTo(ledger.z, 6);
    expect(loadPos(d, l)).toBeCloseTo(0.35, 6);
    const moved = loadMoved(d, { ...l, id: 'P1', F: 1000, case: 'Q' }, 5);
    expect(loadPos(d, moved)).toBeCloseTo(0.75, 6);
    expect(pointLoads({ ...d, loads: [{ ...l, id: 'P1', F: 1000, case: 'Q' }] })).toEqual([{ id: 'P1', name: 'P1', case: 'Q', kind: 'point', value: 1000, at: expect.closeTo(0.35 / 0.75, 6) as number, parts: [ledger.id] }]);
  });

  it('a point load in the middle of a ledger adds its bending (Q × 1.5) to the check of the ledger', () => {
    const d = exampleDesign();
    const ledger = d.parts.find((p) => p.article === art('UH-2 75').article && p.deck?.work)!;
    expect(ledger).toBeTruthy();
    const eta0 = Math.max(...run(d).r.checks.filter((c) => c.part === ledger.id && c.check === 'ledger').map((c) => c.eta));
    const l = loadAt(d, ledger.x + 0.375, ledger.z)!;
    d.loads = [{ ...l, id: 'P1', F: 1500, case: 'Q' }];
    const { dd, r } = run(d);
    expect(dd.loads.some((u) => u.id === 'P1')).toBe(true);
    const eta1 = Math.max(...r.checks.filter((c) => c.part === ledger.id && c.check === 'ledger').map((c) => c.eta));
    expect(eta1).toBeGreaterThan(eta0 + 0.05);
  });
});
