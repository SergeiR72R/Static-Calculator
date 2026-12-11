/**
 * State of the designer: the section being drawn (saved in the browser), the undo history and the
 * last result of its analysis (with the section it belongs to).
 */
import { create } from 'zustand';
import { storage } from '../state/persist';
import type { ScaffoldResult } from '../scaffold/analysis';
import type { ModelNote } from '../scaffold/model';
import { DEFAULT_FAMILIES, FAMILIES } from './catalog';
import { DEFAULT_SETTINGS, emptyDesign, withSides, fitBallastOn, orphanClamps, type Design, type DesignAnchor, type BallastPlace, type DesignBallast, type DesignLoad, type DesignSettings, type Placed } from './design';

const KEY = 'balken.designer';
const FAM_KEY = 'balken.designer.families';
const VIEW_KEY = 'balken.designer.view';

/** what the drawing shows of the result */
export interface DesignView {
  /** nodes of the rosettes and joints of the standards: all, from a utilisation on, none */
  points: 'all' | 'threshold' | 'none';
  /** utilisation from which they are shown (points 'threshold'), 0…1 */
  threshold: number;
  /** reactions of the supports and forces of the anchors */
  reactions: boolean;
  /** shear force diagrams of the ledgers, brackets and standards */
  shear: boolean;
  /** ledgers set between two standards at any height (clamp rosettes UEV where there is no rosette) */
  ledgerFree?: boolean;
  /**
   * forces, reactions and anchor forces shown: design values (GZT, γ = 1.5 — those of the checks) or
   * characteristic values (γ = 1.0, as a hand calculation without partial factors)
   */
  values?: 'design' | 'char';
  /**
   * how the section is checked: the frame analysis (default), or the simple check with the tables of
   * PERI (loads taken down part by part, overturning; no wind, no frame action)
   */
  method?: 'frame' | 'simple';
}
export const DEFAULT_VIEW: DesignView = { points: 'all', threshold: 0.5, reactions: true, shear: true, ledgerFree: false, values: 'design', method: 'frame' };
const UNDO = 100;

export interface DesignRun {
  result: ScaffoldResult;
  notes: ModelNote[];
  /** the section it was calculated for */
  design: Design;
  /**
   * ballast without a weight: the least weight found (kg, the same on each such ballast; 0: none
   * needed), null when no weight up to the limit holds the section; the result is with this weight
   */
  gmin?: number | null;
  /** the section needs holding down and has no ballast to be found: where a ballast holds it and the
   * least weight (the same on each), null: no place found or no weight holds it */
  ballastPlan?: BallastPlace[] | null;
  /** the same section with the characteristic values (γ = 1.0), calculated when they are shown */
  charResult?: ScaffoldResult;
  /** ULS Flex girders checked in the beam calculator: utilisation and parts */
  girders?: { key: string; name: string; eta: number; parts: string[] }[];
}

interface DesignerState {
  design: Design;
  past: Design[];
  future: Design[];
  run: DesignRun | null;
  /** parts copied (with the anchors of copied standards) */
  clipboard: { parts: Placed[]; anchors: DesignAnchor[] } | null;
  copy: (ids: string[]) => void;
  /** the copied parts moved by (dx, dz) into the section (one step of the history); their new ids */
  paste: (dx: number, dz: number) => string[];
  /** series of parts shown in the catalogue (FAMILIES) */
  families: string[];
  setFamilies: (f: string[]) => void;
  view: DesignView;
  setView: (v: Partial<DesignView>) => void;
  /** change the section (one step of the undo history) */
  edit: (f: (d: Design) => Design) => void;
  addPart: (p: Omit<Placed, 'id'>) => string;
  /** several parts in one step of the history (a ledger with its clamp rosettes); their ids */
  addParts: (ps: Omit<Placed, 'id'>[]) => string[];
  updatePart: (id: string, patch: Partial<Placed>) => void;
  removeParts: (ids: string[]) => void;
  addAnchor: (a: Omit<DesignAnchor, 'id'>) => void;
  removeAnchor: (id: string) => void;
  updateAnchor: (id: string, patch: Partial<DesignAnchor>) => void;
  /** a ballast on a ledger or bracket; its id */
  addBallast: (b: Omit<DesignBallast, 'id'>) => string;
  updateBallast: (id: string, patch: Partial<DesignBallast>) => void;
  /** several ballasts at once (one step to undo) */
  addBallasts: (list: Omit<DesignBallast, 'id'>[]) => void;
  /** a point load on a part (P1, P2 …); its id */
  addLoad: (l: Omit<DesignLoad, 'id'>) => string;
  updateLoad: (id: string, patch: Partial<DesignLoad>) => void;
  setSettings: (s: Partial<DesignSettings>) => void;
  /** decks on one side or on both sides of the section: the setting and every deck (levels, brackets) */
  setSides: (sides: 1 | 2) => void;
  setName: (name: string) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
  load: (d: Design) => void;
  setRun: (r: DesignRun | null) => void;
}

/** a section as saved or given: every deck with its own load class (older ones: that of the settings) */
function normalise(d: Design): Design {
  const settings = { ...DEFAULT_SETTINGS, ...d.settings };
  return {
    ...emptyDesign(),
    ...d,
    anchors: d.anchors ?? [],
    ballast: d.ballast ?? [],
    loads: d.loads ?? [],
    settings,
    parts: d.parts.map((p) => (p.deck && p.deck.cls === undefined ? { ...p, deck: { ...p.deck, cls: settings.loadClass } } : p)),
  };
}

function loadDesign(): Design {
  try {
    const d = JSON.parse(storage.get(KEY) ?? 'null') as Design | null;
    if (d && Array.isArray(d.parts)) return normalise(d);
  } catch {
    /* ignore */
  }
  return emptyDesign();
}

function loadView(): DesignView {
  try {
    const v = JSON.parse(storage.get(VIEW_KEY) ?? 'null') as Partial<DesignView> | null;
    if (v && typeof v === 'object') return { ...DEFAULT_VIEW, ...v };
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_VIEW };
}

function loadFamilies(): string[] {
  try {
    // the second generation became the default: a choice saved before that is replaced by it once
    if (!storage.get(`${FAM_KEY}.gen2`)) {
      storage.set(`${FAM_KEY}.gen2`, '1');
      storage.set(FAM_KEY, JSON.stringify(DEFAULT_FAMILIES));
      return [...DEFAULT_FAMILIES];
    }
    const f = JSON.parse(storage.get(FAM_KEY) ?? 'null') as string[] | null;
    if (Array.isArray(f)) {
      // series added to the catalogue later: shown once (the clamp rosettes UEV, the base standards UVB 25 / 50,
      // ULS Flex) and saved with the choice — unticked later they stay hidden. (The marker `.added`: before,
      // only the marker was saved and the series was gone again on the next start; it comes back once.)
      const added = ['UEV', 'UVB 25/50', 'ULS Flex'].filter((x) => !f.includes(x) && !storage.get(`${FAM_KEY}.${x}.added`));
      for (const x of added) storage.set(`${FAM_KEY}.${x}.added`, '1');
      const out = [...f, ...added].filter((x) => FAMILIES.some((y) => y.id === x));
      if (added.length) storage.set(FAM_KEY, JSON.stringify(out));
      return out;
    }
  } catch {
    /* ignore */
  }
  return [...DEFAULT_FAMILIES];
}

const save = (d: Design) => {
  if (!storage.trySet(KEY, JSON.stringify(d))) storage.remove(KEY);
};

/** next free id with the prefix (D1, D2 …; A1 …) */
const nextId = (ids: string[], prefix: string) => {
  let n = 0;
  for (const id of ids) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return `${prefix}${n + 1}`;
};

export const useDesigner = create<DesignerState>()((set, get) => ({
  design: loadDesign(),
  past: [],
  future: [],
  run: null,
  clipboard: null,
  copy: (ids) => {
    const d = get().design;
    const parts = d.parts.filter((p) => ids.includes(p.id));
    if (!parts.length) return;
    set({ clipboard: { parts: structuredClone(parts), anchors: structuredClone(d.anchors.filter((a) => ids.includes(a.part))) } });
  },
  paste: (dx, dz) => {
    const cb = get().clipboard;
    if (!cb) return [];
    const map = new Map<string, string>();
    const r = (v: number) => Math.round(v * 1000) / 1000;
    get().edit((d) => {
      const ids = d.parts.map((p) => p.id);
      const parts = cb.parts.map((p) => {
        const id = nextId(ids, 'D');
        ids.push(id);
        map.set(p.id, id);
        return { ...structuredClone(p), id, x: r(p.x + dx), z: r(p.z + dz), ...(p.x2 !== undefined ? { x2: r(p.x2 + dx), z2: r((p.z2 ?? p.z) + dz) } : {}) };
      });
      const aIds = d.anchors.map((a) => a.id);
      const anchors = cb.anchors.map((a) => {
        const id = nextId(aIds, 'A');
        aIds.push(id);
        return { ...a, id, part: map.get(a.part)!, z: r(a.z + dz) };
      });
      return { ...d, parts: [...d.parts, ...parts], anchors: [...d.anchors, ...anchors] };
    });
    return [...map.values()];
  },
  view: loadView(),
  setView: (v) => {
    const view = { ...get().view, ...v };
    storage.set(VIEW_KEY, JSON.stringify(view));
    set({ view });
  },
  families: loadFamilies(),
  setFamilies: (families) => {
    storage.set(FAM_KEY, JSON.stringify(families));
    set({ families });
  },
  edit: (f) => {
    const d0 = get().design;
    const d = f(d0);
    if (d === d0) return;
    save(d);
    set({ design: d, past: [...get().past, d0].slice(-UNDO), future: [] });
  },
  addPart: (p) => {
    const id = nextId(
      get().design.parts.map((x) => x.id),
      'D',
    );
    get().edit((d) => ({ ...d, parts: [...d.parts, { ...p, id }] }));
    return id;
  },
  addParts: (ps) => {
    const ids = get().design.parts.map((x) => x.id);
    const out = ps.map(() => {
      const id = nextId(ids, 'D');
      ids.push(id);
      return id;
    });
    get().edit((d) => ({ ...d, parts: [...d.parts, ...ps.map((p, i) => ({ ...p, id: out[i] }))] }));
    return out;
  },
  updatePart: (id, patch) => get().edit((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
  removeParts: (ids) =>
    get().edit((d) => {
      const left = { ...d, parts: d.parts.filter((p) => !ids.includes(p.id)) };
      // clamp rosettes set with a ledger go with the last part on them
      const orphans = orphanClamps(left);
      return {
        ...left,
        parts: orphans.length ? left.parts.filter((p) => !orphans.includes(p.id)) : left.parts,
        // anchors selected themselves or on a removed standard
        anchors: d.anchors.filter((a) => !ids.includes(a.part) && !ids.includes(a.id)),
        // ballast selected itself or on a removed part
        ballast: (d.ballast ?? []).filter((b) => !ids.includes(b.part) && !ids.includes(b.id)),
        // point loads selected themselves or on a removed part
        loads: (d.loads ?? []).filter((l) => !ids.includes(l.part) && !ids.includes(l.id)),
      };
    }),
  addAnchor: (a) =>
    get().edit((d) => ({
      ...d,
      anchors: [
        ...d.anchors,
        {
          ...a,
          id: nextId(
            d.anchors.map((x) => x.id),
            'A',
          ),
        },
      ],
    })),
  removeAnchor: (id) => get().edit((d) => ({ ...d, anchors: d.anchors.filter((a) => a.id !== id) })),
  updateAnchor: (id, patch) => get().edit((d) => ({ ...d, anchors: d.anchors.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
  addBallast: (b) => {
    const id = nextId(
      (get().design.ballast ?? []).map((x) => x.id),
      'B',
    );
    get().edit((d) => ({ ...d, ballast: [...(d.ballast ?? []), fitBallastOn(d, { ...b, id })] }));
    return id;
  },
  addBallasts: (list) =>
    get().edit((d) => {
      const out = [...(d.ballast ?? [])];
      for (const b of list) out.push(fitBallastOn(d, { ...b, id: nextId(out.map((x) => x.id), 'B') }));
      return { ...d, ballast: out };
    }),
  updateBallast: (id, patch) => get().edit((d) => ({ ...d, ballast: (d.ballast ?? []).map((b) => (b.id === id ? fitBallastOn(d, { ...b, ...patch }) : b)) })),
  addLoad: (l) => {
    const id = nextId(
      (get().design.loads ?? []).map((x) => x.id),
      'P',
    );
    get().edit((d) => ({ ...d, loads: [...(d.loads ?? []), { ...l, id }] }));
    return id;
  },
  updateLoad: (id, patch) => get().edit((d) => ({ ...d, loads: (d.loads ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
  setSettings: (s) => get().edit((d) => ({ ...d, settings: { ...d.settings, ...s } })),
  setSides: (sides) => get().edit((d) => withSides(d, sides)),
  setName: (name) => get().edit((d) => ({ ...d, name })),
  undo: () => {
    const { past, design, future } = get();
    if (!past.length) return;
    const d = past[past.length - 1];
    save(d);
    set({ design: d, past: past.slice(0, -1), future: [design, ...future] });
  },
  redo: () => {
    const { past, design, future } = get();
    if (!future.length) return;
    const d = future[0];
    save(d);
    set({ design: d, past: [...past, design], future: future.slice(1) });
  },
  clear: () => get().edit(() => emptyDesign()),
  load: (d) => get().edit(() => normalise(d)),
  setRun: (run) => set({ run }),
}));
