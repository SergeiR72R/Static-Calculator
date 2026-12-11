import { byArticle } from '../../designer/catalog';
import type { Design } from '../../designer/design';
import type { SimpleCheck, SimpleResult } from '../../designer/simple';
import type { Quantity } from '../../units/units';
import { cx } from '../common';
import { useFmt, type Fmt } from '../hooks';
import { IconAlert, IconCheck } from '../icons';

const TONE = {
  none: 'border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-100',
  fail: 'border-red-400 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-100',
  warn: 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100',
  ok: 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100',
};
const BADGE = { none: '#64748b', fail: '#dc2626', warn: '#d97706', ok: '#16a34a' };

/** unit of the compared quantity and of the numbers of a note */
const SYM: Record<SimpleCheck['sym'], Quantity> = { q: 'lineLoad', N: 'force', F: 'force', V: 'force', M: 'moment' };
const PARAM: Record<string, Quantity> = { L: 'length', Lcr: 'length', span: 'length', q: 'lineLoad', F: 'force', zulF: 'force', V: 'force', H: 'force', dV: 'force' };

function note(fmt: Fmt, c: SimpleCheck): string {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.params ?? {})) p[k] = typeof v === 'number' && PARAM[k] ? fmt.q(v, PARAM[k], 2) : String(v);
  return fmt.t(`designer.simple.note.${c.note}`, p);
}

/** what the simple check says of the section: do the parts carry their loads, does it overturn */
export function simpleVerdict(r: SimpleResult): 'none' | 'ok' | 'warn' | 'fail' {
  if (r.maxEta > 1 || r.stability.state === 'fails' || r.stability.gmin === null) return 'fail';
  if (r.issues.some((i) => i.key !== 'horizontal' && i.key !== 'idle') || r.thrusts.some((t) => !t.held)) return 'warn';
  return r.checks.length ? 'ok' : 'none';
}

/**
 * The result of the simple check (tables of PERI): the answer, overturning with the ballast and the
 * anchors, the parts against their permissible loads, the supports
 */
export function SimplePanel({ d, r, selected, onSelect }: { d: Design; r: SimpleResult; selected: string[]; onSelect: (ids: string[]) => void }) {
  const fmt = useFmt();
  const v = simpleVerdict(r);
  const st = r.stability;
  const over = r.checks.filter((c) => c.eta > 1);
  const name = (id: string) => {
    const p = d.parts.find((q) => q.id === id);
    return p ? `${id} ${byArticle.get(p.article)?.name ?? ''}` : id;
  };
  const pick = (id: string) => (d.parts.some((p) => p.id === id) || d.anchors.some((a) => a.id === id) ? onSelect([id]) : undefined);
  const worstTip = st.tips.reduce<(typeof st.tips)[number] | null>((a, t) => (!a || t.over - t.hold > a.over - a.hold ? t : a), null);
  return (
    <div className="space-y-3" data-testid="simple-result" data-verdict={v} data-max={r.maxEta.toFixed(4)} data-stability={st.state}>
      <div className={cx('flex items-start gap-3 rounded-lg border p-3', TONE[v])}>
        <span className="mt-0.5 shrink-0">{v === 'ok' ? <IconCheck /> : <IconAlert />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-tight" data-testid="simple-verdict-title">
            {fmt.t(`designer.simple.verdict.${v}`)}
          </p>
          <p className="mt-0.5 text-xs">
            {over.length > 0 && <span>{fmt.t('designer.simple.overloaded', { n: over.length })} </span>}
            {st.state === 'fails' && <span>{fmt.t('designer.simple.tips')} </span>}
            {v === 'warn' && <span>{fmt.t('designer.simple.unchecked')}</span>}
          </p>
        </div>
        {r.checks.length > 0 && (
          <span className="rounded px-2 py-1 text-sm font-semibold text-white" style={{ background: BADGE[r.maxEta > 1 ? 'fail' : r.maxEta > 0.7 ? 'warn' : 'ok'] }} data-testid="simple-max">
            {Math.round(r.maxEta * 100)} %
          </span>
        )}
      </div>

      {/* overturning: ballast, anchors */}
      <section data-testid="simple-stability">
        <h3 className="mb-1 text-xs font-semibold">{fmt.t('designer.simple.stability.title')}</h3>
        <p className={cx('text-xs', st.state === 'fails' || st.gmin === null ? 'font-semibold text-red-700 dark:text-red-400' : '')} data-testid="simple-stability-state">
          {st.gmin === null
            ? fmt.t('designer.simple.stability.gminNone')
            : fmt.t(`designer.simple.stability.${st.state}`, { M: fmt.q(Math.max(...st.tips.map((t) => t.over - t.hold), 0), 'moment', 2), F: fmt.q(Math.max(0, ...r.anchors.values()), 'force', 2) })}
        </p>
        {st.gmin !== undefined && st.gmin !== null && (
          <p className="text-xs font-semibold" data-testid="simple-gmin" data-kg={st.gmin}>
            {fmt.t('designer.simple.stability.gmin', { kg: fmt.num(st.gmin, 0) })}
          </p>
        )}
        {st.suggest && st.state === 'fails' && (
          <p className="text-xs" data-testid="simple-suggest">
            {fmt.t('designer.simple.stability.suggestAnchor', { z: fmt.q(st.suggest.anchorZ, 'length', 2), F: fmt.q(st.suggest.anchorF, 'force', 2) })}
            {st.suggest.ballastKg !== undefined && !r.ballastPlan.length && ' ' + fmt.t('designer.simple.stability.suggestBallast', { kg: fmt.num(st.suggest.ballastKg, 0), x: fmt.q(st.suggest.ballastX ?? 0, 'length', 2) })}
          </p>
        )}
        {worstTip && worstTip.over > 1e-6 && (
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {st.tips
              .filter((t) => t.over > 1e-6)
              .map((t) => (
                <li key={t.side} data-testid={`simple-tip-${t.side}`} data-eta={Number.isFinite(t.eta) ? t.eta.toFixed(4) : 'inf'}>
                  {fmt.t(`designer.simple.stability.${t.side}`, { x: fmt.q(t.x, 'length', 2) })}: {fmt.t('designer.simple.stability.moments', { over: fmt.q(t.over, 'moment', 2), hold: fmt.q(t.hold, 'moment', 2) })}
                  {' → '}
                  <span className={cx('font-semibold', t.over > t.hold ? 'text-red-600' : 'text-emerald-700')}>{Number.isFinite(t.eta) ? `${Math.round(t.eta * 100)} %` : '∞'}</span>
                </li>
              ))}
          </ul>
        )}
        {r.thrusts.map((t) => (
          <p key={t.part} className={cx('mt-1 text-xs', !t.held && 'text-amber-700 dark:text-amber-300')} data-testid={`simple-thrust-${t.part}`}>
            <button type="button" className="text-start" onClick={() => pick(t.part)}>
              {fmt.t('designer.simple.thrust', { part: name(t.part), H: fmt.q(t.H, 'force', 2), zTop: fmt.q(t.zTop, 'length', 2), zBottom: fmt.q(t.zBottom, 'length', 2) })}{' '}
              {t.brace
                ? fmt.t('designer.simple.thrustBraced', { brace: name(t.brace.part), on: name(t.on), other: name(t.brace.other), dV: fmt.q(t.brace.dV, 'force', 2) })
                : t.held
                  ? fmt.t('designer.simple.thrustHeld', { anchors: t.anchors.join(', ') })
                  : fmt.t('designer.simple.thrustFree')}
            </button>
          </p>
        ))}
      </section>

      {r.issues.length > 0 && (
        <ul className="space-y-1 text-xs" data-testid="simple-issues">
          {r.issues.map((i) => (
            <li key={i.key}>
              <button type="button" className="text-start text-amber-700 dark:text-amber-300" onClick={() => i.parts.length && onSelect(i.parts)} data-testid={`simple-issue-${i.key}`}>
                ⚠ {fmt.t(`designer.simple.issue.${i.key}`)} ({i.parts.length})
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* the parts against their tables */}
      {r.checks.length > 0 && (
        <section data-testid="simple-checks">
          <h3 className="mb-1 text-xs font-semibold">{fmt.t('designer.simple.parts', { n: r.checks.length })}</h3>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-700">
                  <th className="px-1.5 py-1 text-start font-medium">{fmt.t('designer.col.part')}</th>
                  <th className="px-1.5 py-1 text-start font-medium">{fmt.t('designer.col.check')}</th>
                  <th className="px-1.5 py-1 text-end font-medium">{fmt.t('designer.simple.col.load')}</th>
                  <th className="px-1.5 py-1 text-end font-medium">{fmt.t('designer.simple.col.zul')}</th>
                  <th className="px-1.5 py-1 text-end font-medium">η</th>
                </tr>
              </thead>
              <tbody>
                {r.checks.map((c, k) => (
                  <tr
                    key={k}
                    className={cx('cursor-pointer border-b border-slate-100 align-top dark:border-slate-800', selected.includes(c.part) && 'bg-fuchsia-50 dark:bg-fuchsia-900/20')}
                    onClick={() => pick(c.part)}
                    data-testid="simple-check-row"
                    data-part={c.part}
                    data-check={c.check}
                    data-eta={c.eta.toFixed(4)}
                  >
                    <td className="px-1.5 py-1">{name(c.part)}</td>
                    <td className="px-1.5 py-1">
                      {fmt.t(`designer.simple.check.${c.check}`)}
                      <span className="block text-[10px] text-slate-500">{note(fmt, c)}</span>
                    </td>
                    <td className="num whitespace-nowrap px-1.5 py-1 text-end">
                      {c.sym} = {fmt.q(c.load, SYM[c.sym], 2)}
                    </td>
                    <td className="num whitespace-nowrap px-1.5 py-1 text-end">{fmt.q(c.zul, SYM[c.sym], 2)}</td>
                    <td className={cx('num px-1.5 py-1 text-end font-semibold', c.eta > 1 ? 'text-red-600' : c.eta > 0.7 ? 'text-amber-600' : 'text-emerald-700')}>{Math.round(c.eta * 100)} %</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {r.bases.length > 0 && (
        <section data-testid="simple-bases">
          <h3 className="mb-1 text-xs font-semibold">{fmt.t('designer.simple.bases')}</h3>
          <ul className="grid grid-cols-1 gap-x-4 text-xs sm:grid-cols-2">
            {r.bases.map((b) => (
              <li key={b.part} data-testid={`simple-base-${b.part}`} data-v={(b.G + b.Q).toFixed(1)}>
                x = {fmt.q(b.x, 'length', 2)}: <span className="font-semibold">{fmt.q(b.G + b.Q, 'force', 2)}</span> <span className="text-slate-500">(G {fmt.q(b.G, 'force', 2)} + Q {fmt.q(b.Q, 'force', 2)})</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-slate-500">{fmt.t('designer.simple.sum', { G: fmt.q(r.sumG, 'force', 2), Q: fmt.q(r.sumQ, 'force', 2) })}</p>
        </section>
      )}

      <p className="text-[11px] text-slate-500" data-testid="simple-limits">
        {fmt.t('designer.simple.limits')}
        {d.settings.outdoor && <span className="font-semibold text-amber-700 dark:text-amber-300"> {fmt.t('designer.simple.outdoor')}</span>}
      </p>
    </div>
  );
}
