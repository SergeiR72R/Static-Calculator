import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CATALOG, DEFAULT_FAMILIES, DESIGN_KINDS, FAMILIES, byArticle, type DesignKind } from '../../designer/catalog';
import { ANCHOR_ANGLES, WORK_WIND, anchorAngle, loadMoved, loadPartLength, loadPos, newDeck, type Design, ballastHolds, ballastToFind, cat, deckClass, deckSpan, designBom, designDoc, designIssues, exampleDesign, leastBallast, maxLoadClass, planBallast, standards, type BallastPlace, type Placed } from '../../designer/design';
import { useDesigner } from '../../designer/store';
import { LOAD_CLASSES } from '../../scaffold/catalog';
import { analyzeScaffold } from '../../scaffold/structure';
import { buildScaffoldModel } from '../../scaffold/model';
import { DEFAULT_ANALYSIS, type ScaffoldResult } from '../../scaffold/analysis';
import { analyzeScaffoldParallel } from '../../scaffold/parallel';
import { assessScaffold } from '../../scaffold/advice';
import { designGirders } from '../../designer/girders';
import { simpleCheck } from '../../designer/simple';
import { Button, Card, CheckField, FoldCard, FoldState, HelpTip, NumberField, SelectField, TextField, cx } from '../common';
import { useFmt } from '../hooks';
import { IconTrash, IconUndo, IconRedo } from '../icons';
import { VerdictPanel } from '../scaffold/VerdictPanel';
import { DesignCanvas, type Tool } from './DesignCanvas';
import { PartIcon } from './PartIcon';
import { SimplePanel } from './SimplePanel';

function ToolButton({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid={testId}
      className={cx('rounded-md border px-2 py-1 text-xs font-medium', on ? 'border-accent-700 bg-accent-700 text-white' : 'border-slate-300 hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-800')}
    >
      {children}
    </button>
  );
}

/** catalogue: the parts of PERI UP by kind, with their side view, article and weight */
function Catalog({ tool, setTool }: { tool: Tool; setTool: (t: Tool) => void }) {
  const fmt = useFmt();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Set<DesignKind>>(new Set(['standard']));
  const families = useDesigner((s) => s.families);
  const match = (s: string) => !q.trim() || s.toLowerCase().includes(q.trim().toLowerCase());
  return (
    <Card title={fmt.t('designer.catalog')} testId="designer-catalog">
      <TextField value={q} onChange={setQ} placeholder={fmt.t('designer.search')} testId="designer-search" />
      <div className="mt-2 space-y-1">
        {DESIGN_KINDS.map((k) => {
          const items = CATALOG.filter((c) => c.kind === k && families.includes(c.family) && match(`${c.name} ${c.desc} ${c.article}`));
          if (!items.length) return null;
          const show = open.has(k) || !!q.trim();
          return (
            <div key={k} className="rounded border border-slate-200 dark:border-slate-700">
              <button type="button" className="flex w-full items-center justify-between px-2 py-1 text-start text-xs font-semibold" onClick={() => setOpen((o) => new Set(o.has(k) ? [...o].filter((x) => x !== k) : [...o, k]))} aria-expanded={show} data-testid={`designer-kind-${k}`}>
                <span>{fmt.t(`designer.kind.${k}`)}</span>
                <span className="text-slate-400">{items.length}</span>
              </button>
              {show && (
                <ul className="max-h-72 overflow-y-auto border-t border-slate-200 dark:border-slate-700">
                  {items.map((c) => {
                    const on = tool.kind === 'part' && tool.article === c.article;
                    return (
                      <li key={c.article}>
                        <button
                          type="button"
                          onClick={() => setTool(on ? { kind: 'select' } : c.kind === 'tube' ? { kind: 'tube' } : { kind: 'part', article: c.article })}
                          aria-pressed={on}
                          className={cx('flex w-full items-center gap-2 px-2 py-1 text-start', on || (c.kind === 'tube' && tool.kind === 'tube') ? 'bg-accent-50 ring-1 ring-accent-600 dark:bg-accent-900/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}
                          data-testid={`designer-cat-${c.article}`}
                        >
                          <PartIcon part={c} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs leading-snug font-medium break-words" title={c.desc}>
                              {c.desc}
                            </span>
                            <span className="num block text-[11px] text-slate-500">
                              {c.article}
                              {c.kg !== undefined && ` · ${fmt.num(c.kg, 2)} kg`}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** properties of the selected parts: decks of ledgers and brackets, extension of jacks, anchors */
function Properties({ selected, setSelected, simpleGmin }: { selected: string[]; setSelected: (ids: string[]) => void; /** simple check: its G min (none: the analysis) */ simpleGmin?: { kg: number | null | undefined } }) {
  const fmt = useFmt();
  const dz = useDesigner();
  const d = dz.design;
  const parts = d.parts.filter((p) => selected.includes(p.id));
  const anchorsSel = d.anchors.filter((a) => selected.includes(a.id));
  const ballastSel = (d.ballast ?? []).filter((b) => selected.includes(b.id));
  const loadsSel = (d.loads ?? []).filter((l) => selected.includes(l.id));
  const run = dz.run && dz.run.design === d ? dz.run : null;
  // G min of the ballast without a weight: of the simple check when it is the one shown
  const found: { gmin?: number | null } | null = simpleGmin ? { gmin: simpleGmin.kg } : run;
  if (!parts.length && !anchorsSel.length && !ballastSel.length && loadsSel.length)
    return (
      <div className="space-y-2 text-xs" data-testid="designer-props">
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold">{fmt.t('designer.props.loads', { n: loadsSel.length })}</p>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              dz.removeParts(selected);
              setSelected([]);
            }}
            aria-label={fmt.t('designer.props.remove')}
            data-testid="designer-remove"
          >
            <IconTrash />
          </Button>
        </div>
        {loadsSel.map((l) => {
          const vertical = (() => {
            const p = d.parts.find((x) => x.id === l.part);
            return !!p && ['standard', 'base'].includes(cat(p).kind);
          })();
          return (
            <div key={l.id} className="space-y-1.5 rounded border border-slate-200 p-2 dark:border-slate-700">
              <p className="num text-slate-500">
                {l.id} · {fmt.t('designer.props.loadOn', { part: `${l.part} ${byArticle.get(d.parts.find((x) => x.id === l.part)?.article ?? '')?.name ?? ''}` })}
              </p>
              <NumberField label={fmt.t('designer.props.loadF')} q="force" value={l.F} onChange={(v) => dz.updateLoad(l.id, { F: v })} help="designer.loadF" testId={`designer-load-F-${l.id}`} />
              <SelectField
                label={fmt.t('designer.props.loadCase')}
                help="designer.loadCase"
                value={l.case}
                testId={`designer-load-case-${l.id}`}
                options={[
                  { value: 'G', label: fmt.t('designer.props.loadG') },
                  { value: 'Q', label: fmt.t('designer.props.loadQ') },
                ]}
                onChange={(v) => dz.updateLoad(l.id, { case: v as 'G' | 'Q' })}
              />
              <SelectField
                label={fmt.t('designer.props.loadDir')}
                help="designer.loadDir"
                value={l.dir ?? 'z'}
                testId={`designer-load-dir-${l.id}`}
                options={[
                  { value: 'z', label: fmt.t('designer.props.loadDown') },
                  { value: 'x', label: fmt.t('designer.props.loadSide') },
                ]}
                onChange={(v) => dz.updateLoad(l.id, { dir: v === 'x' ? 'x' : undefined })}
              />
              <NumberField
                label={fmt.t(vertical ? 'designer.props.loadPosUp' : 'designer.props.loadPos', { L: fmt.num(loadPartLength(d, l), 2) })}
                q="length"
                value={loadPos(d, l)}
                onChange={(v) => {
                  const m = loadMoved(d, l, v);
                  dz.updateLoad(l.id, { x: m.x, z: m.z });
                }}
                help="designer.loadPos"
                testId={`designer-load-pos-${l.id}`}
              />
            </div>
          );
        })}
      </div>
    );
  if (!parts.length && !anchorsSel.length && ballastSel.length)
    return (
      <div className="space-y-2 text-xs" data-testid="designer-props">
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold">{fmt.t('designer.props.ballast', { n: ballastSel.length })}</p>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              dz.removeParts(selected);
              setSelected([]);
            }}
            aria-label={fmt.t('designer.props.remove')}
            data-testid="designer-remove"
          >
            <IconTrash />
          </Button>
        </div>
        {ballastSel.map((b) => (
          <div key={b.id} className="space-y-1.5 rounded border border-slate-200 p-2 dark:border-slate-700">
            <p className="num text-slate-500">
              {b.id} · {fmt.t('designer.props.ballastOn', { part: `${b.part} ${byArticle.get(d.parts.find((x) => x.id === b.part)?.article ?? '')?.name ?? ''}` })}
            </p>
            <SelectField
              label={fmt.t('designer.props.ballastMode')}
              help="designer.ballastMode"
              value={b.kg === undefined ? 'min' : 'given'}
              testId={`designer-ballast-mode-${b.id}`}
              options={[
                { value: 'min', label: fmt.t('designer.props.ballastMin') },
                { value: 'given', label: fmt.t('designer.props.ballastGiven') },
              ]}
              onChange={(v) => dz.updateBallast(b.id, { kg: v === 'min' ? undefined : (found?.gmin ?? 500) || 500 })}
            />
            {b.kg !== undefined ? (
              <NumberField label={`${fmt.t('designer.props.ballastKg')} [kg]`} value={b.kg} onChange={(v) => dz.updateBallast(b.id, { kg: Math.max(0, Math.round(v)) })} help="designer.ballastKg" testId={`designer-ballast-kg-${b.id}`} />
            ) : (
              <div className="flex items-center justify-between gap-2" data-testid={`designer-ballast-gmin-${b.id}`}>
                <span className="font-semibold">
                  {found?.gmin === undefined || !found
                    ? fmt.t('designer.props.gminRun')
                    : found.gmin === null
                      ? fmt.t('designer.props.gminNone')
                      : found.gmin === 0
                        ? fmt.t('designer.props.gminZero')
                        : `G min = ${fmt.num(found.gmin, 0)} kg`}
                </span>
                {!!found?.gmin && (
                  <Button size="sm" onClick={() => dz.updateBallast(b.id, { kg: found.gmin! })} data-testid={`designer-ballast-take-${b.id}`}>
                    {fmt.t('designer.props.gminTake')}
                  </Button>
                )}
              </div>
            )}
            <NumberField label={fmt.t('designer.props.ballastW')} q="length" value={b.w} onChange={(v) => dz.updateBallast(b.id, { w: v })} help="designer.ballastW" testId={`designer-ballast-w-${b.id}`} />
            <NumberField label={fmt.t('designer.props.ballastX')} q="length" value={b.x} onChange={(v) => dz.updateBallast(b.id, { x: v })} help="designer.ballastX" testId={`designer-ballast-x-${b.id}`} />
          </div>
        ))}
      </div>
    );
  if (!parts.length && anchorsSel.length)
    return (
      <div className="space-y-2 text-xs" data-testid="designer-props">
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold">{anchorsSel.length > 1 ? fmt.t('designer.props.anchorsMany', { n: anchorsSel.length }) : fmt.t('designer.props.anchor', { id: anchorsSel[0].id })}</p>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              dz.removeParts(selected);
              setSelected([]);
            }}
            aria-label={fmt.t('designer.props.remove')}
            data-testid="designer-remove"
          >
            <IconTrash />
          </Button>
        </div>
        {anchorsSel.map((a) => (
          <div key={a.id} className="space-y-1.5 rounded border border-slate-200 p-2 dark:border-slate-700" data-testid={`designer-anchor-props-${a.id}`}>
            <p className="text-slate-500">
              {a.id} · {fmt.t('designer.props.anchorOn', { std: `${a.part} ${byArticle.get(d.parts.find((x) => x.id === a.part)?.article ?? '')?.name ?? ''}`, z: fmt.q(a.z, 'length', 2) })}
            </p>
            <SelectField
              label={fmt.t('designer.props.anchorDir')}
              help="designer.anchorDir"
              value={String(anchorAngle(d, a))}
              testId={`designer-anchor-side-${a.id}`}
              options={ANCHOR_ANGLES.map((g) => ({ value: String(g), label: fmt.t(g === 180 ? 'designer.props.wallLeft' : 'designer.props.wallRight') }))}
              onChange={(v) => dz.updateAnchor(a.id, { angle: Number(v) })}
            />
            <NumberField label={fmt.t('scaffold.fix.limit')} q="force" value={a.limit ?? 0} onChange={(v) => dz.updateAnchor(a.id, { limit: v > 0 ? v : undefined })} help="scaffold.fixLimit" testId={`designer-anchor-limit-${a.id}`} />
          </div>
        ))}
      </div>
    );
  if (!parts.length) return <p className="text-xs text-slate-500">{fmt.t('designer.props.none')}</p>;
  const p = parts[0];
  const c = cat(p);
  const deckable = (x: Placed) => cat(x).kind === 'ledger' || cat(x).kind === 'bracket' || cat(x).kind === 'girder';
  const decked = parts.filter(deckable);
  const all = (f: (x: (typeof parts)[number]) => boolean) => decked.length > 0 && decked.every(f);
  const setDeck = (patch: Partial<NonNullable<Placed['deck']>> | null) =>
    dz.edit((dd) => ({
      ...dd,
      parts: dd.parts.map((x) => (selected.includes(x.id) && deckable(x) ? { ...x, deck: patch === null ? undefined : { ...newDeck(dd), ...x.deck, ...patch } } : x)),
    }));
  const std = standards(d).find((s) => s.part.id === p.id);
  return (
    <div className="space-y-2 text-xs" data-testid="designer-props">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold">{parts.length > 1 ? fmt.t('designer.props.many', { n: parts.length }) : c.desc}</p>
          {parts.length === 1 && (
            <p className="num text-slate-500">
              {p.id} · {c.article}
              {c.kg !== undefined && ` · ${fmt.num(c.kg, 2)} kg`}
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="danger"
          onClick={() => {
            dz.removeParts(selected);
            setSelected([]);
          }}
          aria-label={fmt.t('designer.props.remove')}
          data-testid="designer-remove"
        >
          <IconTrash />
        </Button>
      </div>
      {parts.length === 1 && c.kind === 'diagonal' && (p.side ?? 1) < 0 && (
        <p className="text-slate-600 dark:text-slate-300" data-testid="designer-back-side">
          {fmt.t('designer.props.backSide')}
        </p>
      )}
      {decked.length > 0 && (
        <div className="space-y-1.5 rounded border border-slate-200 p-2 dark:border-slate-700">
          <CheckField checked={all((x) => !!x.deck)} onChange={(v) => setDeck(v ? {} : null)} label={fmt.t('designer.props.deck')} help="designer.deck" testId="designer-deck" />
          {all((x) => !!x.deck) && (
            <>
              <SelectField
                label={fmt.t('designer.props.sides')}
                help="designer.sides"
                value={all((x) => x.deck?.sides === 1) ? '1' : '2'}
                testId="designer-deck-sides"
                options={[
                  { value: '2', label: fmt.t('designer.props.sidesBoth') },
                  { value: '1', label: fmt.t('designer.props.sidesOne') },
                ]}
                onChange={(v) => setDeck({ sides: v === '1' ? 1 : 2 })}
              />
              <NumberField label={fmt.t('designer.props.width')} q="length" value={p.deck?.width ?? d.settings.field} onChange={(v) => setDeck({ width: Math.max(0, v) })} help="designer.width" testId="designer-width" />
              {!all((x) => x.deck?.sides === 1) && (
                <NumberField
                  label={fmt.t('designer.props.width2')}
                  q="length"
                  value={p.deck?.width2 ?? p.deck?.width ?? d.settings.field}
                  onChange={(v) => setDeck({ width2: Math.max(0, v) })}
                  help="designer.width2"
                  testId="designer-width2"
                />
              )}
              <p className="num text-slate-500" data-testid="designer-deck-span">
                {fmt.t('designer.props.span', { b: fmt.q(deckSpan(p), 'length') })}
              </p>
              <CheckField checked={all((x) => !!x.deck?.work)} onChange={(v) => setDeck({ work: v })} label={fmt.t('designer.props.work')} help="designer.work" testId="designer-work" />
              <SelectField
                label={fmt.t('designer.props.deckClass')}
                help="designer.deckClass"
                value={String(deckClass(d, p))}
                testId="designer-deck-class"
                options={Object.entries(LOAD_CLASSES).map(([k, v]) => ({ value: k, label: fmt.t('scaffold.loads.classOption', { n: k, p: fmt.q(v * 1e3, 'areaLoad') }) }))}
                onChange={(v) => setDeck({ cls: Number(v) })}
              />
            </>
          )}
        </div>
      )}
      {parts.length === 1 && c.kind === 'jack' && (
        <NumberField label={fmt.t('designer.props.ext')} q="length" value={p.ext ?? 0.2} onChange={(v) => dz.updatePart(p.id, { ext: Math.min(Math.max(v, 0.05), c.ext ?? 0.3) })} help="designer.ext" testId="designer-ext" />
      )}
      {parts.length === 1 && std && (
        <div className="space-y-1">
          <p className="font-medium">{fmt.t('designer.props.anchors')}</p>
          {d.anchors
            .filter((a) => a.part === p.id)
            .map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2" data-testid={`designer-anchor-row-${a.id}`}>
                <span className="shrink-0">
                  {a.id} · z = {fmt.q(a.z, 'length', 2)}
                </span>
                <select
                  className="h-7 min-w-0 rounded border border-slate-300 bg-white px-1 text-xs dark:border-slate-600 dark:bg-slate-900"
                  value={anchorAngle(d, a)}
                  onChange={(e) => dz.updateAnchor(a.id, { angle: Number(e.target.value) })}
                  aria-label={fmt.t('designer.props.anchorDir')}
                  data-testid={`designer-anchor-dir-${a.id}`}
                >
                  {ANCHOR_ANGLES.map((g) => (
                    <option key={g} value={g}>
                      {fmt.t(g === 180 ? 'designer.props.wallLeft' : 'designer.props.wallRight')}
                    </option>
                  ))}
                </select>
                <HelpTip id="designer.anchorDir" title={fmt.t('designer.props.anchorDir')} />
                <Button size="sm" variant="ghost" onClick={() => dz.removeAnchor(a.id)} aria-label={fmt.t('designer.props.remove')}>
                  ✕
                </Button>
              </div>
            ))}
          <div className="flex flex-wrap gap-1">
            {std.rosettes.map((z) => (
              <Button key={z} size="sm" onClick={() => dz.addAnchor({ part: p.id, z, angle: anchorAngle(d, { id: '', part: p.id, z }) })} disabled={d.anchors.some((a) => a.part === p.id && Math.abs(a.z - z) < 0.01)} data-testid={`designer-anchor-add-${z}`}>
                + {fmt.num(z, 2)}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** what the drawing shows of the result: nodes and joints, reactions */
function ViewCard() {
  const fmt = useFmt();
  const view = useDesigner((s) => s.view);
  const setView = useDesigner((s) => s.setView);
  return (
    <FoldCard title={fmt.t('designer.view.title')} testId="designer-view" state={<FoldState items={view.points === 'threshold' ? [`≥ ${Math.round(view.threshold * 100)} %`] : view.points === 'none' ? ['–'] : []} />}>
      <div className="grid grid-cols-1 gap-2">
        <SelectField
          label={fmt.t('designer.view.points')}
          help="designer.viewPoints"
          value={view.points}
          testId="designer-view-points"
          options={[
            { value: 'all', label: fmt.t('designer.view.all') },
            { value: 'threshold', label: fmt.t('designer.view.threshold') },
            { value: 'none', label: fmt.t('designer.view.none') },
          ]}
          onChange={(v) => setView({ points: v })}
        />
        {view.points === 'threshold' && (
          <NumberField label={fmt.t('designer.view.from')} value={view.threshold * 100} onChange={(v) => setView({ threshold: Math.min(Math.max(v, 0), 500) / 100 })} testId="designer-view-threshold" />
        )}
        <CheckField className="text-xs" checked={view.reactions} onChange={(v) => setView({ reactions: v })} label={fmt.t('designer.view.reactions')} help="designer.viewReactions" testId="designer-view-reactions" />
        <CheckField className="text-xs" checked={view.shear} onChange={(v) => setView({ shear: v })} label={fmt.t('designer.view.shear')} help="designer.viewShear" testId="designer-view-shear" />
      </div>
    </FoldCard>
  );
}

/** which series of parts the catalogue shows (first generation by default) */
function FamiliesCard() {
  const fmt = useFmt();
  const families = useDesigner((s) => s.families);
  const setFamilies = useDesigner((s) => s.setFamilies);
  const changed = families.length !== DEFAULT_FAMILIES.length || families.some((f) => !DEFAULT_FAMILIES.includes(f));
  return (
    <FoldCard title={fmt.t('designer.families')} testId="designer-families" state={<FoldState items={changed ? [String(families.length)] : []} />}>
      <p className="mb-1 flex items-center gap-1 text-[11px] text-slate-500">
        {fmt.t('designer.familiesHint')} <HelpTip id="designer.families" title={fmt.t('designer.families')} />
      </p>
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
        {FAMILIES.map((f) => (
          <label key={f.id} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={families.includes(f.id)}
              onChange={(e) => setFamilies(e.target.checked ? [...families, f.id] : families.filter((x) => x !== f.id))}
              data-testid={`designer-family-${f.id}`}
            />
            <span>
              {f.id === 'tube' || f.id === 'spigot' ? fmt.t(`designer.kind.${f.kind}`) : f.id}
              {f.gen && <span className="ms-1 text-[10px] text-slate-400">{fmt.t('designer.gen', { n: f.gen })}</span>}
            </span>
          </label>
        ))}
      </div>
      <Button size="sm" variant="ghost" className="mt-1" onClick={() => setFamilies([...DEFAULT_FAMILIES])} disabled={!changed} data-testid="designer-families-reset">
        {fmt.t('designer.familiesReset')}
      </Button>
    </FoldCard>
  );
}

/**
 * Analysis of the section (with the weight `kg` of a ballast without one): design values, or the
 * characteristic values of the same combinations (γ = 1.0)
 */
async function analyseDesign(d: Design, kg: number | undefined, characteristic: boolean, progress: (pr: { done: number; total: number }) => void) {
  const s = d.settings;
  // (the loads of the decks and the wind on the field width come with the section: designDoc)
  const opt = { ...DEFAULT_ANALYSIS, p: 0, loadClass: maxLoadClass(d), outdoor: s.outdoor, qWork: s.outdoor ? WORK_WIND : 0, qMax: s.outdoor ? s.qMax : 0, dhb: 0, dhbLoad: 0, spliceNoTension: s.secured === false, dirs: ['x' as const], diagrams: true, calm: true, gFavW: true, ...(characteristic ? { characteristic: true } : {}) };
  const { doc, loads, fixings, hanging, bolted } = designDoc(d, kg);
  const st = analyzeScaffold(doc, { tol: 0.02 });
  const model = buildScaffoldModel(st, loads, [], { fixings, plane: true, planLoads: false, capByArticle: true, hanging, bolted });
  const result: ScaffoldResult = await analyzeScaffoldParallel(model, opt, progress);
  // ULS Flex girders: checked in the beam calculator with the forces of the frame on them; their
  // utilisation is that of each of their parts
  const girders = characteristic ? [] : designGirders(d, st, result);
  for (const g of girders)
    for (const part of g.parts) {
      result.checks.push({ part, check: 'girder', eta: g.eta, combo: '', detail: `${g.key} ${g.name}` });
      result.eta[part] = Math.max(result.eta[part] ?? 0, g.eta);
    }
  if (girders.length) result.checks.sort((a, b) => b.eta - a.eta);
  return { result, notes: model.notes, girders: girders.map((g) => ({ key: g.key, name: g.name, eta: g.eta, parts: g.parts })) };
}

/** the ballast an analysis proposes: where, how much, and a button that puts it into the section */
function BallastPlanBlock({ plan, onSelect }: { plan: BallastPlace[] | null | undefined; onSelect: (ids: string[]) => void }) {
  const fmt = useFmt();
  const dz = useDesigner();
  if (plan === undefined || (plan && !plan.length)) return null;
  const name = (id: string) => {
    const p = dz.design.parts.find((q) => q.id === id);
    return p ? `${id} ${byArticle.get(p.article)?.name ?? ''}`.trim() : id;
  };
  return (
    <section className="mt-3 rounded-md border border-emerald-300 bg-emerald-50/60 p-2 text-xs dark:border-emerald-800 dark:bg-emerald-950/30" data-testid="designer-ballast-plan">
      <h4 className="mb-1 font-semibold">{fmt.t('designer.ballastPlan.title')}</h4>
      {plan === null ? (
        <p data-testid="designer-ballast-plan-none">{fmt.t('designer.ballastPlan.none')}</p>
      ) : (
        <>
          <ul className="space-y-0.5">
            {plan.map((b, i) => (
              <li key={i}>
                <button type="button" className="text-start" onClick={() => onSelect([b.part])} data-testid="designer-ballast-plan-item" data-kg={b.kg} data-part={b.part}>
                  {fmt.t(`designer.ballastPlan.${b.why}`, { kg: fmt.num(b.kg, 0), part: name(b.part), x: fmt.q(b.at, 'length', 2) })}
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">{fmt.t('designer.ballastPlan.hint')}</span>
            <Button size="sm" variant="primary" onClick={() => dz.addBallasts(plan.map((b) => ({ part: b.part, x: b.x, w: b.w, kg: b.kg })))} data-testid="designer-ballast-plan-apply">
              {fmt.t('designer.ballastPlan.apply')}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export default function DesignerApp() {
  const fmt = useFmt();
  const dz = useDesigner();
  const d = dz.design;
  const [tool, setTool] = useState<Tool>({ kind: 'select' });
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const issues = useMemo(() => designIssues(d), [d]);
  const bom = useMemo(() => designBom(d), [d]);
  const run = dz.run;
  const stale = !!run && run.design !== d;
  const errors = issues.filter((i) => i.severity === 'error');

  const calc = async () => {
    setError(null);
    setBusy(fmt.t('designer.calc.model'));
    await new Promise((r) => setTimeout(r, 20));
    try {
      const solve = (kg: number | undefined, label: (pr: { done: number; total: number }) => string) => analyseDesign(d, kg, false, (pr) => setBusy(label(pr)));
      // ballast without a weight: the least weight that holds the section down (no base in tension,
      // no loss of stability), then the result with it
      let gmin: number | null | undefined;
      if (ballastToFind(d).length) {
        gmin = await leastBallast(async (kg) => {
          const r = await solve(kg, () => fmt.t('designer.calc.gmin', { kg: fmt.num(kg, 0) }));
          return ballastHolds(r.result);
        });
      }
      const { result, notes, girders } = await solve(gmin ?? undefined, (pr) => fmt.t('designer.calc.progress', { done: pr.done, total: pr.total }));
      // it needs holding down and has no ballast to find: where ballast holds it and how much
      const ballastPlan =
        !ballastToFind(d).length && !ballastHolds(result)
          ? await planBallast(d, result, async (d2, kg) => (await analyseDesign(d2, kg, false, () => setBusy(fmt.t('designer.calc.plan', { kg: fmt.num(kg, 0) })))).result)
          : undefined;
      // the characteristic values too, when they are shown
      const charResult = dz.view.values === 'char' ? (await analyseDesign(d, gmin ?? undefined, true, (pr) => setBusy(fmt.t('designer.calc.char', { done: pr.done, total: pr.total })))).result : undefined;
      dz.setRun({ result, notes, design: d, ...(ballastPlan !== undefined ? { ballastPlan } : {}), ...(girders.length ? { girders } : {}), ...(gmin !== undefined ? { gmin } : {}), ...(charResult ? { charResult } : {}) });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  };

  const fresh = run && !stale ? run : null;
  // characteristic values chosen after the analysis: calculated for the section of the result
  const wantChar = dz.view.values === 'char' && !!fresh && !fresh.charResult && !busy && !error;
  useEffect(() => {
    if (!wantChar || !fresh) return;
    const r = fresh;
    setBusy(fmt.t('designer.calc.char', { done: 0, total: 1 }));
    analyseDesign(r.design, r.gmin ?? undefined, true, (pr) => setBusy(fmt.t('designer.calc.char', { done: pr.done, total: pr.total })))
      .then(({ result }) => {
        if (useDesigner.getState().run === r) dz.setRun({ ...r, charResult: result });
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantChar]);
  // the forces shown: design values (those of the checks) or characteristic values
  const shown = fresh ? (dz.view.values === 'char' ? (fresh.charResult ?? null) : fresh.result) : null;
  const eta = useMemo(() => {
    if (!fresh) return null;
    // the parts by their own checks; nodes and joints of the standards are shown at their place
    const m = new Map<string, number>();
    for (const c of fresh.result.checks) {
      // (a loss of stability is no utilisation of the part: marked on its own)
      if (c.check === 'node' || c.check === 'joint' || c.check === 'stability' || c.check === 'unstable') continue;
      const id = c.part.replace(/\.c\d$/, '');
      m.set(id, Math.max(m.get(id) ?? 0, c.eta));
    }
    return m;
  }, [fresh]);
  // parts of the mode the section loses its stability in (no bracing, no anchors)
  const unstable = useMemo(() => (fresh ? [...new Set(fresh.result.checks.filter((c) => c.check === 'stability' || c.check === 'unstable').map((c) => c.part))] : []), [fresh]);
  const view = dz.view;
  // nodes and joints as chosen in the settings: all, from a utilisation on, none
  const points = useMemo(
    () =>
      fresh && view.points !== 'none'
        ? (fresh.result.points ?? []).filter((c) => view.points === 'all' || c.eta >= view.threshold).map((c) => ({ x: c.at[0], z: c.at[2], eta: c.eta, check: c.check, part: c.part, node: c.node }))
        : [],
    [fresh, view.points, view.threshold],
  );
  const reactions = shown && view.reactions ? shown.bases : [];
  const shear = shown && view.shear ? (shown.shear ?? []) : [];
  const anchorForces = useMemo(() => (shown && view.reactions ? new Map(shown.fixings.map((f) => [f.id, f.F])) : undefined), [shown, view.reactions]);
  const assessment = useMemo(() => {
    const zs = d.parts.flatMap((p) => [p.z, p.z2 ?? p.z]);
    const xs = standards(d).map((s) => s.x);
    return assessScaffold({
      issues: [],
      result: run?.result ?? null,
      notes: run?.notes,
      height: zs.length ? Math.max(...zs) - Math.min(...zs, 0) : 0,
      width: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
      held: d.anchors.length,
      ...(run?.girders ? { girders: run.girders.map((g) => ({ key: `${g.key} ${g.name}`, eta: g.eta, parts: g.parts })) } : {}),
    });
  }, [run, d]);
  const checks = useMemo(() => {
    if (!fresh) return [];
    const best = new Map<string, (typeof fresh.result.checks)[number]>();
    for (const c of fresh.result.checks) {
      const k = `${c.part}|${c.check}`;
      if (!best.has(k) || best.get(k)!.eta < c.eta) best.set(k, c);
    }
    return [...best.values()].sort((a, b) => b.eta - a.eta);
  }, [fresh]);
  const kg = bom.reduce((s, r) => s + (r.kg ?? 0) * r.count, 0);
  const s = d.settings;
  // the simple check with the tables: at once, with every change of the section
  const simple = view.method === 'simple';
  const sr = useMemo(() => (simple && !errors.length ? simpleCheck(d) : null), [simple, d, errors.length]);
  const simpleReactions = useMemo(() => (sr && view.reactions ? sr.bases.map((b) => ({ part: b.part, Vmax: b.G + b.Q, Vmin: b.G })) : []), [sr, view.reactions]);

  return (
    <main className="no-print grid flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[300px_1fr_320px]" data-testid="designer-app">
      <aside className="space-y-3">
        <Card title={fmt.t('designer.tools')}>
          <div className="flex flex-wrap gap-1">
            <ToolButton on={tool.kind === 'select'} onClick={() => setTool({ kind: 'select' })} testId="designer-tool-select">
              {fmt.t('designer.tool.select')}
            </ToolButton>
            <ToolButton on={tool.kind === 'anchor'} onClick={() => setTool({ kind: 'anchor' })} testId="designer-tool-anchor">
              {fmt.t('designer.tool.anchor')}
            </ToolButton>
            <ToolButton on={tool.kind === 'tube'} onClick={() => setTool({ kind: 'tube' })} testId="designer-tool-tube">
              {fmt.t('designer.tool.tube')}
            </ToolButton>
            <ToolButton on={tool.kind === 'ballast'} onClick={() => setTool({ kind: 'ballast' })} testId="designer-tool-ballast">
              {fmt.t('designer.tool.ballast')}
            </ToolButton>
            <ToolButton on={tool.kind === 'load'} onClick={() => setTool({ kind: 'load' })} testId="designer-tool-load">
              {fmt.t('designer.tool.load')}
            </ToolButton>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            <Button size="sm" onClick={dz.undo} disabled={!dz.past.length} aria-label={fmt.t('designer.undo')} data-testid="designer-undo">
              <IconUndo />
            </Button>
            <Button size="sm" onClick={dz.redo} disabled={!dz.future.length} aria-label={fmt.t('designer.redo')} data-testid="designer-redo">
              <IconRedo />
            </Button>
            <Button size="sm" onClick={() => dz.copy(selected)} disabled={!selected.length} data-testid="designer-copy" title="Ctrl+C">
              {fmt.t('designer.copy')}
            </Button>
            <Button size="sm" onClick={() => setTool({ kind: 'paste' })} disabled={!dz.clipboard} aria-pressed={tool.kind === 'paste'} data-testid="designer-paste" title="Ctrl+V">
              {fmt.t('designer.paste', { n: dz.clipboard?.parts.length ?? 0 })}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!d.parts.length || window.confirm(fmt.t('designer.exampleConfirm'))) {
                  dz.load(exampleDesign());
                  setSelected([]);
                }
              }}
              data-testid="designer-example"
            >
              {fmt.t('designer.example')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (window.confirm(fmt.t('designer.clearConfirm'))) {
                  dz.clear();
                  setSelected([]);
                }
              }}
              disabled={!d.parts.length}
              data-testid="designer-clear"
            >
              {fmt.t('designer.clear')}
            </Button>
          </div>
        </Card>
        <Catalog tool={tool} setTool={setTool} />
      </aside>

      <section className="min-w-0 space-y-3">
        <Card
          title={fmt.t('designer.title')}
          actions={
            simple ? (
              <span className="text-[11px] text-slate-500" data-testid="designer-simple-live">
                {fmt.t('designer.simple.live')}
              </span>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void calc()} disabled={!!busy || errors.length > 0} data-testid="designer-run">
                {busy ?? fmt.t(run ? 'designer.calc.rerun' : 'designer.calc.run')}
              </Button>
            )
          }
        >
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">{fmt.t('designer.intro')}</p>
          <div className="mb-2 flex flex-wrap items-center gap-1" data-testid="designer-method" data-method={simple ? 'simple' : 'frame'}>
            <span className="me-1 flex items-center gap-1 text-xs font-medium">
              {fmt.t('designer.simple.method')} <HelpTip id="designer.method" title={fmt.t('designer.simple.method')} />
            </span>
            <ToolButton on={!simple} onClick={() => dz.setView({ method: 'frame' })} testId="designer-method-frame">
              {fmt.t('designer.simple.frame')}
            </ToolButton>
            <ToolButton on={simple} onClick={() => dz.setView({ method: 'simple' })} testId="designer-method-simple">
              {fmt.t('designer.simple.tables')}
            </ToolButton>
          </div>
          {simple && <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">{fmt.t('designer.simple.intro')}</p>}
          <div className={cx('mb-2 flex flex-wrap items-end gap-2', simple && 'hidden')}>
            <SelectField
              className="w-full max-w-sm"
              label={fmt.t('designer.values.label')}
              help="designer.values"
              value={dz.view.values ?? 'design'}
              onChange={(v) => dz.setView({ values: v })}
              testId="designer-values"
              options={[
                { value: 'design', label: fmt.t('designer.values.design') },
                { value: 'char', label: fmt.t('designer.values.char') },
              ]}
            />
            {dz.view.values === 'char' && <span className="pb-1.5 text-[11px] text-slate-500">{fmt.t('designer.values.note')}</span>}
          </div>
          {simple ? (
            <DesignCanvas tool={tool} setTool={setTool} selected={selected} setSelected={setSelected} eta={sr ? sr.eta : null} reactions={simpleReactions} anchorForces={sr && view.reactions ? sr.anchors : undefined} gmin={sr ? sr.stability.gmin : undefined} suggested={sr?.ballastPlan} />
          ) : (
            <DesignCanvas tool={tool} setTool={setTool} selected={selected} setSelected={setSelected} eta={eta} points={points} reactions={reactions} anchorForces={anchorForces} shear={shear} unstable={unstable} gmin={fresh ? fresh.gmin : undefined} suggested={fresh?.ballastPlan ?? undefined} />
          )}
          {(simple ? sr : eta) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              {fmt.t('designer.etaLegend')}
              <span className="inline-block h-2 w-3 rounded-sm bg-[#16a34a]" />≤ 70 %
              <span className="inline-block h-2 w-3 rounded-sm bg-[#f59e0b]" />70 – 100 %
              <span className="inline-block h-2 w-3 rounded-sm bg-[#dc2626]" />&gt; 100 %
              {!simple && <span>· {fmt.t('designer.pointsLegend')}</span>}
            </p>
          )}
        </Card>

        <Card title={fmt.t('scaffold.advice.title')} testId="designer-result">
          {issues.length > 0 && (
            <ul className="mb-2 space-y-1 text-xs" data-testid="designer-issues">
              {issues.map((i) => (
                <li key={i.key}>
                  <button type="button" className={cx('text-start', i.severity === 'error' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-300')} onClick={() => i.parts.length && setSelected(i.parts)} data-testid={`designer-issue-${i.key}`}>
                    ⚠ {fmt.t(`designer.issue.${i.key}`)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!simple && error && <p className="mb-2 text-xs text-red-600">{error}</p>}
          {simple && sr && <SimplePanel d={d} r={sr} selected={selected} onSelect={setSelected} />}
          {!simple && <VerdictPanel a={assessment} done={!!run} stale={stale} selected={selected} onSelect={setSelected} />}
          <BallastPlanBlock plan={simple ? sr?.ballastPlan : fresh?.ballastPlan} onSelect={setSelected} />
          {!simple && checks.length > 0 && (
            <details className="mt-3" data-testid="designer-checks">
              <summary className="cursor-pointer text-xs font-semibold text-accent-700 dark:text-accent-300">{fmt.t('designer.checks', { n: checks.length })}</summary>
              <div className="mt-1 max-h-80 overflow-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-700">
                      <th className="px-1.5 py-1 text-start font-medium">{fmt.t('designer.col.part')}</th>
                      <th className="px-1.5 py-1 text-start font-medium">{fmt.t('designer.col.check')}</th>
                      <th className="px-1.5 py-1 text-start font-medium">{fmt.t('designer.col.combo')}</th>
                      <th className="px-1.5 py-1 text-end font-medium">η</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((c, k) => {
                      const id = c.part.replace(/\.c\d$/, '');
                      const p = d.parts.find((x) => x.id === id);
                      return (
                        <tr
                          key={k}
                          className={cx('cursor-pointer border-b border-slate-100 dark:border-slate-800', selected.includes(id) && 'bg-fuchsia-50 dark:bg-fuchsia-900/20')}
                          onClick={() => setSelected([id])}
                          data-testid="designer-check-row"
                          data-part={c.part}
                          data-check={c.check}
                          data-eta={c.eta.toFixed(4)}
                        >
                          <td className="px-1.5 py-1">
                            {id} {p ? byArticle.get(p.article)?.name : ''}
                          </td>
                          <td className="px-1.5 py-1">{fmt.t(`scaffold.calc.check.${c.check}`)}</td>
                          <td className="px-1.5 py-1">{c.combo}</td>
                          <td className={cx('num px-1.5 py-1 text-end font-semibold', c.eta > 1 ? 'text-red-600' : c.eta > 0.7 ? 'text-amber-600' : 'text-emerald-700')}>{Math.round(c.eta * 100)} %</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[11px] text-slate-500" data-testid="designer-combo-legend">
                {fmt.t('designer.comboLegend')}
              </p>
            </details>
          )}
        </Card>
      </section>

      <aside className="space-y-3">
        <Card title={fmt.t('designer.props.title')}>
          <Properties selected={selected} setSelected={setSelected} {...(simple ? { simpleGmin: { kg: sr?.stability.gmin } } : {})} />
        </Card>
        <Card title={fmt.t('designer.settings')} testId="designer-settings">
          <div className="grid grid-cols-1 gap-2">
            <TextField label={fmt.t('designer.name')} value={d.name} onChange={dz.setName} testId="designer-name" />
            <SelectField
              label={fmt.t('designer.classNew')}
              help="designer.classNew"
              value={String(s.loadClass)}
              testId="designer-class"
              options={Object.entries(LOAD_CLASSES).map(([k, v]) => ({ value: k, label: fmt.t('scaffold.loads.classOption', { n: k, p: fmt.q(v * 1e3, 'areaLoad') }) }))}
              onChange={(v) => dz.setSettings({ loadClass: Number(v) })}
            />
            <NumberField label={fmt.t('scaffold.loads.g')} q="areaLoad" showUnit value={s.g} onChange={(v) => dz.setSettings({ g: Math.max(0, v) })} help="scaffold.g" testId="designer-g" />
            <SelectField
              label={fmt.t('designer.sidesAll')}
              help="designer.sidesAll"
              value={s.sides === 1 ? '1' : '2'}
              testId="designer-sides-all"
              options={[
                { value: '2', label: fmt.t('designer.sidesAllBoth') },
                { value: '1', label: fmt.t('designer.sidesAllOne') },
              ]}
              onChange={(v) => dz.setSides(v === '1' ? 1 : 2)}
            />
            <NumberField label={fmt.t('designer.field')} q="length" showUnit value={s.field} onChange={(v) => dz.setSettings({ field: Math.max(0, v) })} help="designer.field" testId="designer-field" />
            <SelectField
              label={fmt.t('scaffold.site.exposure')}
              help="scaffold.exposure"
              value={s.outdoor ? 'out' : 'in'}
              testId="designer-exposure"
              options={[
                { value: 'out', label: fmt.t('scaffold.site.outdoor') },
                { value: 'in', label: fmt.t('scaffold.site.indoor') },
              ]}
              onChange={(v) => dz.setSettings({ outdoor: v === 'out' })}
            />
            {!simple && (
              <SelectField
                label={fmt.t('scaffold.calc.splice')}
                help="designer.secured"
                value={s.secured === false ? 'free' : 'bolt'}
                testId="designer-secured"
                options={[
                  { value: 'bolt', label: fmt.t('designer.securedBolt') },
                  { value: 'free', label: fmt.t('scaffold.calc.spliceFree') },
                ]}
                onChange={(v) => dz.setSettings({ secured: v === 'bolt' })}
              />
            )}
            {!simple && s.outdoor && <NumberField label={fmt.t('designer.qMax')} q="areaLoad" showUnit value={s.qMax} onChange={(v) => dz.setSettings({ qMax: Math.max(0, v) })} help="designer.qMax" testId="designer-qmax" />}
          </div>
          {!simple && <p className="mt-2 text-[11px] text-slate-500">{fmt.t('designer.assumptions')}</p>}
        </Card>
        <ViewCard />
        <FamiliesCard />
        <FoldCard title={fmt.t('designer.bom')} testId="designer-bom" state={<FoldState items={bom.length ? [`${fmt.num(kg, 0)} kg`] : []} />}>
          {bom.length > 0 && (
            <table className="w-full text-xs" data-testid="designer-bom-table">
              <tbody>
                {bom.map((r) => (
                  <tr key={r.article} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="num px-1 py-0.5 text-slate-500">{r.article}</td>
                    <td className="px-1 py-0.5">{r.name}</td>
                    <td className="num px-1 py-0.5 text-end">{r.count}</td>
                    <td className="num px-1 py-0.5 text-end">{r.kg !== undefined ? fmt.num(r.kg * r.count, 1) : '–'}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td />
                  <td className="px-1 py-0.5">{fmt.t('designer.total')}</td>
                  <td />
                  <td className="num px-1 py-0.5 text-end">{fmt.num(kg, 1)} kg</td>
                </tr>
              </tbody>
            </table>
          )}
        </FoldCard>
        <p className="flex items-center gap-1 text-[11px] text-slate-500">
          <HelpTip id="designer.about" title={fmt.t('designer.title')} /> {fmt.t('designer.aboutShort')}
        </p>
      </aside>
    </main>
  );
}
