import { describe, expect, it } from 'vitest';
import { ledgerZul } from '../scaffold/upflex';
import { CATALOG } from './catalog';
import { emptyDesign, rosettes, snap, type Design, type Placed } from './design';
import { simpleCheck, type SimpleResult } from './simple';

const art = (name: string) => CATALOG.find((c) => c.name === name)!;
/** a part placed where it snaps near the point (with the parts set with it) */
function place(d: Design, name: string, px: number, pz: number): Placed {
  const c = snap(d, art(name), px, pz);
  if (!c) throw new Error(`no snap for ${name} at ${px}, ${pz}`);
  const out: Placed[] = [c.part, ...(c.extra ?? [])].map((p, i) => ({ ...p, id: `D${d.parts.length + 1 + i}` }));
  d.parts.push(...out);
  return out[0];
}
const check = (r: SimpleResult, part: string, kind: string) => r.checks.find((c) => c.part === part && c.check === kind)!;
const base = (r: SimpleResult, x: number) => {
  const b = r.bases.find((q) => q.x === x)!;
  return (b.G + b.Q) / 1e3;
};

/** two standards 2.0 m apart on jacks and base standards, `n` standards UVR-2 200 high */
function frame(d: Design, n: number, xs = [0, 2]) {
  for (const x of xs) {
    place(d, 'UJB 38-50/30', x, 0);
    place(d, 'UVB 24', x, 0.3);
    for (let i = 0; i < n; i++) place(d, 'UVR-2 200', x, 1.4 + 2 * i);
  }
}

/**
 * section A-A of the PERI training task: standards 2.0 m apart, a bracket of 1.5 m on a UBK-2 150/200
 * (its post hanging on the diagonal), UHV-2 ledgers, load width (2.5 + 3.0) / 2 = 2.75 m; class 3 on
 * top of the bay, class 5 on the bracket, decks without service load in between
 */
function sectionAA(bottomDeck = false) {
  const d = emptyDesign();
  d.settings.outdoor = false;
  frame(d, 2);
  for (const x of [0, 2]) place(d, 'UVR-2 300', x, 5.9);
  const deck = (work: boolean, cls: number) => ({ width: 2.5, width2: 3.0, sides: 2 as const, work, cls });
  const lo = place(d, 'UHV-2 200', 1, 0.32);
  lo.deck = bottomDeck ? deck(false, 3) : undefined;
  place(d, 'UHV-2 200', 1, 2.32).deck = deck(false, 3);
  place(d, 'UHV-2 200', 1, 4.32).deck = deck(false, 3);
  const top = place(d, 'UHV-2 200', 1, 6.32);
  top.deck = deck(true, 3);
  d.parts.push({ id: 'R1', article: art('UVR-2 300').article, x: 3.5, z: 1.94 });
  place(d, 'UHV-2 150', 2.75, 2.32).deck = undefined;
  const r4 = place(d, 'UHV-2 150', 2.75, 4.32);
  r4.deck = deck(true, 5);
  d.parts.push({ id: 'G1', article: art('UBK-2 150/200').article, x: 3.5, z: 2.32, dir: -1 });
  const std = (x: number, low: boolean) => d.parts.find((p) => p.x === x && p.article === art('UVR-2 200').article && (low ? p.z < 2 : p.z > 2))!;
  d.anchors.push({ id: 'A1', part: std(0, false).id, z: 4.32, angle: 180 });
  return { d, lo, top, r4, middle: std(2, true), left: std(0, true) };
}

describe('designer: the simple check with the tables of PERI', () => {
  it('section A-A as calculated by hand: ledgers, standard, strut, supports', () => {
    const { d, top, r4, middle } = sectionAA(true);
    // by hand the weight of the scaffold itself is left out
    const r = simpleCheck(d, { selfWeight: false });
    // v1 = (2.0 + 0.3) · 2.75 = 6.32 kN/m, zul q = 13.6 kN/m (UHV-2 200): 46 %
    expect(check(r, top.id, 'ledger')).toMatchObject({ sym: 'q', zul: 13600, note: 'ledgerQ' });
    expect(check(r, top.id, 'ledger').load).toBeCloseTo(6325, 6);
    expect(check(r, top.id, 'ledger').eta).toBeCloseTo(6.325 / 13.6, 6);
    // v2 = (4.5 + 0.3) · 2.75 = 13.2 kN/m, zul q = 19.8 kN/m (UHV-2 150): 67 %
    expect(check(r, r4.id, 'ledger').eta).toBeCloseTo(13.2 / 19.8, 6);
    // standard 2: N = 6.3 + 10.7 + 9.9 + 0.8 = 27.8 kN, zul N = 24.6 kN for 2.0 m (Tabellenbuch p. 12): 113 %
    const s = check(r, middle.id, 'standard');
    expect(s.load / 1e3).toBeCloseTo(27.77, 1);
    expect(s.zul / 1e3).toBeCloseTo(24.6, 1);
    expect(s.params).toMatchObject({ Lcr: 2 });
    expect(s.eta).toBeCloseTo(1.13, 2);
    // the post of the bracket hangs on the UBK-2 150/200: A = 19.8 / 2 = 9.9 kN, zul V = 5.16 kN: 192 %
    const g = check(r, 'G1', 'diagonal');
    expect(g.note).toBe('tension');
    expect(g.params!.V).toBeCloseTo(9900, 6);
    expect(g.eta).toBeCloseTo(1.92, 2);
    // supports A = 8.8 kN, B = 28.6 kN
    expect(base(r, 0)).toBeCloseTo(8.8, 1);
    expect(base(r, 2)).toBeCloseTo(28.6, 1);
    // the chords of the bracket: 9.9 kN · 1.5 m / 2.0 m = 7.43 kN at 4.32 m and 2.32 m
    expect(r.thrusts).toHaveLength(1);
    expect(r.thrusts[0]).toMatchObject({ part: 'G1', on: d.parts.find((p) => p.x === 2 && p.z > 2 && p.z < 3)!.id, zTop: 4.32, zBottom: 2.32, held: false });
    expect(r.thrusts[0].H / 1e3).toBeCloseTo(7.425, 6);
    expect(r.maxEta).toBeCloseTo(g.eta, 9);
    expect(r.eta.get('G1')).toBeCloseTo(g.eta, 9);
    // all the loads arrive at the supports
    expect(r.bases.reduce((a, b) => a + b.G + b.Q, 0)).toBeCloseTo(r.sumG + r.sumQ, 3);
    expect(r.issues).toEqual([]);
    // with its own weight a little more everywhere
    const w = simpleCheck(d);
    expect(check(w, middle.id, 'standard').load).toBeGreaterThan(s.load);
    expect(check(w, middle.id, 'standard').load).toBeLessThan(s.load * 1.05);
    expect(w.bases.reduce((a, b) => a + b.G + b.Q, 0)).toBeCloseTo(w.sumG + w.sumQ, 3);
    // the ledgers are compared with the loads on them, without their own weight
    expect(check(w, top.id, 'ledger').load).toBeCloseTo(6325, 6);
  });

  it('section A-A: it overturns about the middle support; anchors or the least ballast hold it', () => {
    const { d, lo, left } = sectionAA();
    const r = simpleCheck(d, { selfWeight: false });
    // about the support at 2.0 m: 1.5 · 19.8 kN · 0.75 m = 22.3 kNm against 0.9 · 3 decks of 1.65 kN · 1.0 m
    const tip = r.stability.tips.find((t) => t.side === 'right')!;
    expect(tip.x).toBe(2);
    expect(tip.over / 1e3).toBeCloseTo(1.5 * 19.8 * 0.75, 3);
    expect(tip.hold / 1e3).toBeCloseTo(0.9 * 3 * 1.65, 3);
    expect(r.stability.tips.find((t) => t.side === 'left')!.over).toBe(0);
    // held by its anchor: what is missing over its height
    expect(r.stability.state).toBe('anchors');
    expect(r.anchors.get('A1')! / 1e3).toBeCloseTo((22.275 - 4.455) / 4.32, 3);
    // an anchor in each level of the bracket takes its chord force (design value), as by hand
    d.anchors.push({ id: 'A2', part: left.id, z: 2.32, angle: 180 });
    const two = simpleCheck(d, { selfWeight: false });
    expect(two.thrusts[0]).toMatchObject({ held: true, anchors: ['A1', 'A2'] });
    expect(two.anchors.get('A2')! / 1e3).toBeCloseTo(1.5 * 7.425, 2);
    // a resistance given for the anchor is compared with it
    d.anchors[1].limit = 9100 * 1.5;
    expect(check(simpleCheck(d, { selfWeight: false }), 'A2', 'anchor').eta).toBeCloseTo(7.425 / 9.1, 2);
    // without anchors it overturns; what would hold it
    d.anchors = [];
    const free = simpleCheck(d, { selfWeight: false });
    expect(free.stability.state).toBe('fails');
    expect(free.stability.missing / 1e3).toBeCloseTo(17.82, 2);
    expect(free.stability.suggest).toMatchObject({ ballastX: 0, ballastKg: 1010 });
    // where to put it: on the bottom ledger beside the far support, as near to it as it fits
    expect(free.ballastPlan).toHaveLength(1);
    expect(free.ballastPlan[0]).toMatchObject({ part: lo.id, x: 0.4, w: 0.8, at: 0, why: 'tip' });
    // put there it holds the section
    const put = simpleCheck({ ...d, ballast: free.ballastPlan.map((b, i) => ({ id: `B${i + 1}`, part: b.part, x: b.x, w: b.w, kg: b.kg })) }, { selfWeight: false });
    expect(put.stability.state).toBe('ballast');
    expect(put.ballastPlan).toEqual([]);
    // ballast on the bottom ledger: G min by hand 1855 kg at the lever 1.0 m, 3700 kg at 0.5 m
    for (const [x, hand] of [[1, 1855], [1.5, 3700]]) {
      d.ballast = [{ id: 'B1', part: lo.id, x, w: 0.8 }];
      const g = simpleCheck(d, { selfWeight: false }).stability;
      expect(g.state).toBe('ballast');
      expect(g.gmin!).toBeGreaterThan(hand);
      expect(g.gmin!).toBeLessThan(hand * 1.1);
      // the weight of the scaffold helps to hold it
      const own = simpleCheck(d).stability.gmin!;
      expect(own).toBeLessThan(g.gmin!);
      expect(own).toBeGreaterThan(hand);
      // that weight holds, 10 kg less do not
      d.ballast[0].kg = own;
      expect(simpleCheck(d).stability.state).toBe('ballast');
      d.ballast[0].kg = own - 10;
      expect(simpleCheck(d).stability.state).toBe('fails');
    }
    // a ballast on the side it overturns to holds nothing
    const r4 = d.parts.find((p) => p.article === art('UHV-2 150').article && p.z > 4)!;
    d.ballast = [{ id: 'B1', part: r4.id, x: 2.75, w: 0.8 }];
    expect(simpleCheck(d).stability.gmin).toBeNull();
  });

  it('task B of the training: the strut UBK-2 in compression, the standard, the supports, G min', () => {
    const d = emptyDesign();
    d.settings.outdoor = false;
    frame(d, 2);
    const deck = (work: boolean) => ({ width: 2.5, width2: 3.0, sides: 2 as const, work, cls: 3 });
    const lo = place(d, 'UHV-2 200', 1, 0.32);
    lo.deck = deck(false);
    place(d, 'UHV-2 200', 1, 2.32).deck = deck(false);
    place(d, 'UHV-2 200', 1, 4.32).deck = deck(true);
    d.parts.push({ id: 'R1', article: art('UVR-2 100').article, x: 3.5, z: 3.94 });
    place(d, 'UHV-2 150', 2.75, 4.32).deck = deck(true);
    d.parts.push({ id: 'G1', article: art('UBK-2 150/200').article, x: 2, z: 2.32, dir: 1 });
    const middle = d.parts.find((p) => p.x === 2 && p.article === art('UVR-2 200').article && p.z < 2)!;
    const r = simpleCheck(d, { selfWeight: false });
    // UBK-2 in compression: 0.75 m · 2.75 m · 2.3 kN/m² = 4.74 kN, zul 4.79 kN: 98 %
    expect(check(r, 'G1', 'diagonal').note).toBe('compression');
    expect(check(r, 'G1', 'diagonal').params!.V).toBeCloseTo(4743.75, 3);
    expect(check(r, 'G1', 'diagonal').eta).toBeCloseTo(0.98, 1);
    // standard: N = 16.6 kN, zul 24.6 kN: 67 %
    expect(check(r, middle.id, 'standard').load / 1e3).toBeCloseTo(16.6, 1);
    expect(check(r, middle.id, 'standard').eta).toBeCloseTo(0.67, 1);
    // supports A = 8.0 kN, B = 17.4 kN
    expect(base(r, 0)).toBeCloseTo(8.0, 1);
    expect(base(r, 2)).toBeCloseTo(17.46, 2);
    // G min at the lever 0.5 m by hand: 1407 kg
    d.ballast = [{ id: 'B1', part: lo.id, x: 1.5, w: 0.8 }];
    expect(simpleCheck(d, { selfWeight: false }).stability.gmin).toBe(1410);
  });

  it('ledgers: the loads of the tables give 100 %; single loads by the table of the load in mid-span, the end reaction', () => {
    for (const [name, L] of [['UH-2 150', 1.5], ['UH-2 100', 1], ['UHV-2 250', 2.5], ['UH 200 Plus', 2]] as const) {
      const zul = ledgerZul('PLUS', /UHV/.test(name), L)!;
      const d = emptyDesign();
      frame(d, 1, [0, L]);
      const z = rosettes(d).map((q) => q.z).find((v) => v > 1.9)!;
      const p = place(d, name, L / 2, z);
      // class 3 (2.0 kN/m²) + 0.3 on the width that gives zul q
      p.deck = { width: zul.q / 2300, work: true, cls: 3 };
      expect(check(simpleCheck(d), p.id, 'ledger').eta, name).toBeCloseTo(1, 6);
      // the permissible load in mid-span
      p.deck = undefined;
      d.loads = [{ id: 'P1', part: p.id, x: L / 2, z, F: zul.F, case: 'Q' }];
      let r = simpleCheck(d);
      expect(check(r, p.id, 'ledger'), name).toMatchObject({ sym: 'F', note: 'ledgerF' });
      expect(check(r, p.id, 'ledger').eta, name).toBeCloseTo(1, 6);
      expect(check(r, p.id, 'ledgerEnd').eta, name).toBeCloseTo(zul.F / 2 / zul.V, 6);
      // at a quarter of the span: 3/4 of the moment, 3/4 of the load at the near end
      d.loads[0].x = L / 4;
      r = simpleCheck(d);
      expect(check(r, p.id, 'ledger').eta, name).toBeCloseTo(0.75, 6);
      expect(check(r, p.id, 'ledgerEnd').load, name).toBeCloseTo(0.75 * zul.F, 3);
      // with a deck: q / zul q + F / zul F
      p.deck = { width: zul.q / 2300 / 2, work: true, cls: 3 };
      r = simpleCheck(d);
      expect(check(r, p.id, 'ledger').note).toBe('ledgerMixed');
      expect(check(r, p.id, 'ledger').eta, name).toBeCloseTo(0.5 + 0.75, 6);
    }
    // the table: UH Plus / UH-2 200: 3.49 kN/m, 3.52 kN, 10.0 kN; 100 (2.4 mm): V 14.0 kN; UHV 250: 8.53 / 9.33 / 20.3
    expect(ledgerZul('PLUS', false, 2)).toEqual({ q: 3490, F: 3520, V: 10000 });
    expect(ledgerZul('PLUS', false, 1)).toEqual({ q: 18300, F: 8620, V: 14000 });
    expect(ledgerZul('PLUS', true, 2.5)).toEqual({ q: 8530, F: 9330, V: 20300 });
    expect(ledgerZul('PLUS', true, 1)).toBeUndefined();
  });

  it('a standard on the spigot of a bracket UCM and on a spigot on a ledger: single loads of their carriers', () => {
    const d = emptyDesign();
    frame(d, 1);
    const lv = [...new Set(rosettes(d).map((q) => q.z))].sort((a, b) => a - b);
    const z = lv.find((v) => v > 1.9)!;
    const led = place(d, 'UH-2 200', 1, z);
    place(d, 'UH-2 200', 1, lv[0]);
    const sp = place(d, 'UH-Zapfen-2', 0.5, z + 0.05);
    const on = place(d, 'UVR-2 100', sp.x, z + 0.3);
    const br = place(d, 'UCM 75 mit Zapfen', 2.4, z);
    const tip = place(d, 'UVR-2 100', br.x + 0.75, z + 0.3);
    expect([sp.x, on.x, br.x, tip.x]).toEqual([0.5, 0.5, 2, 2.75]);
    d.loads = [
      { id: 'P1', part: on.id, x: on.x, z: on.z + 0.5, F: 2000, case: 'Q' },
      { id: 'P2', part: tip.id, x: tip.x, z: tip.z + 0.5, F: 2000, case: 'Q' },
    ];
    const r = simpleCheck(d, { selfWeight: false });
    // the bracket (decks of 2.5 m, 0.3 kN/m²): q / 10.6 + F / 3.81 (Tabellenbuch p. 48)
    expect(check(r, br.id, 'bracket').eta).toBeCloseTo(0.75 / 10.6 + 2 / 3.81, 6);
    expect(check(r, br.id, 'bracket').params).toMatchObject({ q: 750, F: 2000, zulF: 3810 });
    // the ledger: its deck and the standard at 0.5 m of 2.0 m (3/4 of the moment in mid-span)
    expect(check(r, led.id, 'ledger').eta).toBeCloseTo(0.75 / 3.49 + (2 * 0.75) / 3.52, 6);
    // the standards under them carry these loads
    expect(base(r, 0) + base(r, 2)).toBeCloseTo((r.sumG + r.sumQ) / 1e3, 6);
    expect(base(r, 2)).toBeCloseTo(0.75 * 2 + 0.75 * 0.75 + 2 + 0.5, 6);
    // the bracket alone overturns nothing here: the bay holds it
    expect(r.stability.state).toBe('stable');
    expect(r.stability.tips.find((t) => t.side === 'right')!.eta).toBeLessThan(1);
    // UCB 25 is not in the table: said, not checked
    const e = emptyDesign();
    frame(e, 1);
    const b25 = place(e, 'UCB 25', 2.2, z);
    b25.deck = { width: 2.5, work: true, cls: 3 };
    const q = simpleCheck(e);
    expect(q.checks.some((c) => c.part === b25.id)).toBe(false);
    expect(q.issues).toContainEqual({ key: 'noTable', parts: [b25.id] });
  });

  it('a ULS Flex girder by the table of PERI: decks, a standard on a connector, one hanging under it', () => {
    const d = emptyDesign();
    d.settings.outdoor = false;
    for (const x of [0, 0.75, 4.75, 5.5]) {
      place(d, 'UJB 38-50/30', x, 0);
      place(d, 'UVB 24', x, 0.3);
      place(d, 'UVR 200', x, 1.4);
      place(d, 'UVR 200', x, 3.4);
    }
    const lv = [...new Set(rosettes(d).map((q) => q.z))].sort((a, b) => a - b);
    for (const z of [lv[0], lv.find((v) => v > 1.9)!, lv.find((v) => v > 3.9)!]) for (const x of [0.375, 5.1]) place(d, 'UH 75 Plus', x, z).deck = undefined;
    const zg = lv.find((v) => v > 2.9)!;
    const els = [place(d, 'ULS 50 Flex', 1.0, zg + 0.25), place(d, 'ULS 150 Flex', 2.0, zg + 0.25), place(d, 'ULS 150 Flex', 3.5, zg + 0.25), place(d, 'ULS 50 Flex', 4.5, zg + 0.25)];
    for (const e of els) e.deck = { width: 2.5, work: true, cls: 3 };
    // span 4.0 m (2 × 150): zul q = 4.124 kN/m, zul F = 12.11 kN at A / C, 13.78 kN at B
    let r = simpleCheck(d, { selfWeight: false });
    for (const e of els) expect(check(r, e.id, 'girder').eta).toBeCloseTo(5.75 / 4.124, 6);
    expect(check(r, els[0].id, 'girder').params).toMatchObject({ span: 4, q: 5750, F: 0 });
    // its ends on the standards at 0.75 m and 4.75 m: 5.75 kN/m · 4.0 m / 2
    expect(base(r, 0.75)).toBeCloseTo(11.5, 6);
    expect(base(r, 4.75)).toBeCloseTo(11.5, 6);
    const on = place(d, 'UVR 100', 2.75, zg + 0.9);
    const under = place(d, 'UVR 100', 1.25, zg - 0.6);
    d.loads = [
      { id: 'P1', part: on.id, x: on.x, z: on.z + 0.5, F: 3000, case: 'Q' },
      { id: 'P2', part: under.id, x: under.x, z: under.z + 0.5, F: 2000, case: 'G' },
    ];
    r = simpleCheck(d, { selfWeight: false });
    expect(check(r, els[1].id, 'girder').eta).toBeCloseTo(5.75 / 4.124 + 3 / 13.78 + 2 / 12.11, 6);
    // by the lever to the two ends
    expect(base(r, 0.75)).toBeCloseTo(11.5 + 3 * 0.5 + (2 * 3.5) / 4, 6);
    expect(r.issues).toEqual([]);
    // a third element: not a configuration of the table
    d.parts = d.parts.filter((p) => p.id !== on.id && p.id !== under.id);
    d.loads = [];
    const longer = emptyDesign();
    longer.parts = d.parts.filter((p) => !els.includes(p) && p.article !== '124806');
    expect(simpleCheck(longer).checks.some((c) => c.check === 'girder')).toBe(false);
  });

  it('what the simple check cannot do it says: a standard hanging without a diagonal, a horizontal load', () => {
    const { d } = sectionAA();
    d.parts = d.parts.filter((p) => p.id !== 'G1');
    const r = simpleCheck(d);
    expect(r.issues).toContainEqual({ key: 'hanging', parts: ['R1'] });
    // a tube from the foot of the post up to the standard carries it as the diagonal did: its couplers
    d.parts.push({ id: 'T1', article: art('Gerüstrohr Ø 48,3').article, x: 3.5, z: 2.32, x2: 2, z2: 4.32 });
    const t = simpleCheck(d, { selfWeight: false });
    expect(t.issues).toEqual([]);
    expect(check(t, 'T1', 'tube')).toMatchObject({ note: 'coupler' });
    // 9.9 kN over the height 2.0 m of the tube of 2.5 m; a coupler of class B: zul 9.1 kN
    expect(check(t, 'T1', 'tube').load / 1e3).toBeCloseTo(9.9 / 0.8, 3);
    expect(check(t, 'T1', 'tube').zul / 1e3).toBeCloseTo(9.09, 2);
    // a horizontal load: in the overturning only (both ways), and said
    const std = d.parts.find((p) => p.x === 0 && p.z > 5)!;
    const before = simpleCheck(d).stability.tips.map((q) => q.over);
    d.loads = [{ id: 'P1', part: std.id, x: 0, z: 6.32, F: 1000, case: 'Q', dir: 'x' }];
    const h = simpleCheck(d);
    expect(h.issues).toContainEqual({ key: 'horizontal', parts: [std.id] });
    h.stability.tips.forEach((q, i) => expect(q.over - before[i]).toBeCloseTo(1.5 * 1000 * 6.32, 3));
  });

  it('a bay hanging on a strut beside a braced bay: the braced bay takes its couple (checked by hand)', () => {
    const deck = (width: number, work: boolean, cls = 3, sides?: 1) => ({ width, width2: width, work, cls, ...(sides ? { sides } : {}) });
    // as drawn by a user: UHV-2 250 with a standard on a spigot, a braced bay of 2.5 m (UBK-2 250/200),
    // a bay of 2.0 m (class 6) hanging on a UBK-2 200/200 outside of it
    const d: Design = {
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
        { id: 'T', article: '026415', x: 1, z: 0.5, x2: 2.5, z2: 2.2 },
      ],
      anchors: [],
      ballast: [],
      loads: [],
      settings: { loadClass: 3, g: 300, field: 2.5, outdoor: false, qMax: 0, secured: true },
    };
    const r = simpleCheck(d, { selfWeight: false });
    const kN = (id: string, kind: string) => check(r, id, kind).load / 1e3;
    // ledger of the hanging bay: (6.0 + 0.3) · 1.5 = 9.45 kN/m of 3.49 kN/m
    expect(check(r, 'LTR', 'ledger').eta).toBeCloseTo(9.45 / 3.49, 6);
    // UHV-2 250: q = 2.3 · 3.0 = 6.9 kN/m; the standard on it 4.31 kN at 1.0 m: as mid-span 4.31 · 0.96
    expect(check(r, 'UHV', 'ledger').eta).toBeCloseTo(6.9 / 8.53 + (4.3125 * 0.96) / 9.33, 4);
    // the post of the hanging bay: V = 9.45 kN; the strut between its heads (run 2.0 − 2 · 0.083) in compression
    const sin = 2 / Math.hypot(2 - 0.166, 2);
    expect(kN('DR', 'diagonal')).toBeCloseTo(9.45 / sin, 3);
    // the couple H = 9.45 kN at 2.32 / 0.32 m: the braced bay takes it — its UBK-2 250/200 in tension
    // H · l / run (between the heads), the standards ± M / b = 9.45 · 2.0 / 2.5 = 7.56 kN
    const t = r.thrusts.find((q) => q.part === 'DR')!;
    expect(t.held).toBe(true);
    expect(t.brace).toMatchObject({ part: 'DM', other: 'B3' });
    expect(t.brace!.dV / 1e3).toBeCloseTo(7.56, 6);
    expect(check(r, 'DM', 'diagonal').note).toBe('braceTension');
    expect(kN('DM', 'diagonal')).toBeCloseTo((9.45 * Math.hypot(2.5 - 0.166, 2)) / (2.5 - 0.166), 3);
    // the outer standard: 9.45 + 1.125 + the pair 7.56 above, + 9.45 + 1.125 of the bottom level below
    expect(kN('S4', 'standard')).toBeCloseTo(9.45 + 1.125 + 7.56, 3);
    expect(kN('B4', 'base')).toBeCloseTo(9.45 + 1.125 + 7.56 + 9.45 + 1.125, 3);
    // the inner standard is lifted: 1.5 · 7.56 against 0.9 · G on it
    const up = check(r, 'J3', 'uplift');
    expect(up.load / 1e3).toBeCloseTo(1.5 * 7.56, 3);
    expect(up.eta).toBeGreaterThan(1);
    expect(up.note).toBe('upliftKg');
    // the supports keep their sum, the tube carries nothing here
    expect(base(r, 0) + base(r, 2.5) + base(r, 5)).toBeCloseTo(r.sumG / 1e3 + r.sumQ / 1e3, 6);
    // by hand: inner 8.625 + 4.3125 · 0.4 + 4.3125 + 2 · 1.125 − 7.56, outer 2 · (9.45 + 1.125) + 7.56
    expect(base(r, 2.5)).toBeCloseTo(8.625 + 4.3125 * 0.4 + 4.3125 + 2.25 - 7.56, 3);
    expect(base(r, 5)).toBeCloseTo(2 * (9.45 + 1.125) + 7.56, 3);
    expect(r.issues.find((i) => i.key === 'idle')?.parts).toEqual(['T']);
    // ballast for the support that lifts: beside it on the ledger away from the outer standard, its weight
    // over the share the support gets of it; put there the support holds and the section stands
    expect(r.ballastPlan).toHaveLength(1);
    const bp = r.ballastPlan[0];
    expect(bp).toMatchObject({ part: 'UHV', x: 2.1, at: 2.5, why: 'uplift' });
    expect(bp.kg).toBe(Math.ceil(((up.load - up.zul) / 0.9 / 9.81 / (1 - 0.4 / 2.5)) / 10) * 10);
    const held = simpleCheck({ ...d, ballast: [{ id: 'B1', part: bp.part, x: bp.x, w: bp.w, kg: bp.kg }] }, { selfWeight: false });
    expect(check(held, 'J3', 'uplift').eta).toBeLessThanOrEqual(1);
    expect(held.stability.state).not.toBe('fails');
    expect(held.ballastPlan).toEqual([]);
    // the diagonal the other way round (from the outer standard at the bottom): in compression
    d.parts.find((p) => p.id === 'DM')!.x = 5;
    d.parts.find((p) => p.id === 'DM')!.dir = -1;
    const m = simpleCheck(d, { selfWeight: false });
    expect(check(m, 'DM', 'diagonal').note).toBe('braceCompression');
    expect(m.thrusts[0].brace).toMatchObject({ part: 'DM', other: 'S3' });
  });
});
