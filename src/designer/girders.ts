/**
 * ULS Flex girders of a designed section, checked as in the beam calculator (member model of the
 * lattice, PERI checks): held where the frame analysis holds the girder (its ends at the standards, a
 * standard going on below it to a support), loaded by the decks on its elements (characteristic G and
 * Q, the beam calculator combines them) and, as point loads, by what the frame puts on it elsewhere —
 * standards on or under its connectors, point loads, ballast: the largest design value of the
 * combinations divided by γ_F = 1.5 as a variable load (1.5 · Q gives it back), as the beams SRU / RCS
 * of the scaffold mode.
 */
import { pointLoad, udl } from '../core/defaults';
import type { BeamModel } from '../core/types';
import { GAMMA_F, type ScaffoldResult } from '../scaffold/analysis';
import { girderBeamModel, girderDesignation, type ScaffoldStructure } from '../scaffold/structure';
import { beamSummary } from '../ui/batch/summary';
import { cat, deckLoad, deckSpan, type Design } from './design';

export interface DesignGirder {
  /** T1, T2 … of the analysis */
  key: string;
  /** e.g. "ULS Flex 50 + 150 + 150 + 50" */
  name: string;
  /** its parts in the section */
  parts: string[];
  model: BeamModel;
  /** largest utilisation of the checks of the beam calculator (ULS and SLS) */
  eta: number;
  state: 'error' | 'fail' | 'ok';
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function designGirders(d: Design, st: ScaffoldStructure, r: ScaffoldResult): DesignGirder[] {
  const byId = new Map(d.parts.map((p) => [p.id, p]));
  return st.girders
    .filter((g) => g.product === 'ULSFLEX' && !g.flat)
    .map((g) => {
      const res = r.girders?.find((b) => b.part === g.parts[0]);
      const L = g.L;
      const sup = res ? [...new Set(res.points.filter((p) => p.support).map((p) => r3(p.t * L)))].sort((a, b) => a - b) : g.supports;
      const m = girderBeamModel({ ...g, supports: sup.length >= 2 ? sup : [0, L], loads: [] }, { p: 0, g: 0 });
      // position along the girder of a point of the section
      const at = (x: number) => r3((x - g.origin[0]) * g.u[0]);
      for (const id of g.parts) {
        const p = byId.get(id);
        if (!p?.deck || cat(p)?.kind !== 'girder') continue;
        const w = deckSpan(p);
        if (w <= 0) continue;
        const [s1, s2] = [at(p.x), at(p.x + cat(p).L)].sort((a, b) => a - b);
        m.loads.push(udl('G', Math.max(s1, 0), Math.min(s2, L), (d.settings.g * w) / 1e3));
        if (p.deck.work) m.loads.push(udl('Q', Math.max(s1, 0), Math.min(s2, L), (deckLoad(d, p) * w) / 1e3));
      }
      for (const q of res?.points ?? []) if (!q.support && q.F > 1) m.loads.push(pointLoad('Q', r3(q.t * L), q.F / GAMMA_F / 1e3));
      const s = beamSummary(m);
      return { key: g.key, name: girderDesignation(g), parts: g.parts.filter((id) => byId.has(id)), model: m, eta: s.eta, state: s.state };
    });
}
