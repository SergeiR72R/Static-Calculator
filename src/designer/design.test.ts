import { describe, expect, it } from 'vitest';
import { assessScaffold } from '../scaffold/advice';
import { analyzeScaffold } from '../scaffold/structure';
import { buildScaffoldModel } from '../scaffold/model';
import { analyzeScaffoldModel, DEFAULT_ANALYSIS } from '../scaffold/analysis';
import { ledgerZulQ } from '../scaffold/upflex';
import { CATALOG, DEFAULT_FAMILIES, FAMILIES } from './catalog';
import { anchorAngle, ballastAt, ballastHolds, ballastLoads, deckSpan, leastBallast, planBallast, designBom, designDoc, designIssues, emptyDesign, exampleDesign, hangingStandards, orphanClamps, horizontalLoads, maxLoadClass, rosettes, snap, tubePoint, WORK_WIND, newDeck, withSides, type Design, type Placed } from './design';

const art = (name: string) => CATALOG.find((c) => c.name === name)!;
let n = 0;
const place = (d: Design, name: string, px: number, pz: number): Placed => {
  const c = snap(d, art(name), px, pz);
  if (!c) throw new Error(`no snap for ${name} at ${px}, ${pz}`);
  const p = { id: `D${++n}`, ...c.part };
  d.parts.push(p);
  return p;
};

/** facade scaffold section: two standards 0.75 m apart, 4 m high, decks at 2 m and 4 m, bracket inside */
function facade(): Design {
  const d = emptyDesign();
  for (const x of [0, 0.75]) {
    place(d, 'UJB 38-50/30', x, 0);
    place(d, 'UVB 24', x, 0.3);
    place(d, 'UVR 200', x, 1.4);
    place(d, 'UVR 200', x, 3.4);
  }
  const levels = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
  // ledgers at the bottom, at about 2 m and 4 m
  for (const z of [levels[0], levels.find((v) => v > 1.9)!, levels.find((v) => v > 3.9)!]) place(d, 'UH 75 Plus', 0.375, z);
  const deckZ = levels.find((v) => v > 1.9)!;
  for (const p of d.parts) if (p.deck && p.z > 1) p.deck.work = true;
  // bracket inside (towards −x) at the working level
  place(d, 'UCM 50 mit Zapfen', -0.25, deckZ);
  d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === '100009' && p.z > 2)!.id, z: levels.find((v) => v > 3.9)! });
  d.anchors.push({ id: 'A2', part: d.parts.find((p) => p.x === 0 && p.article === '100009' && p.z < 2)!.id, z: deckZ });
  return d;
}

describe('designer: section of a PERI UP scaffold', () => {
  it('parts snap: standards on the jacks and on each other, ledgers between rosettes of equal height', () => {
    const d = facade();
    const std = d.parts.filter((p) => p.article === '100009');
    expect(std.map((p) => p.z).sort()).toEqual([0.44, 0.44, 2.44, 2.44]);
    // base standard on the jack (extension 0.2 m)
    expect(d.parts.find((p) => p.article === '100014')!.z).toBeCloseTo(0.2, 3);
    const led = d.parts.filter((p) => p.article === '114629');
    expect(led).toHaveLength(3);
    expect(led.every((p) => p.x === 0)).toBe(true);
    // the bracket hangs on the inner standard towards −x
    expect(d.parts.find((p) => p.article === '412676')).toMatchObject({ x: 0, dir: -1 });
    expect(designIssues(d)).toEqual([]);
    // a ledger finds no standard 3 m away
    expect(snap(d, art('UH 300 Plus'), 1.5, 2.3)).toBeNull();
    // a tube point lies on a standard
    expect(tubePoint(d, 0.72, 1.33)).toMatchObject({ x: 0.75, z: 1.35 });
  });

  it('the drawing of the section is calculated by the analysis of the scaffold mode', () => {
    const d = facade();
    const { doc, loads, fixings } = designDoc(d);
    const st = analyzeScaffold(doc);
    expect(st.parts.filter((w) => w.cls.kind === 'standard')).toHaveLength(4);
    expect(st.parts.filter((w) => w.cls.kind === 'ledger')).toHaveLength(3);
    expect(st.columns).toHaveLength(2);
    const m = buildScaffoldModel(st, loads, [], { fixings, plane: true });
    expect(m.notes.filter((x) => /Free|Loose|floating|Ignored/.test(x.key))).toEqual([]);
    expect(m.fixings).toHaveLength(2);
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, dirs: ['x'], qMax: 500 });
    expect(r.combos.map((c) => c.name)).toEqual(['A +x', 'A −x', 'R +x', 'R −x', 'S +x', 'S −x']);
    expect(r.combos.every((c) => c.ok)).toBe(true);
    expect(r.unstable).toEqual([]);
    // loads of the decks: q · b on the working ledgers and the bracket
    const V = r.bases.reduce((s, b) => s + b.Vmax, 0);
    expect(V).toBeGreaterThan(2 * 2000 * 2.5 * 0.75);
    // every load bearing part is checked
    const checked = new Set(r.checks.map((c) => c.part));
    for (const p of d.parts) if (!['100411'].includes(p.article)) expect(checked.has(p.id), p.article).toBe(true);
    const eta = Math.max(...r.checks.map((c) => c.eta));
    expect(eta).toBeGreaterThan(0.05);
    expect(eta).toBeLessThan(1.5);
  });

  it('a bracket built from a diagonal, a hanging standard and a ledger is held by them and checked', () => {
    const d = emptyDesign();
    d.settings.outdoor = false;
    for (const x of [0, 0.75]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
    }
    place(d, 'UH 75 Plus', 0.375, 0.32);
    place(d, 'UH 75 Plus', 0.375, 2.32);
    // the post outside: in the air, on the rosette grid, 1.25 m from the frame
    const post = place(d, 'UVR 100', -1.2, 2.4);
    expect(post).toMatchObject({ x: -1.25, z: 1.94 });
    expect(designIssues(d).map((i) => i.key)).toContain('floating');
    // diagonal from a lower rosette of the frame up to the post, ledger on top back to the frame
    const diag = place(d, 'UBK 125/100', -0.6, 1.8);
    expect(diag).toMatchObject({ x: 0, z: 1.32, dir: -1 });
    const top = place(d, 'UH 125 Plus', -0.6, 2.32);
    expect(top).toMatchObject({ x: -1.25, z: 2.32 });
    top.deck!.work = true;
    expect(hangingStandards(d)).toEqual([post.id]);
    expect(designIssues(d).filter((i) => i.severity === 'error')).toEqual([]);
    d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === '100009')!.id, z: 2.32 });
    const { doc, loads, fixings, hanging } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true, hanging });
    // the post stands on nothing
    expect(m.bases.map((b) => b.part)).not.toContain(post.id);
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, outdoor: false, qWork: 0, qMax: 0, dirs: ['x'] });
    expect(r.combos.every((c) => c.ok)).toBe(true);
    expect(r.unstable).toEqual([]);
    const best = (id: string, check: string) => Math.max(0, ...r.checks.filter((c) => c.part === id && c.check === check).map((c) => c.eta));
    // the diagonal carries the bracket in compression, the ledger on top in tension
    expect(best(diag.id, 'diagonal')).toBeGreaterThan(0.05);
    expect(best(top.id, 'conn')).toBeGreaterThan(0.05);
    expect(best(post.id, 'tube') + best(post.id, 'node')).toBeGreaterThan(0.01);
  });

  it('the strut of a bracket UCM carries it to the standard below (not a cantilever tube)', () => {
    const d = emptyDesign();
    for (const x of [0, 1]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
    }
    place(d, 'UH 100 Plus', 0.5, 0.32);
    const l = place(d, 'UH 100 Plus', 0.5, 2.32);
    const br = place(d, 'UCM 50 mit Zapfen', 1.3, 2.32);
    l.deck!.work = true;
    br.deck!.work = true;
    d.settings.loadClass = 6;
    d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === '100009')!.id, z: 2.32 });
    const { doc, loads, fixings } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true });
    expect(m.members.filter((x) => x.part === br.id)).toHaveLength(3);
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, p: 6000, loadClass: 6, outdoor: false, qWork: 0, qMax: 0, dirs: ['x'] });
    const eta = Math.max(...r.checks.filter((c) => c.part === br.id).map((c) => c.eta));
    expect(r.checks.find((c) => c.part === br.id)?.check).toBe('bracket');
    // as a cantilever tube it was 171 %
    expect(eta).toBeLessThan(0.6);
    // node checks carry their place
    expect(r.checks.filter((c) => c.check === 'node').every((c) => c.at)).toBe(true);
  });

  it('anchors go to the wall on the chosen side, held horizontally both ways', () => {
    const d = facade();
    d.anchors[0].angle = 0;
    d.anchors[1].angle = 180;
    const { fixings } = designDoc(d);
    expect(fixings.map((f) => f.dirs)).toEqual([['x'], ['x']]);
    expect(fixings.every((f) => !f.vec)).toBe(true);
    // without a choice (older sections): away from the middle of the section
    delete d.anchors[0].angle;
    expect(anchorAngle(d, d.anchors[0])).toBe(180);
  });

  it('a tie of a fixing in any direction carries its force along it (model)', () => {
    const d = facade();
    const { doc, loads, fixings } = designDoc(d);
    fixings[0] = { ...fixings[0], dirs: [], vec: [-1, 0, 1] };
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true });
    expect(m.fixings.find((f) => f.id === 'A1')?.tie).toBeTruthy();
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, dirs: ['x'], qMax: 500 });
    expect(r.combos.every((c) => c.ok)).toBe(true);
    const f = r.fixings.find((x) => x.id === 'A1')!;
    expect(f.F).toBeGreaterThan(10);
    expect(Math.abs(Math.abs(f.R[0]) - Math.abs(f.R[2]))).toBeLessThan(1e-6 * f.F + 1e-6);
  });

  it('a double diagonal: the second UBK of a bay on the other side of the rosettes, both carry', () => {
    const run = (double: boolean) => {
      const d = facade();
      d.anchors = [];
      const lv = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
      const a = place(d, 'UBK 75/200', 0.4, lv[0] + 1);
      expect(a.side).toBeUndefined();
      if (double) {
        const b = place(d, 'UBK 75/200', 0.4, lv[0] + 1);
        expect(b).toMatchObject({ x: a.x, z: a.z, dir: a.dir, side: -1 });
        // no third one in the bay
        expect(snap(d, art('UBK 75/200'), 0.4, lv[0] + 1)?.part.x === a.x && snap(d, art('UBK 75/200'), 0.4, lv[0] + 1)?.part.z === a.z).toBe(false);
      }
      const { doc, loads, fixings } = designDoc(d);
      const st = analyzeScaffold(doc);
      expect(st.issues.filter((i) => i.key === 'duplicate')).toEqual([]);
      const m = buildScaffoldModel(st, loads, [], { fixings, plane: true });
      const diags = d.parts.filter((p) => p.article === a.article);
      expect(m.members.filter((x) => diags.some((p) => p.id === x.part))).toHaveLength(diags.length);
      const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, dirs: ['x'], qMax: 500 });
      expect(r.combos.every((c) => c.ok)).toBe(true);
      return diags.map((p) => Math.max(...r.checks.filter((c) => c.part === p.id && c.check === 'diagonal').map((c) => c.eta)));
    };
    const [single] = run(false);
    const [d1, d2] = run(true);
    expect(d1).toBeGreaterThan(0.01);
    expect(d2).toBeGreaterThan(0.01);
    // the two share the force of one
    expect(Math.max(d1, d2)).toBeLessThan(single * 0.8);
  });

  it('UVB 49: the standard on it at 0.49 m, its upper rosette on the grid of the standard', () => {
    const d = emptyDesign();
    place(d, 'UJB 38-50/30', 0, 0);
    const b = place(d, 'UVB 49', 0, 0.4);
    expect(b.z).toBeCloseTo(0.2, 3);
    const u = place(d, 'UVR 200', 0, 1.6);
    expect(u.z).toBeCloseTo(0.69, 3);
    const ros = rosettes(d).map((r) => r.z);
    expect(ros).toEqual(expect.arrayContaining([0.32, 0.57, 1.07, 1.57]));
    // a free standard beside it on the grid of its upper rosette (0.57 + k · 0.5)
    const f = place(d, 'UVR 100', 1, 1.2);
    const k = (f.z + 0.38 - 0.57) / 0.5;
    expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-6);
  });

  it('a free standard beside a column: its rosettes on the levels of the column at its height, never off the grid', () => {
    const onGrid = (d: Design, x: number, z0: number, first = 0.38) =>
      rosettes(d)
        .filter((r) => r.x === x)
        .map((r) => r.z)
        .some((z) => Math.abs((z0 + first - z) / 0.5 - Math.round((z0 + first - z) / 0.5)) < 1e-6);
    // column on a jack of 0.2 m and UVB 24: rosettes 0.32 + k · 0.5
    const d = emptyDesign();
    place(d, 'UJB 38-50/30', 0, 0);
    place(d, 'UVB 24', 0, 0.3);
    place(d, 'UVR 200', 0, 1.4);
    place(d, 'UVR 200', 0, 3.4);
    // near the ground: not pressed to z = 0 off the grid (0.38 ≠ 0.32) but up to 0.44
    const low = place(d, 'UVR 300', 1.5, 0.6);
    expect(low.z).toBeCloseTo(0.44, 3);
    expect(onGrid(d, 0, low.z)).toBe(true);
    // a ledger joins them
    expect(snap(d, art('UH 150 Plus'), 0.75, 0.82)?.part).toMatchObject({ x: 0, z: 0.82 });
    // a jack under it as far as it goes (0.35 m; the standard 0.44 m up wants a base standard)
    expect(place(d, 'UJB 38-50/30', 1.5, 0.3)).toMatchObject({ ext: 0.35 });
    // a base standard beside the column on the grid, its jack down to the ground
    const b = place(d, 'UVB 24', -1.5, 0.3);
    expect(b.z).toBeCloseTo(0.2, 3);
    expect(place(d, 'UJB 38-50/30', -1.5, 0.1)).toMatchObject({ z: 0, ext: 0.2 });

    // a column of standards on another grid at the same x (built from the top): the standard at the
    // height of the new one is the reference
    const e = emptyDesign();
    const top = place(e, 'UVR 200', 2.5, 4);
    expect(top.z).toBeCloseTo(3, 3);
    place(e, 'UJB 38-50/30', 2.5, 0);
    place(e, 'UVB 24', 2.5, 0.3);
    const hi = place(e, 'UVR 300', 4, 4);
    expect(hi.z + 0.38 - (top.z + 0.38)).toBeCloseTo(Math.round((hi.z - top.z) / 0.5) * 0.5, 6);
  });

  it('ledgers off the rosettes: magnetic to rosettes by default, clamp rosettes UEV 180° where a standard has none', () => {
    const d = emptyDesign();
    // columns on different grids: rosettes 0.32 + k·0.5 at x = 0; 0.58 + k·0.5 at x = 1.5 and 3.0;
    // 0.38 + k·0.5 at x = −1.5
    place(d, 'UJB 38-50/30', 0, 0);
    place(d, 'UVB 24', 0, 0.3);
    place(d, 'UVR 200', 0, 1.4);
    place(d, 'UVR 200', 0, 3.4);
    const A = art('UVR 300').article;
    d.parts.push({ id: 'B1', article: A, x: 1.5, z: 0.2 }, { id: 'C1', article: A, x: 3, z: 0.2 }, { id: 'E1', article: A, x: -1.5, z: 0 });
    const L = art('UH 150 Plus');
    // by default the ledger goes only into rosettes of equal height: none between x = 0 and 1.5
    expect(snap(d, L, 0.75, 1.82)).toBeNull();
    // off the rosettes: at the rosette of the left standard, a clamp rosette on the right one
    const one = snap(d, L, 0.75, 1.84, 0.6, { ledgerFree: true })!;
    expect(one).toMatchObject({ ok: true, part: { x: 0, z: 1.82 } });
    expect(one.extra).toEqual([{ article: '116306', x: 1.5, z: 1.82, auto: true }]);
    // magnetic: 12 cm from the rosette still at it
    expect(snap(d, L, 0.75, 1.94, 0.6, { ledgerFree: true })?.part.z).toBe(1.82);
    // between the rosettes of both: clamp rosettes at both ends (5 cm steps)
    const two = snap(d, L, 2.25, 1.83, 0.6, { ledgerFree: true })!;
    expect(two).toMatchObject({ ok: true, part: { x: 1.5, z: 1.85 } });
    expect(two.extra?.map((p) => p.x)).toEqual([1.5, 3]);
    // a clamp rosette 6 cm from a rosette of the standard: not possible
    expect(snap(d, L, -0.75, 1.84, 0.6, { ledgerFree: true })).toMatchObject({ ok: false, why: 'clampNear' });
    // set: the clamp rosettes are rosettes of their standards (diagonals, brackets snap to them)
    let k = 0;
    for (const p of [one.part, ...one.extra!]) d.parts.push({ ...p, id: `F${++k}` });
    expect(rosettes(d).some((r) => r.x === 1.5 && r.z === 1.82)).toBe(true);
    // the analysis takes the clamp rosette as a rosette: the ledger is held at both ends
    const { doc, loads, fixings } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true });
    expect(m.notes.filter((x) => /ledgerLoose|ledgerNoRosette/.test(x.key))).toEqual([]);
    // in the parts list
    expect(designBom(d).find((b) => b.article === '116306')?.count).toBe(1);
    // removed with its ledger
    expect(orphanClamps(d)).toEqual([]);
    expect(orphanClamps({ ...d, parts: d.parts.filter((p) => p.id !== 'F1') })).toEqual(['F2']);
  });

  it('UBL: a ledger diagonal sits on two ledgers of a bay and is held by them in the analysis', () => {
    const d = emptyDesign();
    d.settings.outdoor = false;
    for (const x of [0, 2]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
    }
    // no ledgers yet: nowhere to go
    expect(snap(d, art('UBL 200/200'), 1, 1.3)).toBeNull();
    place(d, 'UH 200 Plus', 1, 0.32);
    const top = place(d, 'UH 200 Plus', 1, 2.32);
    top.deck!.work = true;
    const ubl = place(d, 'UBL 200/200', 1.2, 1.4);
    expect(ubl).toMatchObject({ x: 0, z: 0.32, dir: 1 });
    expect(designIssues(d).map((i) => i.key)).not.toContain('noBracing');
    const { doc, loads, fixings } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true });
    expect(m.notes.filter((x) => x.key === 'ublNoLedger')).toEqual([]);
    expect(m.members.filter((x) => x.part === ubl.id).map((x) => x.kind)).toEqual(['ubl']);
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, outdoor: false, qWork: 0, qMax: 0, dirs: ['x'] });
    expect(r.combos.every((c) => c.ok)).toBe(true);
    expect(Math.max(...r.checks.filter((c) => c.part === ubl.id).map((c) => c.eta))).toBeGreaterThan(0.01);
  });

  it('UBL is not used for a bracket built from a diagonal', () => {
    const d = emptyDesign();
    for (const x of [0, 0.75]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
    }
    place(d, 'UVR 100', -1.2, 2.4);
    place(d, 'UBK 125/100', -0.6, 1.8);
    place(d, 'UH 125 Plus', -0.6, 2.32);
    // a lower ledger of the same bay would make it a bay, but the post hangs: no UBL there
    expect(snap(d, art('UBL 150/100'), -0.6, 1.8)).toBeNull();
  });

  /** a frame of two standards with a ledger at the bottom and one at the top (decks as given) */
  const portal = (ledger: string, o: { cls?: number; b?: number; outdoor?: boolean; qMax?: number; anchor?: boolean } = {}) => {
    const d = emptyDesign();
    d.settings.outdoor = o.outdoor ?? false;
    d.settings.qMax = o.qMax ?? 0;
    const L = art(ledger).L;
    for (const x of [0, L]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
    }
    const lv = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
    const lo = place(d, ledger, L / 2, lv[0]);
    const up = place(d, ledger, L / 2, lv[lv.length - 1]);
    lo.deck = undefined;
    up.deck = { width: o.b ?? 2.5, work: true, cls: o.cls ?? 3 };
    if (o.anchor ?? true) d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === '100009')!.id, z: lv[lv.length - 1], angle: 180 });
    return { d, up };
  };
  const solve = (d: Design) => {
    const { doc, loads, fixings, hanging } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc), loads, [], { fixings, plane: true, hanging });
    const s = d.settings;
    return analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(d), outdoor: s.outdoor, qWork: s.outdoor ? 200 : 0, qMax: s.outdoor ? s.qMax : 0, dhb: 0, spliceNoTension: s.secured === false, dirs: ['x'], diagrams: true, calm: true });
  };

  /** the section with the ballast without a weight at `kg` */
  /** the section as the designer calculates it (with the ballast without a weight at `kg`) */
  const solveBallast = (d: Design, kg: number, o: Partial<typeof DEFAULT_ANALYSIS> = {}, keepLoad: (l: { id: string }) => boolean = () => true) => {
    const { doc, loads, fixings, hanging } = designDoc(d, kg);
    const m = buildScaffoldModel(analyzeScaffold(doc, { tol: 0.02 }), loads.filter(keepLoad), [], { fixings, plane: true, planLoads: false, capByArticle: true, hanging });
    const s = d.settings;
    return analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(d), outdoor: s.outdoor, qWork: s.outdoor ? 200 : 0, qMax: s.outdoor ? s.qMax : 0, dhb: 0, spliceNoTension: s.secured === false, dirs: ['x'], calm: true, gFavW: true, ...o });
  };

  it('ledgers at the permissible line load of the PERI Tabellenbuch are used to 100 %', () => {
    // UH Plus / UHV Plus: zul. q in kN/m (p. 25, 26); g = 0.3 kN/m² and the working load make it up
    const rows: [string, number][] = [
      ['UH 75 Plus', 24.1],
      ['UH 100 Plus', 18.3],
      ['UH 150 Plus', 6.5],
      ['UH 200 Plus', 3.49],
      ['UH 300 Plus', 1.29],
      ['UHV 200 Plus', 13.6],
      ['UHV 300 Plus', 6.29],
    ];
    for (const [name, zul] of rows) {
      // class 3 (2.0 kN/m²) + 0.3: field width for q = zul
      const { d, up } = portal(name, { b: (zul * 1e3) / 2300 });
      const r = solve(d);
      const eta = Math.max(...r.checks.filter((c) => c.part === up.id && c.check === 'ledger').map((c) => c.eta));
      expect(eta, name).toBeGreaterThan(0.96);
      expect(eta, name).toBeLessThan(1.08);
    }
    // decks hold the top chord of a UHV sideways (N_b,Rd = 9999 kN in ForceControl); without them it buckles
    {
      const { d, up } = portal('UHV 200 Plus', { b: 13.6e3 / 2300 });
      expect(designDoc(d).loads.filter((l) => l.decks).map((l) => l.parts[0])).toContain(up.id);
      const m = (held: boolean) => {
        const { doc, loads, fixings, hanging } = designDoc(d);
        return buildScaffoldModel(analyzeScaffold(doc), held ? loads : loads.map((l) => ({ ...l, decks: false })), [], { fixings, plane: true, hanging });
      };
      expect(m(true).held).toContain(up.id);
      expect(m(false).held).toBeUndefined();
      const s = d.settings;
      const opt = { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(d), outdoor: s.outdoor, qWork: s.outdoor ? 200 : 0, qMax: s.outdoor ? s.qMax : 0, dhb: 0, dirs: ['x' as const], calm: true };
      const chord = (held: boolean) => analyzeScaffoldModel(m(held), opt).checks.filter((c) => c.part === up.id && /Obergurt/.test(c.detail ?? ''));
      expect(chord(true)).toHaveLength(0);
      expect(chord(false)[0].detail).toContain('N_b,Rd = 40.3 kN');
      expect(chord(false)[0].eta).toBeGreaterThan(1.5);
    }
    // the table governs for the long ledgers
    const { d, up } = portal('UH 300 Plus', { b: 1.29e3 / 2300 });
    expect(solve(d).checks.find((c) => c.part === up.id && c.check === 'ledger')?.detail).toContain('Tabellenbuch');
  });

  it('each deck keeps its load class; the working load follows it', () => {
    const { d, up } = portal('UH 150 Plus', { cls: 2, b: 2 });
    d.settings.loadClass = 6;
    const q = (dd: Design) => designDoc(dd).loads.find((l) => l.id === `${up.id}.q`)!.value;
    expect(q(d)).toBeCloseTo(1500 * 2, 6);
    up.deck!.cls = 4;
    expect(q(d)).toBeCloseTo(3000 * 2, 6);
    expect(maxLoadClass(d)).toBe(4);
    // a new deck takes the class of the settings
    expect(snap(d, art('UCM 50 mit Zapfen'), 1.8, up.z)?.part.deck).toMatchObject({ cls: 6 });
  });

  it('ballast on a ledger: placed on it, its weight as permanent load, G min holds the section down', async () => {
    // a free frame 1.5 m wide, 4 m high, braced, decks at 2 m and 4 m, in the maximum wind, no anchor
    const d = emptyDesign();
    d.settings.outdoor = true;
    d.settings.qMax = 1000;
    for (const x of [0, 1.5]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
      place(d, 'UVR 200', x, 3.4);
    }
    const lv = [...new Set(rosettes(d).map((r) => r.z))].sort((a, b) => a - b);
    const lo = place(d, 'UH 150 Plus', 0.75, lv[0]);
    lo.deck = undefined;
    for (const z of [lv.find((v) => v > 1.9)!, lv[lv.length - 1]]) place(d, 'UH 150 Plus', 0.75, z).deck = { width: 2.5, work: true, cls: 3 };
    place(d, 'UBL 150/200', 0.75, lv[0] + 0.5);
    // the ballast lies on the ledger under the pointer, whole on it
    expect(ballastAt(d, 0.75, lo.z + 0.3)).toMatchObject({ part: lo.id, x: 0.75, w: 0.8 });
    expect(ballastAt(d, 1.45, lo.z + 0.3)).toMatchObject({ part: lo.id, x: 1.1, w: 0.8 });
    expect(ballastAt(d, 0.75, lo.z + 1.2)).toBeNull();
    d.ballast = [{ id: 'B1', part: lo.id, x: 0.75, w: 0.8 }];
    // its weight in two halves at its quarter points; none without a weight
    expect(ballastLoads(d)).toEqual([]);
    const ls = ballastLoads(d, 1000);
    expect(ls.map((l) => [l.case, l.kind, l.value, l.at])).toEqual([
      ['G', 'point', 4905, expect.closeTo(0.55 / 1.5, 6)],
      ['G', 'point', 4905, expect.closeTo(0.95 / 1.5, 6)],
    ]);
    const held = (kg: number) => ballastHolds(solveBallast(d, kg));
    // without ballast the frame overturns; G min holds it, 10 kg less does not
    expect(held(0)).toBe(false);
    const g = await leastBallast(async (kg) => held(kg));
    expect(g).toBeGreaterThan(500);
    expect(g).toBeLessThan(3000);
    expect(g! % 10).toBe(0);
    expect(held(g!)).toBe(true);
    expect(held(g! - 10)).toBe(false);
    // a given weight is the one taken
    d.ballast[0].kg = 2000;
    expect(designDoc(d, 99).loads.filter((l) => l.name === 'Ballast B1').map((l) => l.value)).toEqual([9810, 9810]);
  }, 60000);

  /**
   * section A-A of the PERI training task (second generation): standards 2.0 m and 1.5 m apart, the
   * right one hanging on a UBK-2 150/200; UHV-2 ledgers, field 2.5 m | 3.0 m (b = 2.75 m), class 3 on
   * top of the left bay, class 5 on the right bay, decks without service load in between; indoors,
   * anchored on the left standard at the right bay
   */
  const sectionAA = () => {
    const d = emptyDesign();
    // indoors, no wind
    d.settings.outdoor = false;
    for (const x of [0, 2]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR-2 200', x, 1.4);
      place(d, 'UVR-2 200', x, 3.4);
      place(d, 'UVR-2 300', x, 5.9);
    }
    const deck = (work: boolean, cls: number) => ({ width: 2.5, width2: 3.0, sides: 2 as const, work, cls });
    const lo = place(d, 'UHV-2 200', 1, 0.32);
    lo.deck = undefined;
    place(d, 'UHV-2 200', 1, 2.32).deck = deck(false, 3);
    place(d, 'UHV-2 200', 1, 4.32).deck = deck(false, 3);
    const top = place(d, 'UHV-2 200', 1, 6.32);
    top.deck = deck(true, 3);
    d.parts.push({ id: 'R1', article: art('UVR-2 300').article, x: 3.5, z: 1.94 });
    const r2 = place(d, 'UHV-2 150', 2.75, 2.32);
    r2.deck = undefined;
    const r4 = place(d, 'UHV-2 150', 2.75, 4.32);
    r4.deck = deck(true, 5);
    d.parts.push({ id: 'G1', article: art('UBK-2 150/200').article, x: 3.5, z: 2.32, dir: -1 });
    const std = d.parts.find((p) => p.x === 0 && p.article === art('UVR-2 200').article && p.z > 2)!;
    d.anchors.push({ id: 'A1', part: std.id, z: 4.32, angle: 180 });
    const middle = d.parts.find((p) => p.x === 2 && p.article === art('UVR-2 200').article && p.z < 2)!;
    return { d, lo, top, r4, middle };
  };

  it('section A-A of the training task as calculated by hand: ledgers UHV-2, standard UVR-2, diagonal UBK-2', () => {
    const { d, top, r4, middle } = sectionAA();
    // load width (2.5 + 3.0) / 2 = 2.75 m
    expect(designDoc(d).loads.find((l) => l.id === `${top.id}.q`)!.value).toBeCloseTo(2000 * 2.75, 6);
    const r = solveBallast(d, 0);
    const worst = (part: string, check: string) => Math.max(...r.checks.filter((c) => c.part === part && c.check === check).map((c) => c.eta));
    // UHV-2: the reinforced ledger (lattice), the UHV table of the Tabellenbuch
    const { doc, loads, fixings, hanging } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc, { tol: 0.02 }), loads, [], { fixings, plane: true, hanging });
    expect(m.members.find((x) => x.part === top.id)!.ledger).toBe('uhv2');
    const qk = (p: Placed) => loads.filter((l) => l.parts[0] === p.id && l.dir === undefined).reduce((a, l) => a + l.value, 0);
    // v1 = (2.0 + 0.3) · 2.75 = 6.32 kN/m, zul. q = 13.6 kN/m (UHV-2 200): 46 %
    expect(qk(top) / ledgerZulQ('PLUS', true, 2)!).toBeCloseTo(6.325 / 13.6, 3);
    // v2 = (4.5 + 0.3) · 2.75 = 13.2 kN/m, zul. q = 19.8 kN/m (UHV-2 150): 67 %
    expect(qk(r4) / ledgerZulQ('PLUS', true, 1.5)!).toBeCloseTo(13.2 / 19.8, 3);
    // and the analysis finds no more in them than these (with the frame action) in service
    expect(r.checks.filter((c) => c.part === r4.id && c.check === 'ledger' && /Tabellenbuch/.test(c.detail ?? '')).every((c) => c.eta < 0.75)).toBe(true);
    // standard B: N = 27.87 kN by hand (decks only; here with the weight of the scaffold), zul. N for
    // the buckling length 2.0 m: κ·N_Rd / 1.5 = 24.6 kN (UVR-2, Ø48.3×2.7)
    const b = r.checks.filter((c) => c.part === middle.id && c.check === 'buckling').sort((x, y) => y.eta - x.eta)[0];
    expect(b.detail).toMatch(/L_cr = 2\.00 m/);
    expect(-b.N! / b.eta / 1.5 / 1e3).toBeCloseTo(24.6, 0);
    // (without diagonals about half of the moment of the bracket goes into the standards as a couple;
    // with the bracket held at both chords it is the force by hand: see below)
    expect(-b.N! / 1.5 / 1e3).toBeGreaterThan(27.87);
    expect(-b.N! / 1.5 / 1e3).toBeLessThan(27.87 * 1.2);
    // the left bay without diagonals: the middle standard sways at 2.32 m (held only at the base and
    // by the anchor at 4.32 m); in second order it loses its stability (the hand calculation takes
    // L_cr = 2.0 m, braced) — the forces above are those of the first order
    expect(r.combos.some((c) => c.name === 'A +x' && c.stability?.length)).toBe(true);
    // diagonal: A = 19.8 / 2 = 9.9 kN; one UBK-2 in tension: zul. V = 5.16 kN — not enough (192 %)
    expect(worst('G1', 'diagonal')).toBeGreaterThan(1.5);
    // anchored as drawn the left base does not lift off: it cannot overturn
    expect(r.bases.find((x) => x.part === d.parts[0].id)!.Vmin).toBeGreaterThan(0);
    expect(r.checks.some((c) => c.check === 'uplift')).toBe(false);
  });

  it('section A-A without the anchor: G min of the ballast as by hand (γ = 0.9 holding, the load where it overturns)', async () => {
    const { d, lo } = sectionAA();
    d.anchors = [];
    d.ballast = [{ id: 'B1', part: lo.id, x: 1, w: 0.8 }];
    const held = (kg: number, o: Partial<typeof DEFAULT_ANALYSIS> = {}, keep?: (l: { id: string }) => boolean) =>
      ballastHolds(solveBallast(d, kg, o, keep));
    // by hand about the middle base, without horizontal loads: 1.5 · (19.8 kN · 0.75 m) + 1.5 · weight
    // of the right side vs 0.9 · (3 decks 1.65 kN + scaffold left + G) · their levers: about 1.9 t
    const noH = (kg: number) => held(kg, { bows: false, sway: 0 }, (l) => !l.id.endsWith('.H'));
    const plain = await leastBallast(async (kg) => noH(kg), 50, 1000);
    expect(plain).toBeGreaterThan(1700);
    expect(plain).toBeLessThanOrEqual(2050);
    // with the notional horizontal load and the sway imperfection of EN 12811-1 more, under 3 t
    expect(held(plain!)).toBe(false);
    expect(held(3000)).toBe(true);
  }, 60000);

  /** forces of a section in every combination: sum of the horizontal reactions (bases and anchors), N */
  const reactions = (d: Design, o: Partial<typeof DEFAULT_ANALYSIS> = {}) => {
    const { doc, loads, fixings, hanging } = designDoc(d);
    const m = buildScaffoldModel(analyzeScaffold(doc, { tol: 0.02 }), loads, [], { fixings, plane: true, planLoads: false, capByArticle: true, hanging });
    const s = d.settings;
    const r = analyzeScaffoldModel(m, { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(d), outdoor: s.outdoor, qWork: s.outdoor ? WORK_WIND : 0, qMax: s.outdoor ? s.qMax : 0, dhb: 0, dhbLoad: 0, spliceNoTension: s.secured === false, dirs: ['x'], calm: true, gFavW: true, keep: true, ...o });
    const H = (name: string) => {
      const c = r.combos.find((x) => x.name === name)!;
      return m.bases.reduce((a, b) => a + c.reactions![b.sup], 0) + m.fixings.reduce((a, f) => a + f.sups.reduce((q, x) => q + (x.dir === 'x' ? c.reactions![x.sup] : 0), 0), 0);
    };
    const V = (name: string) => r.combos.find((x) => x.name === name)!.sumV;
    return { r, H, V, weight: designBom(d).reduce((a, b) => a + (b.kg ?? 0) * b.count, 0) * 9.81 };
  };

  /** a braced bay 2.0 m wide and 4 m high, decks 2.5 m at three levels, the top one in service */
  const tower = (o: { outdoor?: boolean; qMax?: number; bracket?: boolean; anchor?: boolean } = {}) => {
    const d = emptyDesign();
    d.settings.outdoor = !!o.outdoor;
    d.settings.qMax = o.qMax ?? 0;
    for (const x of [0, 2]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR-2 200', x, 1.4);
      place(d, 'UVR-2 200', x, 3.4);
    }
    const deck = (work: boolean) => ({ width: 2.5, width2: 2.5, sides: 2 as const, work, cls: 3 });
    const lo = place(d, 'UHV-2 200', 1, 0.32);
    lo.deck = deck(false);
    place(d, 'UHV-2 200', 1, 2.32).deck = deck(false);
    const top = place(d, 'UHV-2 200', 1, 4.32);
    top.deck = deck(true);
    const br = o.bracket ? place(d, 'UCM 75 mit Zapfen', 2.4, 4.32) : undefined;
    if (br) br.deck = deck(true);
    if (o.anchor !== false) d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === art('UVR-2 200').article && p.z > 2)!.id, z: 4.32, angle: 180 });
    [0.32, 2.32].forEach((z, i) => d.parts.push({ id: `X${i}`, article: art('UBK-2 200/200').article, x: 0, z, dir: 1, side: i === 0 ? -1 : 1 } as Placed));
    return { d, lo, top, br };
  };
  const LIN = { secondOrder: false, bows: false, sway: 0 };

  it('sums of the loads by hand: all of the deck load arrives (rigid ledger ends too), wind and notional load as EN 12811-1', () => {
    const { d } = tower({ outdoor: true, qMax: 600 });
    const { H, V, weight } = reactions(d, LIN);
    // decks 0.3 kN/m² · 2.5 m · 2.0 m at three levels, service load 2.0 kN/m² · 2.5 m · 2.0 m
    const [G, Q] = [3 * 1500 + weight, 10000];
    const near = (v: number, want: number) => expect(Math.abs(v / want - 1)).toBeLessThan(0.002);
    near(V('A +x'), 1.5 * (G + Q));
    near(V('A0 +x'), 1.5 * (G + Q));
    // out of service: a quarter of the service load of class 3; against overturning the weight with 0.9
    near(V('R +x'), 1.5 * (G + 0.25 * Q));
    near(V('S +x'), 0.9 * G);
    near(V('SA +x [–]'), 0.9 * G);
    // a day without wind: the notional load 0.3 kN (more than 2.5 % of 10 kN) on the level in service
    expect(Math.abs(H('A0 +x'))).toBeCloseTo(1.5 * 300, -1);
    expect(Math.abs(H('A0 −x'))).toBeCloseTo(1.5 * 300, -1);
    // working wind 0.2 kN/m² · 1.2: bands 0.4 m (in service) and 2 × 0.2 m over 2.5 m, and the tubes of
    // the section t; the maximum wind 0.6 kN/m²: bands 3 × 0.2 m, the tubes 3 t
    const t = Math.abs(H('A +x')) / 1.5 - 480;
    expect(t).toBeGreaterThan(80);
    expect(t).toBeLessThan(200);
    expect(Math.abs(H('A −x'))).toBeCloseTo(Math.abs(H('A +x')), -1);
    expect(Math.abs(H('R +x'))).toBeCloseTo(1.5 * (1080 + 3 * t), -1);
    expect(Math.abs(H('S −x'))).toBeCloseTo(1.5 * (1080 + 3 * t), -1);
  });

  it('the notional horizontal load goes with the service load of its deck: not there in the patterns without it', () => {
    const { d, top, br } = tower({ bracket: true });
    // 2.5 % of (10 kN on the bay + 3.75 kN on the bracket) = 344 N, shared by the service loads
    const lv = horizontalLoads(d).find((l) => l.notional > 0)!;
    expect(lv.notional).toBeCloseTo(343.75, 6);
    expect(lv.notionalBy.map((x) => [x.part.id, Math.round(x.F)])).toEqual([[top.id, 250], [br!.id, 94]]);
    expect(designDoc(d).loads.filter((l) => l.id.endsWith('.H')).map((l) => [l.id, l.parts[0], l.case, l.when])).toEqual([
      [`${top.id}.H`, top.id, 'Q', 'calm'],
      [`${br!.id}.H`, br!.id, 'Q', 'calm'],
    ]);
    const { H } = reactions(d, LIN);
    const lo = (name: string) => Math.abs(H(`SA +x ${name}`) - H(`SA −x ${name}`)) / 2;
    // no service load at all: no notional load; the bracket alone in service: its share only
    expect(lo('[–]')).toBeLessThan(1);
    const near = (v: number, want: number) => expect(Math.abs(v / want - 1)).toBeLessThan(0.015);
    near(lo(`[${br!.id}]`), 1.5 * 93.75);
    near(lo(`[${top.id}]`), 1.5 * 250);
    // the patterns: none, each deck alone, all but one, all
    const ids = d.parts.filter((p) => p.deck).map((p) => p.id);
    near(lo(`[${ids.join(' + ')}]`), 1.5 * 343.75);
    near(lo(`[${ids.filter((i) => i !== top.id).join(' + ')}]`), 1.5 * 93.75);
  });

  it('characteristic values: the same combinations with γ = 1.0 (forces for a hand check), the design values divided by 1.5', () => {
    const { d } = tower({ outdoor: true, qMax: 600 });
    const k = reactions(d, { ...LIN, characteristic: true });
    const dsg = reactions(d, LIN);
    const near = (v: number, want: number, tol = 0.002) => expect(Math.abs(v / want - 1)).toBeLessThan(tol);
    const [G, Q] = [3 * 1500 + k.weight, 10000];
    near(k.V('A +x'), G + Q);
    near(k.V('R +x'), G + 0.25 * Q);
    // favourable permanent loads 1.0 as well
    near(k.V('S +x'), G);
    near(k.V('SA +x [–]'), G);
    // first order: every force of A, A0 and R is about the design value / 1.5 (the stiffness of the
    // connections depends on their forces: not exactly)
    for (const c of ['A +x', 'A0 −x', 'R −x']) {
      near(k.H(c), dsg.H(c) / 1.5, 0.01);
      const bk = k.r.combos.find((x) => x.name === c)!;
      const bd = dsg.r.combos.find((x) => x.name === c)!;
      for (let i = 0; i < bk.reactions!.length; i++) if (Math.abs(bd.reactions![i]) > 100) near(bk.reactions![i], bd.reactions![i] / 1.5, 0.02);
    }
  });

  it('scaffold on one side or on both sides: chosen for all decks of the levels and brackets, and for new decks', () => {
    const { d, top, br } = tower({ bracket: true });
    expect(deckSpan(top)).toBeCloseTo(2.5, 6);
    const one = withSides(d, 1);
    expect(one.settings.sides).toBe(1);
    expect(one.parts.filter((p) => p.deck).every((p) => p.deck!.sides === 1)).toBe(true);
    expect(deckSpan(one.parts.find((p) => p.id === top.id)!)).toBeCloseTo(1.25, 6);
    expect(deckSpan(one.parts.find((p) => p.id === br!.id)!)).toBeCloseTo(1.25, 6);
    // parts without decks keep none
    expect(one.parts.filter((p) => !p.deck).length).toBe(d.parts.filter((p) => !p.deck).length);
    // new decks as chosen
    expect(newDeck(one).sides).toBe(1);
    expect(snap(one, art('UHV-2 200'), 1, 3.32)?.part.deck?.sides).toBe(1);
    expect(newDeck(withSides(one, 2)).sides).toBeUndefined();
    expect(withSides(one, 2).parts.filter((p) => p.deck).every((p) => deckSpan(p) === 2.5)).toBe(true);
    // the service load follows: half on one side
    const q = (x: Design) => designDoc(x).loads.find((l) => l.id === `${top.id}.q`)!.value;
    expect(q(one)).toBeCloseTo(q(d) / 2, 6);
  });

  /**
   * The training tasks by hand take the chord forces of the bracket at their levels (the standard only
   * in compression). An anchor at each of the two levels is that system: the forces are those by hand.
   */
  it('sections A-A and B with the bracket held at both chords: standard, diagonal, bases and anchors as by hand', () => {
    const worst = (r: ReturnType<typeof solveBallast>, part: string, check: string) => r.checks.filter((c) => c.part === part && c.check === check).sort((x, y) => y.eta - x.eta)[0];
    const second = (d: Design) => d.anchors.push({ id: 'A2', part: d.parts.find((p) => p.x === 0 && p.article === art('UVR-2 200').article && p.z < 2)!.id, z: 2.32, angle: 180 });
    {
      // A-A with the bottom level decked too (4 decks of 1.65 kN)
      const { d, lo, middle } = sectionAA();
      lo.deck = { width: 2.5, width2: 3.0, sides: 2, work: false, cls: 3 };
      second(d);
      const r = solveBallast(d, 0);
      expect(r.combos.every((c) => !c.stability?.length && c.converged)).toBe(true);
      // standard 2: N = 6.3 + 10.7 + 9.9 + 0.8 = 27.8 kN, zul. 24.6 kN: 113 % (here with the scaffold itself)
      const b = worst(r, middle.id, 'buckling');
      expect(-b.N! / 1.5e3).toBeGreaterThan(27.8);
      expect(-b.N! / 1.5e3).toBeLessThan(27.8 * 1.08);
      expect(b.eta).toBeGreaterThan(1.13);
      expect(b.eta).toBeLessThan(1.13 * 1.08);
      // UBK-2 150/200 in tension: 9.9 kN vertical, zul. V = 5.16 kN: 192 %
      expect(worst(r, 'G1', 'diagonal').eta).toBeGreaterThan(1.92 * 0.95);
      expect(worst(r, 'G1', 'diagonal').eta).toBeLessThan(1.92 * 1.03);
      // bases A = 8.8 kN, B = 28.6 kN (decks only)
      const [A, B] = [0, 2].map((x) => r.bases.find((q) => q.part === d.parts.find((p) => p.x === x)!.id)!.Vmax / 1.5e3);
      expect(A).toBeGreaterThan(8.8);
      expect(A).toBeLessThan(8.8 * 1.1);
      expect(B).toBeGreaterThan(28.6);
      expect(B).toBeLessThan(28.6 * 1.08);
      // the chords: 9.9 kN · 1.5 m / 2.0 m = 7.43 kN, each in its anchor
      for (const f of r.fixings) {
        expect(f.F / 1.5e3).toBeGreaterThan(7.43 * 0.9);
        expect(f.F / 1.5e3).toBeLessThan(7.43 * 1.15);
      }
    }
    {
      // task B: three levels, class 3 on the bay and on the bracket 1.5 m, its strut UBK-2 150/200 in compression
      const d = emptyDesign();
      d.settings.outdoor = false;
      for (const x of [0, 2]) {
        place(d, 'UJB 38-50/30', x, 0);
        place(d, 'UVB 24', x, 0.3);
        place(d, 'UVR-2 200', x, 1.4);
        place(d, 'UVR-2 200', x, 3.4);
      }
      const deck = (work: boolean) => ({ width: 2.5, width2: 3.0, sides: 2 as const, work, cls: 3 });
      place(d, 'UHV-2 200', 1, 0.32).deck = deck(false);
      place(d, 'UHV-2 200', 1, 2.32).deck = deck(false);
      place(d, 'UHV-2 200', 1, 4.32).deck = deck(true);
      d.parts.push({ id: 'R1', article: art('UVR-2 100').article, x: 3.5, z: 3.94 });
      place(d, 'UHV-2 150', 2.75, 4.32).deck = deck(true);
      d.parts.push({ id: 'G1', article: art('UBK-2 150/200').article, x: 2, z: 2.32, dir: 1 });
      d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === art('UVR-2 200').article && p.z > 2)!.id, z: 4.32, angle: 180 });
      second(d);
      const middle = d.parts.find((p) => p.x === 2 && p.article === art('UVR-2 200').article && p.z < 2)!;
      const r = solveBallast(d, 0);
      expect(r.combos.every((c) => !c.stability?.length && c.converged)).toBe(true);
      // UBK-2 in compression: 0.75 m · 2.75 m · 2.3 kN/m² = 4.7 kN, zul. 4.79 kN: 98 %
      expect(worst(r, 'G1', 'diagonal').eta).toBeGreaterThan(0.98 * 0.93);
      expect(worst(r, 'G1', 'diagonal').eta).toBeLessThan(0.98 * 1.03);
      // standard: N = 16.6 kN, zul. 24.6 kN: 67 %
      const b = worst(r, middle.id, 'buckling');
      expect(-b.N! / 1.5e3).toBeGreaterThan(16.6);
      expect(-b.N! / 1.5e3).toBeLessThan(16.6 * 1.08);
      // bases A = 8.0 kN, B = 17.4 kN
      const [A, B] = [0, 2].map((x) => r.bases.find((q) => q.part === d.parts.find((p) => p.x === x)!.id)!.Vmax / 1.5e3);
      expect(A).toBeGreaterThan(8.0);
      expect(A).toBeLessThan(8.0 * 1.06);
      expect(B).toBeGreaterThan(17.4);
      expect(B).toBeLessThan(17.4 * 1.08);
    }
  }, 120000);

  it('free-standing section with ballast on the bottom ledger: joints secured by default; contact joints open and it overturns', async () => {
    const { d, lo } = sectionAA();
    expect(d.settings.secured).toBe(true);
    // outdoors, not anchored, the left bay braced over its height (as the user ran it)
    d.settings.outdoor = true;
    d.anchors = [];
    for (const [i, z] of [0.32, 2.32, 4.32].entries()) d.parts.push({ id: `X${i}`, article: '133445', x: 0, z, dir: 1, side: i === 0 ? -1 : 1 } as Placed);
    d.ballast = [{ id: 'B1', part: lo.id, x: 1, w: 0.8 }];
    const ok = (r: ReturnType<typeof solveBallast>) => ballastHolds(r);
    const g = (await leastBallast(async (kg) => ok(solveBallast(d, kg))))!;
    // about 2.8 t with the pattern of the service loads (right bay loaded, left decks empty) and the wind
    expect(g).toBeGreaterThan(2400);
    expect(g).toBeLessThan(3200);
    // secured: the left standard holds the ballast by tension in its joint with the base collar; stable,
    // displacements of centimetres, what fails is what fails by hand (diagonal UBK-2 192 %)
    const r = solveBallast(d, g);
    expect(r.combos.some((c) => c.stability?.length)).toBe(false);
    expect(Math.max(...r.combos.map((c) => c.dh))).toBeLessThan(0.08);
    expect(Math.max(...r.checks.filter((c) => c.part === 'G1' && c.check === 'diagonal').map((c) => c.eta))).toBeGreaterThan(1.5);
    // the ledger under the ballast carries no decks: its top chord is not held sideways and buckles
    // (PERI ForceControl, 3.1: N_b,Rd of the top chord of UHV-2 200 = 37.3 kN); nothing else is beyond 250 %
    const chord = r.checks.filter((c) => c.part === lo.id && c.check === 'ledger' && /Obergurt/.test(c.detail ?? ''));
    expect(Math.max(...chord.map((c) => c.eta))).toBeGreaterThan(1);
    expect(Math.max(...r.checks.filter((c) => !chord.includes(c)).map((c) => c.eta))).toBeLessThan(2.5);
    // contact joints (as PERI ForceControl): the joint above the ballast opens, the scaffold above
    // overturns — reported as such, not as a lack of diagonals
    const f = solveBallast(d, g, { spliceNoTension: true });
    const lost = f.combos.filter((c) => c.stability?.length);
    expect(lost.length).toBeGreaterThan(0);
    expect(lost.every((c) => c.openJoints?.length)).toBe(true);
    const a = assessScaffold({ issues: [], result: f });
    expect(a.todo[0].key).toBe('jointOpen');
    expect(a.todo.some((t) => t.key === 'stabilityLost')).toBe(false);
    expect(String(a.todo[0].params!.names).length).toBeLessThan(80);
  }, 120000);

  it('a standard on a spigot on a ledger: the force across the spigot and the bearing force of the receiver UHA', () => {
    const run = (spigot: string) => {
      const d = emptyDesign();
      d.settings.outdoor = false;
      for (const x of [0, 2]) {
        place(d, 'UJB 38-50/30', x, 0);
        place(d, 'UVB 24', x, 0.3);
        place(d, 'UVR-2 200', x, 1.4);
      }
      const lv = [...new Set(rosettes(d).map((q) => q.z))].sort((a, b) => a - b);
      const z = lv.find((v) => v > 1.9)!;
      place(d, 'UH-2 200', 1, lv[0]);
      place(d, 'UHV-2 200', 1, z);
      const s = place(d, spigot, 1, z + 0.05);
      const on = place(d, 'UVR-2 100', s.x, z + 0.3);
      // held at its top, pushed sideways at half its height: half of 1.5 × 3 kN goes through the spigot
      d.loads = [
        { id: 'P1', part: on.id, x: on.x, z: on.z + 0.4, F: 3000, case: 'Q', dir: 'x' },
        { id: 'P2', part: on.id, x: on.x, z: on.z + 0.8, F: 5000, case: 'Q' },
      ];
      d.anchors.push({ id: 'A1', part: d.parts.find((p) => p.x === 0 && p.article === art('UVR-2 200').article)!.id, z, angle: 180 });
      d.anchors.push({ id: 'A2', part: on.id, z: on.z + 0.8, angle: 180 });
      const r = solveBallast(d, 0);
      expect(r.combos.every((c) => c.ok && c.converged && !c.stability?.length)).toBe(true);
      return r.checks.filter((c) => c.part === on.id && c.check === 'joint');
    };
    // the spigot bolted to the ledger: F_H,Rd = 7.5 kN
    const bolted = run('UH-Zapfen-2');
    expect(bolted).toHaveLength(1);
    expect(bolted[0].detail).toMatch(/^Zapfen: F_H = 2\.\d+ kN, F_H,Rd = 7\.5 kN/);
    expect(bolted[0].eta * 7.5).toBeGreaterThan(2.2);
    expect(bolted[0].eta * 7.5).toBeLessThan(2.6);
    // the receiver UHA-2 half with spigot: its bearing force governs (1.5 × 5 kN and the weight, of 12.7 kN)
    const uha = run('UHA-2 Halb m. Zapfen');
    expect(uha[0].detail).toMatch(/^UHA mit Zapfen: V_z = 7\.\d+ kN, V_z,Rd = 12\.7 kN/);
    expect(uha[0].eta).toBeGreaterThan(0.58);
    expect(uha[0].eta).toBeLessThan(0.62);
  }, 120000);

  it('least ballast: none needed, found to the step, or not enough up to the limit', async () => {
    expect(await leastBallast(async () => true)).toBe(0);
    expect(await leastBallast(async (kg) => kg >= 1234)).toBe(1240);
    expect(await leastBallast(async (kg) => kg >= 251)).toBe(260);
    expect(await leastBallast(async () => false)).toBeNull();
  });

  it('decks on both sides of a ledger: half of each field; on one side: half of one field', () => {
    const { d, up } = portal('UH 150 Plus', { cls: 3, b: 2.5 });
    const load = (c: 'g' | 'q') => designDoc(d).loads.find((l) => l.id === `${up.id}.${c}`)!.value;
    const level = () => horizontalLoads(d).find((h) => Math.abs(h.z - up.z) < 0.01)!;
    // without sides given: both sides, fields of the same width (as before)
    expect(deckSpan(up)).toBeCloseTo(2.5, 9);
    expect(load('q')).toBeCloseTo(2000 * 2.5, 6);
    const notional = level().notional;
    up.deck!.sides = 2;
    up.deck!.width2 = 3.07;
    expect(deckSpan(up)).toBeCloseTo((2.5 + 3.07) / 2, 9);
    expect(load('g')).toBeCloseTo(d.settings.g * 2.785, 6);
    expect(load('q')).toBeCloseTo(2000 * 2.785, 6);
    // the end frame of a row: the decks of one field, half of them on this ledger
    up.deck!.sides = 1;
    expect(deckSpan(up)).toBeCloseTo(1.25, 9);
    expect(load('q')).toBeCloseTo(2000 * 1.25, 6);
    expect(level().notional).toBeLessThanOrEqual(notional);
  });

  it('horizontal loads: outdoors never less than indoors; the maximum wind acts on the field width', () => {
    const H = (o: Parameters<typeof portal>[1]) => horizontalLoads(portal('UH 200 Plus', { cls: 6, b: 3, ...o }).d)[0];
    const indoor = H({ outdoor: false });
    // 2.5 % of 6 kN/m² · 3 m · 2 m
    expect(indoor).toMatchObject({ windWork: 0, windMax: 0 });
    expect(indoor.notional).toBeCloseTo(900, 6);
    const outdoor = H({ outdoor: true });
    // working wind 0.2 kN/m² · 1.2 on the band 0.4 m · 3 m; the notional load for the day without wind
    expect(outdoor.windWork).toBeCloseTo(288, 6);
    expect(outdoor.notional).toBeCloseTo(900, 6);
    expect(H({ outdoor: true, qMax: 1000 }).windMax).toBeCloseTo(720, 6);
    // the sway of the frame without bracing: outdoors at least as indoors, more with the maximum wind
    const dh = (o: Parameters<typeof portal>[1], combo = 'A') =>
      Math.max(0, ...solve(portal('UH 200 Plus', { cls: 3, b: 1.5, anchor: false, ...o }).d).combos.filter((c) => c.name.startsWith(combo)).map((c) => c.dh));
    expect(dh({ outdoor: true })).toBeGreaterThanOrEqual(dh({ outdoor: false }) * 0.999);
    // out of service: the sway grows with the maximum wind
    expect(dh({ outdoor: true, qMax: 500 }, 'R')).toBeGreaterThan(0.001);
    expect(dh({ outdoor: true, qMax: 1000 }, 'R')).toBeGreaterThan(dh({ outdoor: true, qMax: 500 }, 'R') * 1.3);
  });

  it('outdoors no check, node or joint is used less than indoors (a day without wind is a case of its own)', () => {
    // the frame of the report: two levels decked 3 m wide, class 3, with and without an anchor
    const frame = (ledger: string, anchor: boolean, cls: number) => {
      const { d } = portal(ledger, { cls, b: 3, anchor });
      d.parts.find((p) => p.article === art(ledger).article && !p.deck)!.deck = { width: 3, work: false, cls };
      return d;
    };
    const best = (r: ReturnType<typeof solve>) => {
      const m = new Map<string, number>();
      for (const c of r.checks) m.set(`${c.part} ${c.check}`, Math.max(m.get(`${c.part} ${c.check}`) ?? 0, c.eta));
      for (const c of r.points ?? []) m.set(`${c.check} @${c.node}`, Math.max(m.get(`${c.check} @${c.node}`) ?? 0, c.eta));
      return m;
    };
    for (const ledger of ['UH 200 Plus', 'UHV 200 Plus'])
      for (const anchor of [false, true])
        for (const cls of [3, 6]) {
          const d = frame(ledger, anchor, cls);
          const tag = `${ledger}, anchor ${anchor}, class ${cls}`;
          const indoor = solve({ ...d, settings: { ...d.settings, outdoor: false } });
          const outdoor = solve({ ...d, settings: { ...d.settings, outdoor: true } });
          const storm = solve({ ...d, settings: { ...d.settings, outdoor: true, qMax: 1000 } });
          // indoors: the notional load only; outdoors the same combinations as A0 beside those with wind
          expect(indoor.combos.map((c) => c.name)).toEqual(['A +x', 'A −x']);
          expect(outdoor.combos.map((c) => c.name)).toEqual(['A +x', 'A −x', 'A0 +x', 'A0 −x']);
          const [bi, bo, bs] = [best(indoor), best(outdoor), best(storm)];
          expect(bi.size, tag).toBeGreaterThan(8);
          for (const [k, eta] of bi) expect(bo.get(k) ?? 0, `${tag}: ${k}`).toBeGreaterThanOrEqual(eta - 1e-6);
          for (const [k, eta] of bo) expect(bs.get(k) ?? 0, `${tag}, maximum wind: ${k}`).toBeGreaterThanOrEqual(eta - 1e-6);
          // and the sway
          const dh = (r: ReturnType<typeof solve>) => Math.max(...r.combos.map((c) => c.dh));
          expect(dh(outdoor), tag).toBeGreaterThanOrEqual(dh(indoor) - 1e-9);
          expect(dh(storm), tag).toBeGreaterThanOrEqual(dh(outdoor) - 1e-9);
        }
  });

  it('brackets UCM at the permissible loads of the PERI Tabellenbuch: line load and a standard on the tip', () => {
    const run = (b: number, post: boolean) => {
      const { d, up } = portal('UH 100 Plus', { cls: 3, b: 1 });
      const br = place(d, 'UCM 50 mit Zapfen', 1.3, up.z);
      br.deck = { width: b, work: true, cls: 3 };
      if (post) place(d, 'UVR 100', 1.5, up.z + 0.8);
      const r = solve(d);
      return r.checks.find((c) => c.part === br.id && c.check === 'bracket')!;
    };
    // zul. q = 15.1 kN/m: (2.0 + 0.3) kN/m² over 15.1 / 2.3 m
    const full = run(15.1 / 2.3, false);
    expect(full.detail).toContain('Tabellenbuch');
    expect(full.eta).toBeGreaterThan(0.97);
    expect(full.eta).toBeLessThan(1.08);
    // a standard on the spigot adds its weight as a single load at the tip (zul. F = 3.58 kN)
    expect(run(15.1 / 2.3, true).eta).toBeGreaterThan(full.eta + 0.005);
    expect(run(2.5, false).eta).toBeLessThan(0.45);
  });

  it('shear force of the ledger for the diagram: q · L / 2 at its ends', () => {
    const { d, up } = portal('UH 200 Plus', { cls: 3, b: 1.5 });
    const r = solve(d);
    const s = r.shear!.find((x) => x.part === up.id)!;
    // design load (2.0 + 0.3) · 1.5 · 1.5 kN/m plus the self weight, over about 1.95 m
    const V = (2300 * 1.5 * 1.5 * 1.95) / 2;
    expect(Math.abs(s.V0)).toBeGreaterThan(V * 0.95);
    expect(Math.abs(s.V0)).toBeLessThan(V * 1.1);
    expect(Math.sign(s.V0)).toBe(-Math.sign(s.V1));
    expect(r.shear!.some((x) => x.kind === 'standard')).toBe(true);
  });

  it('the catalogue shows the second generation by default (and the parts without a generation); the example is built from it', () => {
    const gen = (id: string) => FAMILIES.find((f) => f.id === id)!.gen;
    expect(DEFAULT_FAMILIES.some((f) => gen(f) === 1)).toBe(false);
    expect(FAMILIES.filter((f) => f.gen === 2).every((f) => DEFAULT_FAMILIES.includes(f.id))).toBe(true);
    expect(FAMILIES.filter((f) => !f.gen).every((f) => DEFAULT_FAMILIES.includes(f.id))).toBe(true);
    const ex = exampleDesign();
    expect(ex.parts.every((p) => DEFAULT_FAMILIES.includes(CATALOG.find((c) => c.article === p.article)!.family))).toBe(true);
    expect(designIssues(ex).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('second generation parts as the approval Z-8.22-863: UVH-2 125, base standards UVB 25 / 50, UH-2 33 / 67, jacks', () => {
    expect(art('UVH-2 125').rosettes).toEqual([0.13, 0.38, 0.63, 0.88, 1.13]);
    expect(art('UVH 125').rosettes).toEqual([0.13, 0.38, 0.63, 0.88, 1.13]);
    expect(art('UVH-2 150').rosettes).toEqual([0.38, 0.88, 1.38]);
    expect(art('UJB 38-80/55')).toMatchObject({ L: 0.805, ext: 0.6 });
    expect(art('UJB 38-50/30').ext).toBe(0.35);
    for (const [name, L] of [['UH-2 33', 0.33], ['UH-2 67', 0.67]] as const) expect(art(name)).toMatchObject({ L, kind: 'ledger', family: 'UH-2' });
    // a standard on UVB 25 / UVB 50 keeps the 0.5 m grid of the rosettes
    for (const [base, top] of [['UVB 25', 0.25], ['UVB 50', 0.5]] as const) {
      const d = emptyDesign();
      place(d, 'UJB 38-50/30', 0, 0);
      const b = place(d, base, 0, 0.3);
      const s = place(d, 'UVR-2 200', 0, 1.4);
      expect(s.z).toBeCloseTo(b.z + top, 3);
      const z = rosettes(d).map((r) => r.z);
      for (let i = 1; i < z.length; i++) expect(z[i] - z[i - 1]).toBeCloseTo(art(base).rosettes!.length > 1 && i === 1 ? 0.25 : 0.5, 3);
      expect(designBom(d).find((r) => r.article === art(base).article)?.kg).toBe(base === 'UVB 25' ? 2.26 : 3.58);
    }
  });

  it('parts list of the section', () => {
    const bom = designBom(facade());
    expect(bom.find((r) => r.article === '100009')).toMatchObject({ count: 4, kg: 10 });
    expect(bom.find((r) => r.article === '114629')?.count).toBe(3);
  });
});

describe('designer: where the analysis puts ballast', () => {
  const deck = (width: number, work: boolean, cls = 3, sides?: 1) => ({ width, width2: width, work, cls, ...(sides ? { sides } : {}) });
  /** a section drawn by a user: a bay of 2.0 m (class 6) hanging on a strut beside a braced bay */
  const section = (): Design => ({
    name: '',
    parts: [
      { id: 'J1', article: '100411', x: 0, z: 0, ext: 0.2 }, { id: 'B1', article: '100014', x: 0, z: 0.2 },
      { id: 'J3', article: '100411', x: 2.5, z: 0, ext: 0.2 }, { id: 'B3', article: '100014', x: 2.5, z: 0.2 }, { id: 'S3', article: '132234', x: 2.5, z: 0.44 },
      { id: 'J4', article: '100411', x: 5, z: 0, ext: 0.2 }, { id: 'B4', article: '100014', x: 5, z: 0.2 }, { id: 'S4', article: '132234', x: 5, z: 0.44 },
      { id: 'SP', article: '130681', x: 1, z: 0.32 }, { id: 'S2', article: '132234', x: 1, z: 0.44 },
      { id: 'S5', article: '132229', x: 7, z: 0.94 },
      { id: 'UHV', article: '137030', x: 0, z: 0.32, deck: deck(3, true) },
      { id: 'LTL', article: '132010', x: 1, z: 2.32, deck: deck(2.5, true) },
      { id: 'LTM', article: '132025', x: 2.5, z: 2.32, deck: deck(3, false) },
      { id: 'LBM', article: '132025', x: 2.5, z: 0.32, deck: deck(3, false) },
      { id: 'LTR', article: '132016', x: 5, z: 2.32, deck: deck(3, true, 6, 1) },
      { id: 'DM', article: '133454', x: 2.5, z: 0.32, dir: 1 },
      { id: 'DR', article: '133445', x: 5, z: 0.32, dir: 1 },
    ],
    anchors: [],
    ballast: [],
    loads: [],
    settings: { loadClass: 3, g: 300, field: 2.5, outdoor: false, qMax: 0, secured: true },
  });

  it('beside each support that lifts, the least weight; a support lifting with it gets one too', async () => {
    const d = section();
    // stand-in analysis: J3 lifts without ballast beside it or below 400 kg; once it is held J1 lifts,
    // without ballast beside it or below 600 kg
    const runOf = (dd: Design, kg: number) => {
      const xs = (dd.ballast ?? []).map((b) => b.x);
      const j3 = !xs.some((x) => x > 1) || kg < 400;
      const j1 = !xs.some((x) => x < 1) || kg < 600;
      return { checks: [], bases: ['J1', 'J3', 'J4'].map((p) => ({ part: p, Vmax: p === 'J4' ? 30e3 : 10e3, lifted: p === 'J3' ? j3 : p === 'J1' ? j1 && !j3 : false })) };
    };
    const plan = await planBallast(d, runOf(d, 0), async (dd, kg) => runOf(dd, kg));
    // (first J3 alone: J1 lifts even with 51200 kg there, so J1 is added)
    expect(plan!.map((b) => [b.part, b.x, b.at, b.kg])).toEqual([
      ['UHV', 2.1, 2.5, 600],
      ['UHV', 0.4, 0, 600],
    ]);
    // nothing lifts: no plan
    expect(await planBallast(d, { checks: [], bases: [{ part: 'J1', Vmax: 1 }] }, async (dd, kg) => runOf(dd, kg))).toBeNull();
  });

  it('the frame analysis of the section: its supports lift; with the ballast found they hold', async () => {
    const d = section();
    const solve = async (dd: Design, kg?: number) => {
      const opt = { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(dd), outdoor: false, qWork: 0, qMax: 0, dhb: 0, dhbLoad: 0, dirs: ['x' as const], calm: true, gFavW: true };
      const { doc, loads, fixings, hanging, bolted } = designDoc(dd, kg);
      return analyzeScaffoldModel(buildScaffoldModel(analyzeScaffold(doc, { tol: 0.02 }), loads, [], { fixings, plane: true, planLoads: false, capByArticle: true, hanging, bolted }), opt);
    };
    const r = await solve(d);
    expect(ballastHolds(r)).toBe(false);
    const plan = (await planBallast(d, r, solve))!;
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((b) => b.part === 'UHV' && b.kg > 0 && b.kg < 1000)).toBe(true);
    expect(ballastHolds(await solve({ ...d, ballast: plan.map((b, i) => ({ id: `B${i + 1}`, part: b.part, x: b.x, w: b.w, kg: b.kg })) }))).toBe(true);
  }, 60000);
});
