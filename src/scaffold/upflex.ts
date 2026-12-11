/**
 * PERI UP Flex: design data of the approval Z-8.22-863 (DIBt, 22.09.2025), section 3.2 and annex A,
 * and of the PERI UP Tabellenbuch (05/2021); resistances and check procedures as the PERI ForceControl
 * Technical Handbook (11/2026) gives them. See docs/peri-up-flex-data.md. SI units unless noted.
 */

const kNcm = 10; // kNcm → N·m
const kN = 1e3;
const cm2 = 1e-4;
const cm4 = 1e-8;
export const E_STEEL = 210e9;
export const G_STEEL = 81e9;

/** connection variant of table 6: rosette and standard tube */
export type Variant = '1a' | '1b' | '2a' | '2b' | '2c';
/** ledger head: UH / UHD or UH Plus / UH-2 */
export type LedgerHead = 'UH' | 'PLUS';

export interface TubeData {
  name: string;
  A: number;
  I: number;
  /** design resistances of the gross section (γM = 1.1, α_pl ≤ 1.25; ForceControl handbook 2.1.1) */
  NRd: number;
  MRd: number;
  VRd: number;
  /** torsion M_pl,t,Rd */
  MtRd: number;
  fyd: number;
  /** kg/m */
  g: number;
}

/** standard tubes Ø 48.3 */
export const TUBES: Record<'t27' | 't32' | 't36', TubeData> = {
  t27: { name: 'Ø48,3×2,7 S235/320', A: 3.87 * cm2, I: 10.1 * cm4, NRd: 112.5 * kN, MRd: 151.9 * kNcm, VRd: 41.4 * kN, MtRd: 148.1 * kNcm, fyd: 291e6, g: 2.91 },
  t32: { name: 'Ø48,3×3,2 S235/320', A: 4.53 * cm2, I: 11.59 * cm4, NRd: 131.9 * kN, MRd: 174.5 * kNcm, VRd: 48.5 * kN, MtRd: 171.7 * kNcm, fyd: 291e6, g: 3.56 },
  t36: { name: 'Ø48,3×3,6 S355', A: 5.06 * cm2, I: 12.71 * cm4, NRd: 163.2 * kN, MRd: 212.3 * kNcm, VRd: 60.0 * kN, MtRd: 210.5 * kNcm, fyd: 323e6, g: 3.98 },
};

/**
 * Net section of a standard at its joint (two holes Ø11 for the bolts), as PERI ForceControl checks
 * the standards there with DIN 4420-1, table 7: N_Rd = (A − 2·11 mm·t)·f_yd; M_Rd = 0.82·M_pl,Rd
 * from the utilisations of its reports (Ø48.3 × 3.2: 111.4 kN / 143 kNcm, × 3.6: 137.6 kN / 174 kNcm
 * reproduce all 123 rows to ±0.01 together with the full section; × 2.7 by the same ratio).
 */
export const TUBE_NET: Record<'t27' | 't32' | 't36', { NRd: number; MRd: number }> = {
  t27: { NRd: 95.2 * kN, MRd: 124.6 * kNcm },
  t32: { NRd: 111.4 * kN, MRd: 143 * kNcm },
  t36: { NRd: 137.6 * kN, MRd: 174 * kNcm },
};

export const VARIANT_TUBE: Record<Variant, keyof typeof TUBES> = { '1a': 't32', '1b': 't36', '2a': 't32', '2b': 't36', '2c': 't27' };

export interface LedgerSection {
  name: string;
  A: number;
  Iy: number;
  Iz: number;
  J: number;
  g: number;
  /** resistances of the ledger cross-section 50 mm from the standard axis (table 13) */
  w: { N: number; My: number; Vz: number; Mx: number; Mz: number; Vy: number };
  /**
   * in the span: the full cross-section as PERI ForceControl checks it (handbook 2.4 – 2.8: N_pl,Rd,
   * M_pl,Rd = α_pl·W_el·f_y / γ_M0 with α_pl ≤ 1.25, V_pl,Rd, M_pl,t,Rd; a_w, a_f: shares of the webs and
   * flanges of the area, ≤ 0.5, EN 1993-1-1, 6.2.9.1); reinforced ledgers UHV: couple of the chords
   * (N and My only). Else as `w`.
   */
  span?: { N: number; My: number; Mz?: number; Vy?: number; Vz?: number; Mt?: number; aw?: number; af?: number };
  /** yield strength of the profile, N/mm² (flexural buckling of the ledger) */
  fy?: number;
}

/** ledger profiles RHP 60 × 30 (strong axis y = vertical loads) */
export const LEDGERS: Record<'r20' | 'r20u' | 'r30' | 'r24' | 'uhv' | 'uhv2', LedgerSection> = {
  r20: {
    name: 'RHP 60×30×2,0 S355',
    A: 3.34 * cm2,
    Iy: 15.05 * cm4,
    Iz: 5.08 * cm4,
    J: 12.3 * cm4,
    g: 2.7,
    w: { N: 80.4 * kN, My: 123 * kNcm, Vz: 41.0 * kN, Mx: 89.8 * kNcm, Mz: 109 * kNcm, Vy: 46.4 * kN },
    span: { N: 107.7 * kN, My: 202.3 * kNcm, Mz: 125.4 * kNcm, Vy: 20.7 * kN, Vz: 41.5 * kN, Mt: 120.5 * kNcm, aw: 0.5, af: 0.28 },
    fy: 355,
  },
  /** ledger UH (first design, S235): in the span the profile of S235 (Tabellenbuch p. 11, 24) */
  r20u: {
    name: 'RHP 60×30×2,0 S235',
    A: 3.34 * cm2,
    Iy: 15.05 * cm4,
    Iz: 5.08 * cm4,
    J: 12.3 * cm4,
    g: 2.7,
    w: { N: 80.4 * kN, My: 123 * kNcm, Vz: 41.0 * kN, Mx: 89.8 * kNcm, Mz: 109 * kNcm, Vy: 46.4 * kN },
    span: { N: 71.3 * kN, My: 133.9 * kNcm, Mz: 83.0 * kNcm, Vy: 13.7 * kN, Vz: 27.4 * kN, Mt: 79.8 * kNcm, aw: 0.5, af: 0.28 },
    fy: 235,
  },
  r30: {
    name: 'RHP 60×30×3,0 S355',
    A: 4.81 * cm2,
    Iy: 20.5 * cm4,
    Iz: 6.8 * cm4,
    J: 17.1 * cm4,
    g: 4.05,
    w: { N: 117 * kN, My: 175 * kNcm, Vz: 60.0 * kN, Mx: 129 * kNcm, Mz: 154 * kNcm, Vy: 67.6 * kN },
    span: { N: 155.2 * kN, My: 275.7 * kNcm, Mz: 173.9 * kNcm, Vy: 29.9 * kN, Vz: 59.7 * kN, Mt: 170.4 * kNcm, aw: 0.5, af: 0.25 },
    fy: 355,
  },
  /**
   * reinforced ledger UHV Plus: top chord RHP 60×30×3 (as UH Plus 100 / 125), bottom chord RHP
   * 40×20×3, chord axes 11 cm apart (sections of the PERI ForceControl model). As one beam: both
   * chords for the bending stiffness; at the connection the top chord alone (resistances of r30),
   * in the span the couple of the chord forces (bottom chord RHP 20×40×3 S355: N_t,Rd = 97.1 kN,
   * ForceControl handbook 2.4.1).
   */
  uhv: {
    name: 'UHV Plus (RHP 60×30×3 + RHP 40×20×3, h = 11 cm)',
    A: 7.82 * cm2,
    Iy: (20.5 + 1.68 + ((4.81 * 3.01) / 7.82) * 11 ** 2) * cm4,
    Iz: (6.8 + 5.21) * cm4,
    J: (17.1 + 4.57) * cm4,
    g: 7.2,
    w: { N: 117 * kN, My: 175 * kNcm, Vz: 60.0 * kN, Mx: 129 * kNcm, Mz: 154 * kNcm, Vy: 67.6 * kN },
    span: { N: 117 * kN + 97.1 * kN, My: 97.1 * 11 * kNcm },
  },
  /**
   * reinforced ledger UHV-2: a lattice as UHV Plus with the top chord of UH-2 (RHP 60×30×2.4 S460);
   * bottom chord RHP 20×40×2.5 S355 (N_t,Rd = 83.6 kN, ForceControl handbook 2.4.1; stiffness as UHV
   * Plus), height as UHV Plus (assumed 11 cm). Permissible loads: the UHV table of the Tabellenbuch
   * (the same for UHV Plus and UHV-2).
   */
  uhv2: {
    name: 'UHV-2 (RHP 60×30×2,4 S460 + RHP 40×20×3, h = 11 cm)',
    A: 6.95 * cm2,
    Iy: (17.38 + 1.68 + ((3.94 * 3.01) / 6.95) * 11 ** 2) * cm4,
    Iz: (5.83 + 5.21) * cm4,
    J: (14.3 + 4.57) * cm4,
    g: 6.4,
    w: { N: 95.2 * kN, My: 144 * kNcm, Vz: 48.6 * kN, Mx: 106 * kNcm, Mz: 128 * kNcm, Vy: 55.0 * kN },
    span: { N: 164.8 * kN + 83.6 * kN, My: 83.6 * 11 * kNcm },
  },
  r24: {
    name: 'RHP 60×30×2,4 S460',
    A: 3.94 * cm2,
    Iy: 17.38 * cm4,
    Iz: 5.83 * cm4,
    J: 14.3 * cm4,
    g: 3.19,
    w: { N: 95.2 * kN, My: 144 * kNcm, Vz: 48.6 * kN, Mx: 106 * kNcm, Mz: 128 * kNcm, Vy: 55.0 * kN },
    span: { N: 164.8 * kN, My: 302.9 * kNcm, Mz: 189.0 * kNcm, Vy: 31.7 * kN, Vz: 63.4 * kN, Mt: 183.1 * kNcm, aw: 0.5, af: 0.27 },
    fy: 460,
  },
};

/**
 * Cross-section of a ledger in its span as PERI ForceControl (handbook 2.4 – 2.11; EN 1993-1-1): axial
 * force (Eq. 6.5 / 6.9), shear with the torsion (Eq. 6.17, 6.23, 6.25: V_pl,T = (1 − M_t / M_pl,t)·V_pl),
 * bending with the axial force (Eq. 6.31: M_N = min(1; (1 − n) / (1 − 0.5·a))·M_pl; a shear above half
 * of V_pl reduces the section by ρ = (2·v − 1)², here the whole section, on the safe side) and biaxial
 * bending (Eq. 6.41: m_y^α + m_z^α, α = min(6; 1.66 / (1 − 1.13·n²))). Sections without M_z (UHV: couple
 * of the chords): N / N_Rd + M_y / M_y,Rd.
 */
export function ledgerSpanCheck(sec: LedgerSection, f: { N: number; My: number; Mz?: number; Vy?: number; Vz?: number; Mx?: number }): { eta: number; eq: string } {
  const sp = sec.span ?? sec.w;
  const full = sec.span?.Mz !== undefined ? sec.span : undefined;
  if (!full) return { eta: Math.abs(f.My) / sp.My + Math.abs(f.N) / sp.N, eq: '6.2' };
  const mt = Math.abs(f.Mx ?? 0) / full.Mt!;
  const red = Math.max(1 - mt, 1e-6);
  const vy = Math.abs(f.Vy ?? 0) / (full.Vy! * red);
  const vz = Math.abs(f.Vz ?? 0) / (full.Vz! * red);
  const rho = (v: number) => Math.max(0, 2 * v - 1) ** 2;
  const k = Math.max(1 - rho(vy) - rho(vz), 1e-6);
  const n = Math.abs(f.N) / (full.N * k);
  const mN = (M: number, MRd: number, a: number) => (Math.abs(M) < 1e-9 ? 0 : n >= 1 ? Infinity : Math.abs(M) / (Math.min(1, (1 - n) / (1 - 0.5 * a)) * MRd * k));
  const my = mN(f.My, full.My, full.aw!);
  const mz = mN(f.Mz ?? 0, full.Mz!, full.af!);
  const d = 1 - 1.13 * n * n;
  const alpha = d > 0 ? Math.min(6, 1.66 / d) : 6;
  const all: [string, number][] = [
    [f.N >= 0 ? '6.5' : '6.9', n],
    ['6.25', Math.max(vy, vz)],
    ['6.23', mt],
    ['6.31', Math.max(my, mz)],
    ['6.41', my ** alpha + mz ** alpha],
  ];
  const best = all.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { eta: best[1], eq: best[0] };
}

/**
 * Flexural buckling of a ledger in compression out of its plane (about z), EN 1993-1-1, Eq. 6.46, as
 * PERI ForceControl (handbook 3.1): buckling curve c, L_cr = system length (UH Plus 300: 9.2 kN,
 * UH 100: 44.4 kN, UH-2 100: 69.5 kN as its tables). Not for a ledger held sideways by decks or by
 * ledgers across it; undefined for the reinforced ledgers UHV (chords, not in this model).
 */
export function ledgerBuckling(sec: LedgerSection, L: number): { NbRd: number; chi: number } | undefined {
  if (!sec.fy || sec.span?.Mz === undefined) return undefined;
  const iz = Math.sqrt(sec.Iz / sec.A);
  const x = chi(L / iz / (93.9 * Math.sqrt(235 / sec.fy)), 0.49);
  return { NbRd: x * sec.span.N, chi: x };
}

/**
 * Moment / rotation of the ledger connection: φ = M / (a − b·|M|), i.e. secant stiffness a − b·|M|
 * [a in kNcm/rad, b in 1/rad, range of |M| in kNcm]. My: positive = tension at the bottom of the
 * ledger at the connection (annex A, pages 1–8), Mz: annex A pages 11–13, Mx: pages 14–15.
 */
interface Curve {
  a: number;
  b: number;
  max: number;
}
const C = (a: number, b: number, max: number): Curve => ({ a, b, max });

const MY: Record<LedgerHead, Record<Variant, { pos: Curve; neg: Curve }>> = {
  UH: {
    '1a': { pos: C(11250, 45.9, 100), neg: C(16900, 152, 100) },
    '1b': { pos: C(12550, 54.9, 110), neg: C(16160, 136, 110) },
    '2a': { pos: C(11250, 45.9, 100), neg: C(16900, 152, 100) },
    '2b': { pos: C(11250, 45.9, 100), neg: C(16900, 152, 100) },
    '2c': { pos: C(8040, 45.9, 80), neg: C(12910, 152, 80) },
  },
  PLUS: {
    '1a': { pos: C(17100, 65.6, 175), neg: C(13150, 66.6, 145) },
    '1b': { pos: C(14900, 40.3, 250), neg: C(12000, 56.6, 175) },
    '2a': { pos: C(20000, 87.0, 175), neg: C(11700, 53.2, 145) },
    '2b': { pos: C(20000, 87.0, 175), neg: C(11700, 53.2, 145) },
    '2c': { pos: C(21300, 130, 125), neg: C(14100, 98.0, 115) },
  },
};
const rosette6 = (v: Variant) => v[0] === '2';
const mzCurve = (h: LedgerHead, v: Variant): Curve => (h === 'PLUS' && rosette6(v) ? C(520, 1.33, 35) : C(1440, 26.6, 35));
const mxCurve = (h: LedgerHead): Curve => (h === 'PLUS' ? C(4700, 77.9, 45) : C(3500, 96.0, 27));

/** secant stiffness for the moment M (N·m; sign as in the approval), N·m/rad */
function secant(c: Curve, M: number): number {
  if (CALIB.connLinear) return c.a * kNcm;
  const m = Math.min(Math.abs(M) / kNcm, c.max);
  // never below the secant at the end of the curve
  return Math.max(c.a - c.b * m, 0.05 * c.a) * kNcm;
}
export const connKy = (h: LedgerHead, v: Variant, My: number) => secant(My >= 0 ? MY[h][v].pos : MY[h][v].neg, My) * CALIB.connMy;
export const connKz = (h: LedgerHead, v: Variant, Mz: number) => secant(mzCurve(h, v), Mz) * CALIB.connMz;

/**
 * Vertical spring c_z of the ledger connection (flexibility of the rosette; annex A pages 9, 10; for
 * ledgers of 25 cm and all ledgers with a ledger diagonal UBL): secant stiffness [N/m] for the force
 * Fz in the spring [N], tension positive (the ledger lifts), compression negative (it bears on the rosette).
 *  - rosette 8 mm (variants 1): tension δ = Fz/(31.5 − 1.89·Fz), compression δ = Fz/60 up to 5 kN,
 *    then δ = Fz/10 + 0.4167 [kN, mm];
 *  - rosette 6 mm (variants 2): tension δ = Fz/(8 − 0.39·Fz), compression δ = Fz/(36 + 0.96·Fz).
 */
export function connCz(v: Variant, Fz: number): number {
  const f = Fz / kN;
  const r6 = v[0] === '2';
  const k0 = r6 ? (f >= 0 ? 8 : 36) : f >= 0 ? 31.5 : 60;
  let k: number;
  if (r6) k = f >= 0 ? 8 - 0.39 * Math.min(f, 15) : 36 + 0.96 * Math.max(f, -33);
  else k = f >= 0 ? 31.5 - 1.89 * Math.min(f, 15) : f >= -5 ? 60 : f / (f / 10 + 0.4167);
  return Math.max(k, 0.05 * k0) * 1e6 * CALIB.connCz;
}
export const connKx = (h: LedgerHead, Mx: number) => secant(mxCurve(h), Mx) * CALIB.connMx;

export interface ConnResistance {
  MyPos: number;
  MyNeg: number;
  NPos: number;
  NNeg: number;
  VzPos: number;
  VzNeg: number;
  Vy: number;
  Mz: number;
  Mx: number;
  /** factors of the interaction standard tube / ledger connection (table 12) */
  alphaPos: number;
  alphaNeg: number;
}

/** resistances of a ledger connection (table 11) and factors α (table 12); all positive, SI */
export function connResistance(h: LedgerHead, v: Variant): ConnResistance {
  const plus = h === 'PLUS';
  const my: Record<Variant, [number, number]> = plus
    ? { '1a': [161, 136], '1b': [175, 136], '2a': [158, 136], '2b': [158, 136], '2c': [113, 107] }
    : { '1a': [93.3, 89.1], '1b': [100, 100], '2a': [93.3, 89.1], '2b': [93.3, 89.1], '2c': [66.7, 68.1] };
  const r8 = !rosette6(v);
  const NPos = r8 ? (plus ? 37.3 : 24.7) : plus ? 29.4 : 24.7;
  const NNeg = plus ? (v === '2c' ? 29.4 : 37.3) : 24.7;
  const alpha: Record<Variant, [number, number]> = plus
    ? { '1a': [0.2, 0.22], '1b': [0.03, 0.05], '2a': [0.2, 0.22], '2b': [0.03, 0.05], '2c': [0.3, 0.4] }
    : { '1a': [0.29, 0.29], '1b': [0.1, 0.1], '2a': [0.29, 0.29], '2b': [0.1, 0.1], '2c': [0.5, 0.5] };
  return {
    MyPos: my[v][0] * kNcm,
    MyNeg: my[v][1] * kNcm,
    NPos: NPos * kN,
    NNeg: NNeg * kN,
    VzPos: (r8 ? 30.4 : 28.9) * kN,
    VzNeg: (plus ? 13.9 : 13.4) * kN,
    Vy: (plus ? 18.5 : 11.3) * kN,
    Mz: (plus ? 33.9 : 34.5) * kNcm,
    Mx: (plus ? 41.0 : 25.6) * kNcm,
    alphaPos: alpha[v][0],
    alphaNeg: alpha[v][1],
  };
}

/** connection forces in the sign convention of the approval, SI */
export interface ConnForces {
  /** tension positive */
  N: number;
  /** tension at the bottom of the ledger positive */
  My: number;
  /** ledger pushes the rosette down: positive */
  Vz: number;
  Vy: number;
  Mz: number;
  Mx: number;
}

/**
 * Interaction in the ledger connection (Gl. 5–10): largest utilisation and the governing equation.
 */
export function connInteraction(h: LedgerHead, v: Variant, f: ConnForces): { eta: number; eq: string; parts: Record<string, number> } {
  const R = connResistance(h, v);
  const nP = Math.max(f.N, 0) / R.NPos;
  const nN = Math.max(-f.N, 0) / R.NNeg;
  const mP = Math.max(f.My, 0) / R.MyPos;
  const mN = Math.max(-f.My, 0) / R.MyNeg;
  const vP = Math.max(f.Vz, 0) / R.VzPos;
  const vN = Math.max(-f.Vz, 0) / R.VzNeg;
  const vy = Math.abs(f.Vy) / R.Vy;
  const mz = Math.abs(f.Mz) / R.Mz;
  const mx = Math.abs(f.Mx) / R.Mx;
  const eqs: [string, number][] = [];
  if (h === 'UH') {
    const n = nP + nN;
    eqs.push(['5a', n + mP + vP + 0.6 * vy + 0.95 * mz], ['5b', n + mN + vN + 0.6 * vy + 0.95 * mz], ['5c', nP + mx + mz]);
  } else {
    const X = Math.max(vy, mz);
    eqs.push(['7a', mP + vP + X], ['7b', nN + mP + X], ['7c', mN + vN + X], ['7d', nP + mx + mz]);
    if (v === '1a' || v === '1b') eqs.push(['8a', nP + 0.97 * mN + 0.23 * vP + X], ['8b', nP + 0.43 * mN + 0.66 * vP + X], ['8c', nP + mN + 0.58 * vN + X]);
    else if (v === '2a' || v === '2b') eqs.push(['9a', nP + 0.97 * mN + 0.23 * vP + X], ['9b', nP + 0.37 * mN + 0.71 * vP + X], ['9c', nP + mN + X]);
    else eqs.push(['10a', nP + 0.29 * mN + 0.71 * vP + X], ['10b', nP + mN + X]);
  }
  const best = eqs.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { eta: best[1], eq: best[0], parts: { nP, nN, mP, mN, vP, vN, vy, mz, mx } };
}

/**
 * Vectorial utilisation of a tube (DIN 4420-1, table 7, as the ForceControl handbook 1.3 / 2.1): the
 * interaction space m ≤ √(1 − v²)·cos(π/2 · n / √(1 − v²)) with n = N / N_pl,Rd, m = M / M_pl,Rd and
 * v = √((V_y / V_pl)² + (V_z / V_pl)² + (M_t / M_pl,t)²) ≤ 0.9; the utilisation is |a| / |b| along the
 * ray through the point of the forces (n, m, v) up to that surface. Without v the cosine interaction
 * of N and M (approval Bild 1).
 */
export function tubeUtilisation(n0: number, m0: number, v0 = 0): number {
  const n = Math.abs(n0);
  const m = Math.abs(m0);
  const v = Math.abs(v0);
  if (Math.hypot(n, m, v) < 1e-12) return 0;
  // the ray t·(n, m, v) leaves the space where t·m reaches the surface, at the latest at v = 0.9 or
  // where the axial force alone fills the section reduced by the shear
  let hi = n > 1e-12 || v > 1e-12 ? 1 / Math.hypot(n, v) : 1e6;
  if (v > 1e-12) hi = Math.min(hi, 0.9 / v);
  const inside = (t: number) => {
    const r = Math.sqrt(Math.max(1 - (t * v) ** 2, 1e-12));
    return t * m < r * Math.cos((Math.PI / 2) * Math.min((t * n) / r, 1));
  };
  if (inside(hi)) return 1 / hi;
  let lo = 0;
  for (let k = 0; k < 60; k++) {
    const t = (lo + hi) / 2;
    if (inside(t)) lo = t;
    else hi = t;
  }
  return 1 / ((lo + hi) / 2);
}

/** utilisation of a tube with the resistances R under the section forces (N, N·m): see `tubeUtilisation` */
export function tubeCheck(R: { NRd: number; MRd: number; VRd: number; MtRd: number }, f: { N: number; My: number; Mz: number; Vy: number; Vz: number; Mx: number }, net?: { NRd: number; MRd: number }): number {
  const v = Math.hypot(f.Vy / R.VRd, f.Vz / R.VRd, f.Mx / R.MtRd);
  return tubeUtilisation(f.N / (net ?? R).NRd, Math.hypot(f.My, f.Mz) / (net ?? R).MRd, v);
}

/**
 * Standard joint (3.2.8.2, 3.2.8.5): spigot M_SB,Rd = 113 kNcm, compression N_D,Rd = 100 kN; the
 * contact of the tube ends adds M_KS,Rd(N) = M_KS,max·sin(π·N / N_D,Rd), M_KS,max = 77 kNcm (Gl. 24)
 */
export const JOINT = { k: 12900 * kNcm, MRd: 113 * kNcm, NRd: 100 * kN, MKS: 77 * kNcm };

/**
 * Free rotation φ0 of a standard joint (approval table 34 as in the ForceControl handbook 4.15.1.1) by
 * the standard above and the one below (names of the parts): on a base standard UVB 24 / 49 0.0100,
 * UVB 25 / 50 0.0105; UVR-2 on UVR 0.0157; a base standard (or UVH 50) on a standard 0.0207; else
 * (UVR, UVH, UVH-2 on UVR or UVR-2; pairs the table does not list) 0.0260 rad.
 */
export function jointPlay(upper: string, lower: string): number {
  if (/\bUVB\b/i.test(lower)) return /\bUVB\s*(25|50)\b/i.test(lower) ? 0.0105 : 0.01;
  if (/\bUVB\b|\bUVH\s*50\b/i.test(upper)) return 0.0207;
  if (/\bUVR-2\b/i.test(upper) && !/\bUVR-2\b/i.test(lower)) return 0.0157;
  return 0.026;
}

/**
 * Hybrid model of the standard joint (approval 3.2.8, ForceControl handbook 4.15.1): rigid up to the
 * moment of the contact of the tube ends M_KS,Rd(N) = M_KS,max·sin(π·N / N_D,Rd), then the free
 * rotation φ0, then the spigot as a spring C_SB. Moment at the rotation φ ≥ 0 under the compression
 * Nc ≥ 0 (N, N·m, rad); c: the spring.
 */
export function jointMoment(phi: number, Nc: number, phi0: number, c: number = JOINT.k): number {
  const n = Math.min(Math.max(Nc, 0) / JOINT.NRd, 1);
  return JOINT.MKS * Math.sin(Math.PI * n) + c * Math.max(phi - phi0, 0);
}

/** moment resistance of a standard joint under the compression Nc ≥ 0 (Gl. 26): M_SB,Rd + M_KS,Rd(N) */
export function jointMomentRd(Nc: number): number {
  const n = Math.min(Math.max(Nc, 0) / JOINT.NRd, 1);
  return JOINT.MRd + JOINT.MKS * Math.sin(Math.PI * n);
}

/**
 * Tension of a standard joint (3.2.8.4, table 26) with two connectors (as PERI ForceControl takes it:
 * its checks of Gl. 23 are met with 47.0 kN; Ø48.3 × 2.7 with bolts M10-8.8: 35.8 kN). With one
 * connector the table gives 31.0 kN (17.9 kN). Interaction at the spigot: n⁺ + √(m_y² + m_z²) ≤ 1 (Gl. 23)
 */
export const JOINT_TENSION: Record<keyof typeof TUBES, number> = { t27: 35.8 * kN, t32: 47.0 * kN, t36: 47.0 * kN };

/**
 * Rosette (3.2.5 rosette 8 mm of the variants 1a / 1b, 3.2.6 Rosette-2 6 mm of 2a / 2b / 2c): basic
 * values of its tension and shear, the factor of the sum of the vertical forces (Gl. 16 / 21)
 */
export function rosetteBase(v: Variant): { N: number; V: number; sum: number; six: boolean } {
  return rosette6(v) ? { N: 50 * kN, V: 40 * kN, sum: 2.5, six: true } : { N: 90 * kN, V: 33 * kN, sum: 3, six: false };
}

/**
 * Tension of the rosette from a ledger connection (table 22, lever arms of table 23): N tension
 * positive, My positive = tension at the bottom of the ledger (as the approval), N and N·m
 */
export function rosetteTension(h: LedgerHead, N: number, My: number): number {
  const eo = h === 'PLUS' ? 0.06 : 0.05;
  const eu = 0.05;
  const eRi = 0.035;
  const top = N * (1 - eRi / eo) + My / eo;
  const bottom = N * (1 + eRi / eu) - My / eu;
  let r = 0;
  if (N >= 0) r = My > eRi * N ? top : bottom;
  else if (My < (eu + eRi) * N) r = bottom;
  else if (My > -(eo - eRi) * N) r = top;
  return Math.max(r, 0);
}

/** factors ω of opposite ledger connections (table 24): [for positive, for negative moments] */
export function oppositeOmega(h: LedgerHead, v: Variant): [number, number] {
  if (h !== 'PLUS') return v === '2c' ? [0.08, 0.08] : [0.04, 0.04];
  if (v === '1a') return [0.26, 0.26];
  if (v === '1b') return [0.14, 0.1];
  if (v === '2c') return [0.47, 0.69];
  return [0.42, 0.39];
}

/**
 * Calibration factors of the stiffnesses against PERI ForceControl (1: the values of the approval and
 * the tests). Only diagUBL differs, calibrated on 18_010 / 13_004 (decision log R-049); the others are
 * for comparisons.
 */
export const CALIB = {
  /** ledger connection: bending about y (vertical), z (horizontal), torsion; vertical spring c_z */
  connMy: 1,
  connMz: 1,
  connMx: 1,
  connCz: 1,
  /** stiffness of the nodes by the rosette of the standard's article (else all as 6 mm, R-021) */
  byArticle: false,
  /** ledger connection springs at their initial stiffness (no softening with the moment) */
  connLinear: false,
  /** rotational stiffness of the standard joints */
  joint: 1,
  /** standard joints by the hybrid model (rigid, free rotation φ0, spring: as PERI ForceControl); off:
   * the spring alone */
  jointHybrid: true,
  /** slip of the couplers */
  couplerSlip: 1,
  /** axial stiffness of the diagonals: all, and by type */
  diag: 1,
  diagUBK: 1,
  diagUBS: 1,
  /** ledger diagonals UBL: half the spring of tables 16 / 17 (as PERI ForceControl, R-049) */
  diagUBL: 0.5,
  diagUBH: 1,
  /** wind: equivalent strip of equipment along the deck levels (× its height) and toe boards by their
   * own face. As PERI ForceControl: the toe boards, no strip (R-051) */
  windStrip: 0,
  windPlates: 1,
};
export const jointK = () => JOINT.k * CALIB.joint;

/**
 * Permissible uniform line load of the ledgers as single-span beams, kN/m by the system length in cm
 * (PERI Tabellenbuch 05/2021, p. 24 – 26; characteristic loads, γ_F = 1.5 included). UH: 60×30×2 S235;
 * UH Plus / UH-2; UHV / UHV Plus / UHV-2 (top chord held sideways by the decks).
 */
export const LEDGER_ZUL_Q: Record<'UH' | 'PLUS' | 'UHV', Record<number, number>> = {
  UH: { 25: 34.8, 50: 34.8, 75: 16.2, 100: 9.5, 125: 6.2, 150: 4.45, 200: 2.63, 250: 1.74, 300: 1.24 },
  PLUS: { 25: 52, 33: 52, 50: 52, 67: 29.8, 75: 24.1, 100: 18.3, 125: 11.7, 150: 6.5, 175: 4.88, 200: 3.49, 225: 2.6, 250: 2.0, 300: 1.29 },
  UHV: { 150: 19.8, 200: 13.6, 250: 8.53, 300: 6.29 },
};

/**
 * Permissible loads of the brackets UCM without the bracket support UCM (PERI Tabellenbuch 05/2021,
 * p. 48): single load at the tip F and line load q, characteristic; by the length B in cm.
 */
export const BRACKET_ZUL: Record<number, { F: number; q: number }> = { 50: { F: 3.58 * kN, q: 15.1 * kN }, 75: { F: 3.81 * kN, q: 10.6 * kN } };
export function bracketZul(B: number): { F: number; q: number } | undefined {
  const key = Object.keys(BRACKET_ZUL)
    .map(Number)
    .find((k) => Math.abs(k - B * 100) <= 6);
  return key === undefined ? undefined : BRACKET_ZUL[key];
}

/** permissible line load of a ledger of the system length L (m), N/m; undefined: not in the table */
export function ledgerZulQ(head: LedgerHead, uhv: boolean, L: number): number | undefined {
  const t = LEDGER_ZUL_Q[uhv ? 'UHV' : head === 'PLUS' ? 'PLUS' : 'UH'];
  const cm = L * 100;
  // the length of the table nearest to the ledger (within 3 cm: UH-2 72 as 75, but not UH-2 104, a 2 mm
  // profile, as the 100 of 2.4 / 3 mm)
  const key = Object.keys(t)
    .map(Number)
    .find((k) => Math.abs(k - cm) <= 3.05);
  return key === undefined ? undefined : t[key] * kN;
}

/**
 * Permissible single load in mid-span of the ledgers as single-span beams, kN by the system length in
 * cm (PERI Tabellenbuch 05/2021, p. 24 – 26, column "Einzellast zul. F"; characteristic, γ_F = 1.5
 * included; UHV: the top chord held sideways by the decks).
 */
export const LEDGER_ZUL_F: Record<'UH' | 'PLUS' | 'UHV', Record<number, number>> = {
  UH: { 25: 8.18, 50: 8.18, 75: 5.69, 100: 4.39, 125: 3.58, 150: 3.06, 200: 2.4, 250: 1.98, 300: 1.69 },
  PLUS: { 25: 12.2, 33: 12.2, 50: 12.2, 67: 9.41, 75: 8.5, 100: 8.62, 125: 6.96, 150: 4.54, 175: 3.97, 200: 3.52, 225: 3.17, 250: 2.88, 300: 2.45 },
  UHV: { 150: 12.6, 200: 10.93, 250: 9.33, 300: 8.2 },
};

/**
 * Permissible loads of a ledger of the system length L (m) as a single-span beam (Tabellenbuch p. 24 –
 * 26): line load q, N/m; single load in mid-span F, N; end reaction V, N (UH 6.6 kN; UH Plus / UH-2
 * 10.0 kN, the profiles of 2.4 / 3 mm of the lengths 100 and 125: 14.0 kN; UHV 20.3 kN). The loads go
 * on into the rosettes and standards (not in these values). Undefined: the length is not in the table.
 */
export function ledgerZul(head: LedgerHead, uhv: boolean, L: number): { q: number; F: number; V: number } | undefined {
  const fam = uhv ? 'UHV' : head === 'PLUS' ? 'PLUS' : 'UH';
  const cm = L * 100;
  const key = Object.keys(LEDGER_ZUL_Q[fam])
    .map(Number)
    .find((k) => Math.abs(k - cm) <= 3.05);
  if (key === undefined || LEDGER_ZUL_F[fam][key] === undefined) return undefined;
  const V = fam === 'UHV' ? 20.3 : fam === 'UH' ? 6.6 : key === 100 || key === 125 ? 14 : 10;
  return { q: LEDGER_ZUL_Q[fam][key] * kN, F: LEDGER_ZUL_F[fam][key] * kN, V: V * kN };
}

/**
 * Permissible compression of a scaffold tube Ø 48.3 × 3.2 S235 joined with couplers of class B, by its
 * length between the couplers, N (Tabellenbuch p. 14: a chart, read off; eccentricity of the couplers
 * 57 mm, bow l / 250): 8.5 kN up to 2.25 m, 4.9 kN at 4.0 m. In tension the coupler: 9.1 kN.
 */
export function coupledTubeZul(L: number): number {
  const pts: [number, number][] = [[2.25, 8.4], [2.5, 7.7], [2.75, 7.2], [3, 6.6], [3.25, 6.1], [3.5, 5.6], [3.75, 5.2], [4, 4.8]];
  if (L <= pts[0][0]) return pts[0][1] * kN;
  for (let i = 0; i + 1 < pts.length; i++) if (L <= pts[i + 1][0]) return (pts[i][1] + ((pts[i + 1][1] - pts[i][1]) * (L - pts[i][0])) / (pts[i + 1][0] - pts[i][0])) * kN;
  // longer than the chart: as the buckling of the tube falls, with the square of the length
  return pts[pts.length - 1][1] * kN * (4 / L) ** 2;
}

/**
 * Couplers EN 74-1 class B (EN 12811-1, table C.1, γ_M = 1.1): slip F_s,Rd = 15 / 1.1 = 13.6 kN,
 * pull-apart F_p,Rd = 30 / 1.1 = 27.3 kN, cruciform moment M_B,Rd = 0.8 / 1.1 = 0.727 kNm.
 */
export const COUPLER = { FsRd: (15 * kN) / 1.1, FpRd: (30 * kN) / 1.1, MBRd: (80 * kNcm) / 1.1 };
/** design slip resistance of a coupler */
export const COUPLER_RD = COUPLER.FsRd;

/**
 * Check of a right-angle coupler as PERI ForceControl (60 utilisations of 9 reports reproduced;
 * handbook 5.5 / 5.6): the greatest of the single checks of EN 12811-1, table C.1 — slip along either
 * tube max(|F_s1|, |F_s2|) / F_s,Rd, cruciform moment M / M_B,Rd (the pull-apart force F_p / F_p,Rd is
 * within the interaction) — and the interaction (F_s1 + F_s2) / (2·F_s,Rd) + F_p / F_p,Rd + M / (2·M_B,Rd) (EN 12811-1,
 * Eq. 10; ForceControl takes the pull-apart force against F_p,Rd and the moment about the axis of
 * the coupler against 2·M_B,Rd). Fs1, Fs2: forces along the two tubes, Fp: across both, M: moment
 * about the axis of the coupler.
 */
export function couplerUtilisation(Fp: number, Fs1: number, Fs2: number, M = 0): { eta: number; eq: 'C.1' | '10' } {
  const s1 = Math.abs(Fs1);
  const s2 = Math.abs(Fs2);
  const slip = Math.max(Math.max(s1, s2) / COUPLER.FsRd, Math.abs(M) / COUPLER.MBRd);
  const inter = (s1 + s2) / (2 * COUPLER.FsRd) + Math.abs(Fp) / COUPLER.FpRd + Math.abs(M) / (2 * COUPLER.MBRd);
  return inter > slip ? { eta: inter, eq: '10' } : { eta: slip, eq: 'C.1' };
}

/**
 * Scaffold tube Ø48.3 × 3.2 of S235 (anchor tubes, bracing tubes) as PERI ForceControl checks it
 * (DIN 4420-1, table 7; handbook 2.1.1): N_pl,Rd = 96.9 kN, M_pl,Rd = 1.25·W_el·f_yd = 128.1 kNcm,
 * V_pl,Rd = 35.6 kN, M_pl,t,Rd = 126.1 kNcm (the torsion goes with the shear into v).
 */
export const SCAFFOLD_TUBE = { NRd: 96.9 * kN, MRd: 128.1 * kNcm, VRd: 35.6 * kN, MtRd: 126.1 * kNcm };

/**
 * slip stiffness of a coupler along the tube (secant): 15 kN at a slip of 3 mm, calibrated with PERI
 * ForceControl 18_012 (EN 74-1 class B allows up to 7 mm at the characteristic slip force, see the
 * decision log R-033 / O-7). A tube on couplers is a spring of its two couplers in series with the
 * tube (as the axial slip diagrams of the coupler hinges in PERI ForceControl).
 */
export const COUPLER_SLIP_K = (15 * kN) / 0.003;
export const couplerSlipK = () => COUPLER_SLIP_K * CALIB.couplerSlip;

export interface DiagonalData {
  /** axial stiffness in tension / compression, N */
  eaT: number;
  eaC: number;
  /** resistances in tension / compression, N */
  nT: number;
  nC: number;
  /** slack, m */
  slack: number;
  /** the bay is not in the table of the approval: the values of the nearest row */
  approx?: boolean;
}

// L, H [m]; tension R8: EA [kN], N_Rd [kN]; tension R6; compression R8; compression R6
const UBK: number[][] = [
  [1.5, 0.5, 1970.0, 10.2, 1910.0, 10.3, 2020.0, 10.1, 750.0, 10.3],
  [2.0, 0.5, 2580.0, 9.77, 2500.0, 9.98, 2710.0, 9.77, 970.0, 9.98],
  [2.5, 0.5, 3160.0, 9.64, 3080.0, 9.85, 2540.0, 9.62, 1070.0, 9.62],
  [3.0, 0.5, 3740.0, 9.58, 3660.0, 9.78, 2600.0, 6.64, 1240.0, 6.64],
  [1.0, 1.0, 2210.0, 13.2, 2050.0, 9.88, 1140.0, 12.2, 730.0, 7.62],
  [1.04, 1.0, 2460.0, 13.2, 2360.0, 10.3, 1700.0, 12.4, 1140.0, 7.77],
  [1.25, 1.0, 2200.0, 13.2, 2070.0, 11.4, 1400.0, 12.0, 790.0, 8.62],
  [1.5, 1.0, 2460.0, 12.7, 2250.0, 12.6, 1970.0, 11.8, 850.0, 9.75],
  [2.0, 1.0, 2920.0, 11.6, 2780.0, 11.5, 2380.0, 10.7, 1090.0, 11.0],
  [2.5, 1.0, 3420.0, 10.8, 3300.0, 10.7, 2590.0, 8.52, 1200.0, 8.52],
  [3.0, 1.0, 3960.0, 10.0, 3830.0, 10.2, 2280.0, 6.09, 1310.0, 6.09],
  [1.5, 1.5, 3190.0, 13.2, 3010.0, 10.5, 1570.0, 11.3, 1090.0, 7.83],
  [2.0, 1.5, 3460.0, 13.1, 3130.0, 13.0, 2220.0, 9.74, 1310.0, 9.24],
  [2.5, 1.5, 3860.0, 12.1, 3640.0, 12.0, 2210.0, 7.15, 1380.0, 7.15],
  [3.0, 1.5, 4320.0, 11.5, 4120.0, 11.3, 1970.0, 5.32, 1660.0, 5.32],
  [0.72, 2.0, 3560.0, 9.69, 3090.0, 6.07, 1970.0, 9.69, 1350.0, 6.07],
  [0.75, 2.0, 3360.0, 9.73, 3060.0, 6.09, 1420.0, 9.73, 1120.0, 6.09],
  [1.0, 2.0, 3500.0, 10.5, 3230.0, 6.69, 1460.0, 10.1, 1190.0, 6.34],
  [1.04, 2.0, 3790.0, 10.6, 3340.0, 6.8, 2050.0, 10.2, 1460.0, 6.38],
  [1.25, 2.0, 3670.0, 11.4, 3470.0, 7.44, 1540.0, 10.5, 1270.0, 6.65],
  [1.5, 2.0, 3890.0, 12.2, 3750.0, 8.35, 1900.0, 9.49, 1310.0, 7.03],
  [2.0, 2.0, 4100.0, 13.2, 3920.0, 10.8, 1970.0, 7.48, 1820.0, 7.48],
  [2.5, 2.0, 4360.0, 13.2, 3960.0, 13.2, 1890.0, 5.81, 1720.0, 5.81],
  [3.0, 2.0, 4800.0, 12.4, 4450.0, 12.3, 1690.0, 4.5, 1520.0, 4.5],
];
const UBS: number[][] = [
  [1.0, 1.0, 4550.0, 16.8, 2730.0, 11.8, 4670.0, 14.9, 3270.0, 10.4],
  [1.5, 1.0, 6130.0, 15.8, 3680.0, 11.1, 4790.0, 15.8, 3350.0, 11.1],
  [2.0, 1.0, 8110.0, 14.5, 4870.0, 10.2, 4080.0, 14.4, 2860.0, 10.1],
  [2.5, 1.0, 10470.0, 14.0, 6280.0, 9.8, 3070.0, 10.9, 2150.0, 7.6],
  [3.0, 1.0, 12640.0, 13.7, 7580.0, 9.8, 3140.0, 8.4, 2200.0, 5.9],
  [1.0, 1.5, 5250.0, 14.6, 3150.0, 10.2, 5200.0, 13.8, 3640.0, 9.7],
  [1.5, 1.5, 6320.0, 17.2, 3790.0, 12.0, 4200.0, 15.0, 2940.0, 10.5],
  [2.0, 1.5, 7830.0, 16.1, 4700.0, 11.3, 3710.0, 12.2, 2600.0, 8.6],
  [2.5, 1.5, 9460.0, 15.3, 5680.0, 10.7, 3310.0, 9.58, 2320.0, 6.7],
  [3.0, 1.5, 11710.0, 14.5, 7030.0, 10.2, 2890.0, 7.54, 2020.0, 5.3],
  [2.0, 2.0, 8120.0, 17.0, 4870.0, 11.9, 3340.0, 10.0, 2340.0, 7.0],
  [2.5, 2.0, 9400.0, 16.2, 5640.0, 11.3, 2910.0, 8.17, 2040.0, 5.7],
  [3.0, 2.0, 10790.0, 15.7, 6470.0, 11.0, 2700.0, 6.52, 1890.0, 4.6],
];
// L, B [m]; EA [kN]
const UBH: number[][] = [
  [1.0, 1.0, 6900],
  [1.25, 1.0, 7430],
  [1.25, 1.25, 7840],
  [1.5, 0.67, 7560],
  [1.5, 0.72, 7610],
  [1.5, 0.75, 7650],
  [1.5, 1.0, 7920],
  [1.5, 1.04, 7950],
  [1.5, 1.25, 8150],
  [1.5, 1.5, 8410],
  [2.0, 0.67, 8410],
  [2.0, 0.72, 8420],
  [2.0, 0.75, 8420],
  [2.0, 1.0, 8490],
  [2.0, 1.04, 8490],
  [2.0, 1.25, 8500],
  [2.0, 1.5, 8520],
  [2.0, 2.0, 8190],
  [2.5, 0.67, 8470],
  [2.5, 0.72, 8460],
  [2.5, 0.75, 8450],
  [2.5, 1.0, 8370],
  [2.5, 1.04, 8350],
  [2.5, 1.25, 8190],
  [2.5, 1.5, 8010],
  [2.5, 2.0, 7220],
  [2.5, 2.5, 5850],
  [3.0, 0.67, 7590],
  [3.0, 0.72, 7560],
  [3.0, 0.75, 7540],
  [3.0, 1.0, 7330],
  [3.0, 1.04, 7290],
  [3.0, 1.25, 6990],
  [3.0, 1.5, 6660],
  [3.0, 2.0, 5510],
  [3.0, 2.5, 3910],
  [3.0, 3.0, 2310],
];

function nearestRow(t: number[][], L: number, H: number): number[] {
  return t.reduce((a, b) => (Math.abs(b[0] - L) + Math.abs(b[1] - H) < Math.abs(a[0] - L) + Math.abs(a[1] - H) ? b : a));
}
/** the bay L × H is more than 6 cm off the row taken for it */
const offRow = (r: number[], L: number, H: number) => (Math.abs(r[0] - L) > 0.06 || Math.abs(r[1] - H) > 0.06 ? { approx: true } : {});

// annex A, table A.1 (UBK) and A.2 (UBK-2), same columns as table 15; with the static model of annex A
// pages 20 / 21 (diagonal head e_x = 8.3 cm beside the standard, e_y = 3.6 cm (UBK) / 5.0 cm (UBK-2))
const UBK_A1: number[][] = [
  [1.5, 0.5, 2720, 10.2, 2820, 10.3, 2960, 10.1, 1940, 10.3],
  [2.0, 0.5, 3540, 9.77, 3710, 9.98, 3600, 9.77, 2570, 9.98],
  [2.5, 0.5, 4320, 9.64, 4570, 9.85, 3520, 9.64, 2730, 9.85],
  [3.0, 0.5, 5080, 9.58, 5400, 9.78, 3130, 8.17, 2650, 8.17],
  [1.0, 1.0, 2410, 13.2, 2320, 9.88, 1650, 12.2, 1100, 7.62],
  [1.04, 1.0, 2460, 13.2, 2360, 10.3, 1700, 12.4, 1140, 7.77],
  [1.25, 1.0, 2710, 13.2, 2620, 11.4, 2150, 12.0, 1330, 8.62],
  [1.5, 1.0, 3050, 13.2, 2960, 13.2, 2700, 11.8, 1590, 9.75],
  [2.0, 1.0, 3720, 12.3, 3770, 11.5, 3150, 10.7, 2100, 11.0],
  [2.5, 1.0, 4490, 10.8, 4610, 10.7, 3040, 9.74, 2290, 9.74],
  [3.0, 1.0, 5270, 10.0, 5450, 10.2, 2970, 7.65, 2390, 7.65],
  [1.5, 1.5, 3560, 13.2, 3420, 10.5, 2360, 11.3, 1610, 7.83],
  [2.0, 1.5, 4160, 13.2, 4020, 13.2, 2840, 10.3, 1880, 9.24],
  [2.5, 1.5, 4780, 13.2, 4760, 12.2, 2820, 8.63, 2060, 8.63],
  [3.0, 1.5, 5450, 12.1, 5530, 11.3, 2760, 6.91, 2160, 6.91],
  [0.72, 2.0, 3560, 9.69, 3090, 6.07, 1970, 9.69, 1350, 6.07],
  [0.75, 2.0, 3570, 9.73, 3110, 6.09, 1970, 9.73, 1360, 6.09],
  [1.0, 2.0, 3750, 10.5, 3310, 6.69, 2050, 10.1, 1450, 6.34],
  [1.04, 2.0, 3790, 10.6, 3340, 6.8, 2050, 10.2, 1460, 6.38],
  [1.25, 2.0, 3990, 11.4, 3550, 7.44, 2110, 10.5, 1550, 6.65],
  [1.5, 2.0, 4170, 12.5, 3860, 8.35, 2270, 10.2, 1670, 7.03],
  [2.0, 2.0, 4660, 13.2, 4480, 10.8, 2600, 8.91, 1820, 7.94],
  [2.5, 2.0, 5250, 13.2, 5050, 13.2, 2620, 7.38, 1920, 7.38],
  [3.0, 2.0, 5850, 13.2, 5730, 12.8, 2550, 6.08, 1980, 6.08],
];
const UBK_A2: number[][] = [
  [1.5, 0.5, 1970, 10.9, 1910, 10.8, 2020, 10.9, 750, 10.8],
  [2.0, 0.5, 2580, 10.5, 2500, 10.4, 2710, 10.5, 970, 10.4],
  [2.5, 0.5, 3160, 10.4, 3080, 10.3, 2540, 9.62, 1070, 9.62],
  [3.0, 0.5, 3740, 10.3, 3660, 10.2, 2600, 6.64, 1240, 6.64],
  [1.0, 1.0, 2210, 13.3, 2050, 10.4, 1140, 13.3, 730, 9.36],
  [1.25, 1.0, 2200, 13.8, 2070, 12.5, 1400, 13.8, 790, 10.6],
  [1.5, 1.0, 2460, 12.7, 2250, 12.6, 1970, 12.7, 850, 12.0],
  [2.0, 1.0, 2920, 11.6, 2780, 11.5, 2380, 11.6, 1090, 11.5],
  [2.5, 1.0, 3420, 11.1, 3300, 11.0, 2590, 8.52, 1200, 8.52],
  [3.0, 1.0, 3960, 10.8, 3830, 10.7, 2280, 6.09, 1310, 6.09],
  [1.5, 1.5, 3190, 13.6, 3010, 10.9, 1570, 13.3, 1090, 9.62],
  [2.0, 1.5, 3460, 13.1, 3130, 13.0, 2220, 9.74, 1310, 9.74],
  [2.5, 1.5, 3860, 12.1, 3640, 12.0, 2210, 7.15, 1380, 7.15],
  [3.0, 1.5, 4320, 11.5, 4120, 11.4, 1970, 5.32, 1660, 5.32],
  [0.75, 2.0, 3360, 10.6, 3060, 7.49, 1420, 10.6, 1120, 7.49],
  [1.0, 2.0, 3500, 11.0, 3230, 7.98, 1460, 11.0, 1190, 7.79],
  [1.25, 2.0, 3670, 11.6, 3470, 8.59, 1540, 10.5, 1270, 8.18],
  [1.5, 2.0, 3890, 12.2, 3750, 9.31, 1900, 9.49, 1310, 8.64],
  [2.0, 2.0, 4100, 13.8, 3920, 11.1, 1970, 7.48, 1850, 7.48],
  [2.5, 2.0, 4360, 13.4, 3960, 13.3, 1890, 5.81, 1720, 5.81],
  [3.0, 2.0, 4800, 12.4, 4450, 12.3, 1690, 4.5, 1520, 4.5],
];

/** offsets of the diagonal head of UBK / UBK-2 in the model of annex A (pages 20 / 21), m */
export const UBK_HEAD = { ex: 0.083, ey: 0.036, ey2: 0.05 };

/**
 * node diagonal UBK / UBK-2 for the bay L × H; slack 1.0 cm (rosette 8 mm) / 1.2 cm (6 mm).
 * `annexA`: values of annex A, table A.1 (UBK) / A.2 (UBK-2) for the model with the eccentric diagonal
 * head; else table 15 (total stiffness of the diagonal with its connections).
 */
export function ubkData(L: number, H: number, r6: boolean, annexA?: { ubk2: boolean }): DiagonalData {
  const r = nearestRow(annexA ? (annexA.ubk2 ? UBK_A2 : UBK_A1) : UBK, L, H);
  const o = r6 ? 2 : 0;
  return { eaT: r[2 + o] * kN, nT: r[3 + o] * kN, eaC: r[6 + o] * kN, nC: r[7 + o] * kN, slack: r6 ? 0.012 : 0.01, ...offRow(r, L, H) };
}

/** bracing diagonal UBS (table 14); slack 0.1 cm (rosette 8 mm) / 0.3 cm (6 mm) */
export function ubsData(L: number, H: number, r6: boolean): DiagonalData {
  const r = nearestRow(UBS, L, H);
  const o = r6 ? 2 : 0;
  return { eaT: r[2 + o] * kN, nT: r[3 + o] * kN, eaC: r[6 + o] * kN, nC: r[7 + o] * kN, slack: r6 ? 0.003 : 0.001, ...offRow(r, L, H) };
}

/** horizontal diagonal UBH Flex (table 19) for the bay L × B (L ≥ B); slack 0.2 cm */
export function ubhData(L0: number, B0: number): DiagonalData {
  const L = Math.max(L0, B0);
  const B = Math.min(L0, B0);
  const r = nearestRow(UBH, L, B);
  const n = (r[0] === 3 && r[1] === 3 ? 11.1 : 11.2) * kN;
  return { eaT: r[2] * kN, eaC: r[2] * kN, nT: n, nC: n, slack: 0.002, ...offRow(r, L, B) };
}

// Riegeldiagonale UBL / UBL-2 (tables 16: at UH, 17: at UH Plus / UH-2): L, H [m]; spring Cd in
// tension [kN/cm], N_Rd compression [kN], Cd compression linear, Cd1, Cd2 bilinear [kN/cm];
// N_Rd tension 9.64 kN (UH) / 12.3 kN (UH Plus). From the PDF text: where the merged cell 12.3 kN of
// table 17 landed in the compression column, the value of the next longer field is taken; rows
// 1.33 / 1.50 × 2.00 and the merged compression cells of table 17 as in the page image (p. 35 / 36).
const UBL_UH: number[][] = [
  [0.5, 0.5, 28.1, 9.64, 27.1, 27.3, 26.8],
  [0.67, 0.5, 27.6, 9.64, 26.5, 26.7, 26.1],
  [0.72, 0.5, 27.4, 9.64, 26.3, 26.5, 25.9],
  [0.75, 0.5, 27.3, 9.64, 26.1, 26.4, 25.6],
  [1, 0.5, 26.5, 9.64, 24.8, 25.1, 24.3],
  [1.04, 0.5, 26.2, 9.64, 24.5, 24.9, 23.9],
  [1.25, 0.5, 25.5, 9.64, 23.1, 23.6, 22.2],
  [1.5, 0.5, 24.8, 9.64, 21.4, 22.1, 20.1],
  [1.75, 0.5, 24, 9.64, 19.3, 20.4, 17.4],
  [2, 0.5, 23.4, 9.64, 16.9, 18.7, 14.3],
  [2.25, 0.5, 22.8, 9.64, 14.1, 16.7, 10.7],
  [2.5, 0.5, 22.3, 9.44, 10.9, 14.6, 7.26],
  [2.75, 0.5, 21.9, 8.61, 8.63, 13, 5.16],
  [3, 0.5, 21.5, 7.52, 7.26, 11.8, 4.1],
  [0.5, 1, 25.9, 9.64, 23.8, 24.2, 23],
  [0.67, 1, 25.7, 9.64, 23.4, 23.8, 22.6],
  [0.72, 1, 25.6, 9.64, 23.3, 23.7, 22.4],
  [0.75, 1, 25.5, 9.64, 23.1, 23.6, 22.2],
  [1, 1, 25.1, 9.64, 22.2, 22.8, 21],
  [1.04, 1, 24.9, 9.64, 22, 22.6, 20.8],
  [1.25, 1, 24.5, 9.64, 20.8, 21.6, 19.3],
  [1.5, 1, 24, 9.64, 19.1, 20.3, 17.1],
  [1.75, 1, 23.4, 9.64, 17.1, 18.8, 14.4],
  [2, 1, 22.9, 9.64, 14.6, 17.1, 11.4],
  [2.25, 1, 22.4, 9.61, 11.7, 15.2, 8.05],
  [2.5, 1, 22, 9.05, 9.19, 13.5, 5.62],
  [2.75, 1, 21.6, 7.95, 7.8, 12.3, 4.5],
  [3, 1, 21.3, 7, 6.65, 11.2, 3.66],
  [0.5, 1.5, 24.2, 9.64, 19.8, 20.8, 18.1],
  [0.67, 1.5, 24.1, 9.64, 19.5, 20.6, 17.7],
  [0.72, 1.5, 24, 9.64, 19.4, 20.5, 17.5],
  [0.75, 1.5, 24, 9.64, 19.3, 20.4, 17.4],
  [1, 1.5, 23.7, 9.64, 18.4, 19.8, 16.2],
  [1.04, 1.5, 23.7, 9.64, 18.2, 19.6, 15.9],
  [1.25, 1.5, 23.4, 9.64, 17.1, 18.8, 14.4],
  [1.5, 1.5, 23, 9.64, 15.4, 17.6, 12.3],
  [1.75, 1.5, 22.7, 9.64, 13.3, 16.2, 9.76],
  [2, 1.5, 22.3, 9.46, 10.9, 14.6, 7.23],
  [2.25, 1.5, 22, 8.85, 8.96, 13.3, 5.43],
  [2.5, 1.5, 21.6, 7.9, 7.74, 12.2, 4.46],
  [2.75, 1.5, 21.3, 7.04, 6.7, 11.3, 3.7],
  [3, 1.5, 21, 6.3, 5.76, 10.4, 3.04],
  [0.5, 2, 22.9, 9.64, 14.6, 17.1, 11.4],
  [0.67, 2, 22.8, 9.64, 14.3, 16.8, 11],
  [0.72, 2, 22.8, 9.64, 14.2, 16.8, 10.8],
  [0.75, 2, 22.8, 9.64, 14.1, 16.7, 10.7],
  [1, 2, 22.7, 9.64, 13.1, 16, 9.53],
  [1.04, 2, 22.6, 9.64, 12.9, 15.9, 9.31],
  [1.25, 2, 22.4, 9.61, 11.7, 15.2, 8.05],
  [1.5, 2, 22.2, 9.35, 10.3, 14.2, 6.61],
  [1.75, 2, 22, 8.85, 8.96, 13.3, 5.43],
  [2, 2, 21.7, 8.1, 8.01, 12.5, 4.66],
  [2.25, 2, 21.4, 7.38, 7.11, 11.7, 3.99],
  [2.5, 2, 21.2, 6.72, 6.23, 10.9, 3.36],
  [2.75, 2, 20.9, 6.07, 5.52, 10.1, 2.88],
  [3, 2, 20.7, 5.49, 4.89, 9.44, 2.49],
];
const UBL_PLUS: number[][] = [
  [0.5, 0.5, 28.1, 12.3, 27.1, 27.2, 26.8],
  [0.67, 0.5, 27.7, 12.3, 26.4, 26.6, 26.1],
  [0.72, 0.5, 27.5, 12.3, 26.1, 26.4, 25.7],
  [0.75, 0.5, 27.4, 12.2, 26, 26.2, 25.5],
  [1, 0.5, 26.5, 11.9, 24.5, 24.9, 23.8],
  [1.04, 0.5, 26.4, 11.9, 24.3, 24.7, 23.6],
  [1.25, 0.5, 25.7, 11.6, 22.9, 23.4, 21.8],
  [1.5, 0.5, 24.9, 11.2, 21, 21.9, 19.4],
  [1.75, 0.5, 24.2, 10.8, 18.9, 20.2, 16.6],
  [2, 0.5, 23.6, 10.4, 16.4, 18.4, 13.5],
  [2.25, 0.5, 23.1, 9.93, 13.8, 16.5, 10.3],
  [2.5, 0.5, 22.7, 9.44, 10.9, 14.6, 7.26],
  [2.75, 0.5, 22.3, 8.61, 8.63, 13, 5.16],
  [3, 0.5, 21.9, 7.52, 7.26, 11.8, 4.1],
  [0.5, 1, 26, 11.8, 23.5, 24, 22.7],
  [0.67, 1, 25.8, 11.7, 23.1, 23.7, 22.1],
  [0.72, 1, 25.7, 11.6, 23, 23.5, 22],
  [0.75, 1, 25.7, 11.6, 22.9, 23.4, 21.8],
  [1, 1, 25.2, 11.4, 21.8, 22.6, 20.4],
  [1.04, 1, 25.1, 11.4, 21.6, 22.3, 20.2],
  [1.25, 1, 24.7, 11.1, 20.4, 21.4, 18.6],
  [1.5, 1, 24.2, 10.8, 18.6, 20.1, 16.3],
  [1.75, 1, 23.7, 10.5, 16.6, 18.5, 13.7],
  [2, 1, 23.2, 10, 14.3, 16.9, 10.9],
  [2.25, 1, 22.8, 9.61, 11.7, 15.2, 8.05],
  [2.5, 1, 22.4, 9.05, 9.19, 13.5, 5.62],
  [2.75, 1, 22.1, 7.95, 7.8, 12.3, 4.5],
  [3, 1, 21.7, 7, 6.65, 11.2, 3.66],
  [0.5, 1.5, 24.4, 10.9, 19.4, 20.6, 17.4],
  [0.67, 1.5, 24.3, 10.9, 19.1, 20.3, 16.9],
  [0.72, 1.5, 24.2, 10.9, 18.9, 20.2, 16.7],
  [0.75, 1.5, 24.2, 10.8, 18.9, 20.2, 16.6],
  [1, 1.5, 24, 10.7, 17.9, 19.5, 15.4],
  [1.04, 1.5, 23.9, 10.6, 17.7, 19.4, 15.2],
  [1.25, 1.5, 23.7, 10.5, 16.6, 18.5, 13.7],
  [1.5, 1.5, 23.3, 10.2, 15, 17.4, 11.7],
  [1.75, 1.5, 23, 9.84, 13.1, 16.1, 9.47],
  [2, 1.5, 22.7, 9.46, 10.9, 14.6, 7.23],
  [2.25, 1.5, 22.3, 8.85, 8.96, 13.3, 5.43],
  [2.5, 1.5, 22, 7.9, 7.74, 12.2, 4.46],
  [2.75, 1.5, 21.8, 7.04, 6.7, 11.3, 3.7],
  [3, 1.5, 21.5, 6.3, 5.76, 10.4, 3.04],
  [0.5, 2, 23.2, 10.0, 14.3, 16.9, 10.9],
  [0.67, 2, 23.1, 10.0, 14, 16.7, 10.5],
  [0.72, 2, 23.1, 9.97, 13.8, 16.6, 10.4],
  [0.75, 2, 23.1, 9.96, 13.7, 16.6, 10.3],
  [1, 2, 23, 9.81, 12.9, 16, 9.31],
  [1.04, 2, 22.9, 9.78, 12.7, 15.8, 9.14],
  [1.25, 2, 22.8, 9.61, 11.7, 15.2, 8.05],
  [1.33, 2, 22.6, 9.35, 10.3, 14.2, 6.61],
  [1.5, 2, 22.6, 9.35, 10.3, 14.2, 6.61],
  [1.75, 2, 22.3, 8.85, 8.96, 13.3, 5.43],
  [2, 2, 22.1, 8.1, 8.01, 12.5, 4.66],
  [2.25, 2, 21.9, 7.38, 7.11, 11.7, 3.99],
  [2.5, 2, 21.6, 6.72, 6.23, 10.9, 3.36],
  [2.75, 2, 21.4, 6.07, 5.52, 10.1, 2.88],
  [3, 2, 21.2, 5.49, 4.89, 9.44, 2.49],
];

/**
 * Compression resistance of the ledger diagonals by their design, kN (approval annex A, tables A.3 –
 * A.6, as PERI ForceControl takes them: handbook 5.1.1): UBL and UBL-2 at ledgers UH and at UH Plus /
 * UH-2, by the field "L/H" in cm. The tables 16 / 17 above hold the smaller of the two.
 */
const UBL_BY_TYPE: Record<'UH' | 'PLUS', Record<1 | 2, Record<string, number>>> = {
  UH: {
    1: { '100/50': 9.64, '150/50': 9.64, '200/50': 9.64, '250/50': 9.44, '300/50': 8.22, '104/100': 9.64, '150/100': 9.64, '200/100': 9.64, '250/100': 9.13, '300/100': 7.72, '100/150': 9.64, '150/150': 9.64, '200/150': 9.46, '250/150': 8.59, '300/150': 6.97, '75/200': 9.64, '100/200': 9.64, '150/200': 9.35, '200/200': 8.69, '250/200': 7.4, '300/200': 6.14 },
    2: { '100/50': 9.64, '150/50': 9.64, '200/50': 9.64, '250/50': 9.64, '300/50': 7.52, '100/100': 9.64, '150/100': 9.64, '200/100': 9.64, '250/100': 9.05, '300/100': 7.0, '100/150': 9.64, '150/150': 9.64, '200/150': 9.46, '250/150': 7.9, '300/150': 6.3, '75/200': 9.64, '100/200': 9.64, '150/200': 9.56, '200/200': 8.1, '250/200': 6.72, '300/200': 5.49 },
  },
  PLUS: {
    1: { '100/50': 11.9, '150/50': 11.2, '200/50': 10.4, '225/50': 9.93, '250/50': 9.44, '300/50': 8.22, '104/100': 11.4, '150/100': 10.8, '200/100': 10.0, '225/100': 9.61, '250/100': 9.13, '300/100': 7.72, '100/150': 10.7, '150/150': 10.2, '200/150': 9.46, '225/150': 8.85, '250/150': 8.59, '300/150': 6.97, '75/200': 9.96, '100/200': 9.81, '150/200': 9.35, '175/200': 9.05, '200/200': 8.69, '225/200': 8.12, '250/200': 7.4, '300/200': 6.14 },
    2: { '100/50': 12.3, '150/50': 12.3, '200/50': 11.2, '225/50': 10.5, '250/50': 9.78, '300/50': 7.52, '100/100': 12.3, '150/100': 11.8, '200/100': 10.7, '225/100': 10.0, '250/100': 9.05, '300/100': 7.0, '100/150': 11.6, '150/150': 10.9, '200/150': 9.78, '225/150': 8.85, '250/150': 7.9, '300/150': 6.3, '75/200': 10.5, '100/200': 10.3, '150/200': 9.56, '175/200': 8.85, '200/200': 8.1, '225/200': 7.38, '250/200': 6.72, '300/200': 5.49 },
  },
};

/**
 * Ledger diagonal UBL / UBL-2 (tables 16 / 17) for the field L × H at ledgers UH or UH Plus; slack
 * 0.2 cm. The approval gives springs C_d [kN/cm]: EA = C_d · length of the diagonal. The flexibility
 * of the rosettes comes from the springs c_z of the ledgers the diagonal is fixed to (`connCz`).
 * `design`: 1 = UBL, 2 = UBL-2 where the article tells it: the compression resistance of that design
 * (annex A) for the fields of its table, else the smaller value of both.
 */
export function ublData(L: number, H: number, plus: boolean, length: number, design?: 1 | 2): DiagonalData {
  const t = plus ? UBL_PLUS : UBL_UH;
  // the next larger field (on the safe side for the resistance)
  const cand = t.filter((r) => r[0] >= L - 0.02 && r[1] >= H - 0.02);
  const r = cand.length ? nearestRow(cand, L, H) : nearestRow(t, L, H);
  const cd = (v: number) => v * 1e5 * length;
  let nC = r[3];
  if (design) {
    const own = UBL_BY_TYPE[plus ? 'PLUS' : 'UH'][design];
    const cm = (v: number) => Math.round(v * 100);
    // the field of the table (100 and 104 cm are one row)
    const v = own[`${cm(L)}/${cm(H)}`] ?? (Math.abs(L - 1) < 0.05 ? (own[`100/${cm(H)}`] ?? own[`104/${cm(H)}`]) : undefined);
    if (v !== undefined) nC = Math.max(nC, v);
  }
  return { eaT: cd(r[2]), eaC: cd(r[4]), nT: (plus ? 12.3 : 9.64) * kN, nC: nC * kN, slack: 0.002 };
}

/** reduction factor χ for flexural buckling, EN 1993-1-1 (curve a: α = 0.21 … c: 0.49) */
export function chi(lambdaBar: number, alpha: number): number {
  if (lambdaBar <= 0.2) return 1;
  const phi = 0.5 * (1 + alpha * (lambdaBar - 0.2) + lambdaBar * lambdaBar);
  return Math.min(1, 1 / (phi + Math.sqrt(phi * phi - lambdaBar * lambdaBar)));
}

/**
 * Scaffold spindles UJB / UJS (approval 3.2.9.5): equivalent cross-section after DIN 4425,
 * W_pl = 1.25 · W_el; steel S235 assumed, f_y,d = 235 / 1.1 N/mm² (the approval gives no grade).
 */
export const JACK = (() => {
  const A = 4.36e-4;
  const I = 4.96e-8;
  const Wpl = 4.04e-6;
  const fyd = 235e6 / 1.1;
  return { A, I, Wpl, NRd: A * fyd, MRd: Wpl * fyd };
})();

/**
 * Checks of the spindles as in PERI ForceControl (whose results this analysis follows), DIN 4420-1,
 * table 7 as a tube with the resistances of its handbook (2.1.1; yield strength of EN 12811-1, table B.1):
 * base jack UJB 38 (TR 38 × 6.1 from Ø48.3 × 5.0 S235, f_y = 320 N/mm²): N_pl,Rd = 126.3 kN,
 * M_pl,Rd = 119.2 kNcm, V_pl,Rd = 46.4 kN, M_pl,t,Rd = 116.8 kNcm (48 utilisations of five ForceControl
 * reports: all to ±0.01);
 * spindle of the spindle head SRU (TR 38 × 6.1 from Ø48.3 × 6.3 S355, f_y = 450 N/mm²): 224.6 kN,
 * 195.0 kNcm, 82.3 kN, 199.7 kNcm, and its compression N / N_c,Rd (EN 1993-1-1, 6.9) with
 * N_c,Rd = 75.4 kN (39 of 39 utilisations of the reports).
 */
export const JACK_CHECK = {
  foot: { NRd: 126.3 * kN, MRd: 119.2 * kNcm, VRd: 46.4 * kN, MtRd: 116.8 * kNcm },
  head: { NcRd: 75.4 * kN, NRd: 224.6 * kN, MRd: 195.0 * kNcm, VRd: 82.3 * kN, MtRd: 199.7 * kNcm },
};

/**
 * Top chord of the reinforced ledgers UHV / UHV Plus (RHP 60×30×3 S355) and UHV-2 (RHP 60×30×2.4
 * S460): its share of the axial force of the ledger (by the areas), the distance of the chord axes and
 * the buckling resistance out of the plane by the system length (ForceControl handbook 3.1.1; between
 * the lengths of the table the next longer one, beyond them with 1/L²). Decks or ledgers across hold
 * it: no check then.
 */
export const UHV_TOP: Record<'uhv' | 'uhv2', { share: number; h: number; NbRd: [number, number][] }> = {
  uhv: { share: 4.81 / 7.82, h: 0.11, NbRd: [[1.5, 44.6 * kN], [2.0, 40.3 * kN], [2.5, 35.0 * kN], [3.0, 29.1 * kN]] },
  uhv2: { share: 3.94 / 6.95, h: 0.11, NbRd: [[1.75, 41.4 * kN], [2.0, 37.3 * kN], [2.25, 32.1 * kN], [2.5, 26.6 * kN]] },
};
export function uhvTopBuckling(key: 'uhv' | 'uhv2', L: number): number {
  const t = UHV_TOP[key].NbRd;
  const row = t.find(([l]) => L <= l + 0.03);
  if (row) return row[1];
  const [l, n] = t[t.length - 1];
  return n * (l / L) ** 2;
}

/**
 * Ledger on a ledger (ledger receiver UHA, approval 3.2.2.1.4; ForceControl handbook 4.24): vertical
 * force it bears by the name of the part — UHA 2.5 kN, UHA-2 15.0 kN, the halves (with or without
 * spigot) 12.7 kN. The spigot of a half with a standard on it carries F_H,Rd = 7.5 kN across (4.25).
 */
export function uhaVzRd(name: string): number | undefined {
  if (!/\bUHA(-2)?\b/i.test(name)) return undefined;
  if (/halb|half|zapf|spigot/i.test(name)) return 12.7 * kN;
  return /\bUHA-2\b/i.test(name) ? 15.0 * kN : 2.5 * kN;
}
export const SPIGOT_FH_RD = 7.5 * kN;

/**
 * Hook of the scaffold anchor (wall tie) UWT, ForceControl handbook 5.8:
 * √((√((2·N)² + (2.9·V_y)²) / M_pl,Rd + N / N_pl,Rd)² + (V_y / V_pl,y,Rd)²) ≤ 1 with the lever arms
 * 2 and 2.9 cm, M_pl,Rd = 27.7 kNcm, N_pl,Rd = 82.1 kN, V_pl,y,Rd = 47.4 kN (N alone: 11.85 kN).
 * N along the anchor, Vy across it at the hook (N).
 */
export function uwtHookUtilisation(N: number, Vy = 0): number {
  const n = Math.abs(N) / kN;
  const v = Math.abs(Vy) / kN;
  return Math.hypot(Math.hypot(2 * n, 2.9 * v) / 27.7 + n / 82.1, v / 47.4);
}

/** uniformly distributed live load of the load classes 1…6 (EN 12811-1, table 3), N/m² */
export const CLASS_Q = [0, 750, 1500, 2000, 3000, 4500, 6000];

/**
 * Highest load class a deck may be used in for its span, m (approval table 29, decks on ledgers
 * UH / UH Plus / UH-2); undefined: the deck is not in the table. UDG-2 without its variant in the
 * name: the least of the variants.
 */
export function deckLoadClass(name: string, span: number): number | undefined {
  const l = span - 0.03;
  if (/\bUAF-2\b/i.test(name)) return 3;
  if (/\bUAF\b/i.test(name)) return 6;
  if (/\bUA[ACWLS]\b|\bUA[ACWLS][- ]|\bUAL-3\b|\bUAS-2\b/i.test(name)) return 3;
  if (/\bUDI\s*25(?!\d)/i.test(name)) return l <= 2.5 ? 6 : 5;
  if (/\bUDG-2\b/i.test(name)) return l <= 2.0 ? 6 : l <= 2.5 ? 5 : 4;
  if (/\bUDI\s*37|\bUDG\b/i.test(name)) return l <= 2.0 ? 6 : l <= 2.5 ? 5 : 4;
  return undefined;
}
