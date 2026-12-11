import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('balken.onboarded', '1');
    localStorage.setItem('balken.lang', 'ru');
  });
});

const bbox = async (page: Page, id: string) => (await page.getByTestId(`designer-part-${id}`).boundingBox())!;
const at = async (page: Page, x: number, y: number) => {
  await page.mouse.move(x, y);
  await page.mouse.click(x, y);
};

test('designer: a frame built from catalogue parts snaps together, is loaded, anchored and calculated', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  await expect(page.getByTestId('designer-app')).toBeVisible();
  // catalogue with the parts of PERI UP: name, article, weight; the second generation by default
  await expect(page.getByTestId('designer-cat-132234')).toContainText('Vertikalstiel UVR-2 200');
  await page.getByTestId('designer-search').fill('UH-2 75');
  await expect(page.getByTestId('designer-cat-132213')).toBeVisible();
  await page.getByTestId('designer-search').fill('');
  // the first generation when chosen in the settings
  await expect(page.getByTestId('designer-cat-100009')).toHaveCount(0);
  await page.getByTestId('designer-families-toggle').click();
  await page.getByTestId('designer-family-UVR').check();
  await expect(page.getByTestId('designer-cat-100009')).toContainText('Vertikalstiel UVR 200');
  await expect(page.getByTestId('designer-cat-100009')).toContainText('100009 · 10,00 kg');
  await page.getByTestId('designer-families-reset').click();
  await expect(page.getByTestId('designer-cat-100009')).toHaveCount(0);
  // (this section is built from the first generation)
  for (const f of ['UVR', 'UVB', 'UH', 'UBK']) await page.getByTestId(`designer-family-${f}`).check();
  await page.getByTestId('designer-search').fill('UH 75');
  await expect(page.getByTestId('designer-cat-114629')).toBeVisible();
  await page.getByTestId('designer-search').fill('');
  await expect(page.getByTestId('designer-issue-noStandards')).toBeVisible();
  await expect(page.getByTestId('designer-run')).toBeDisabled();

  // a base jack on the ground
  await page.getByTestId('designer-kind-jack').click();
  await page.getByTestId('designer-cat-100411').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  const canvas = (await page.getByTestId('designer-canvas').boundingBox())!;
  await at(page, canvas.x + canvas.width / 2, canvas.y + canvas.height * 0.75);
  await expect(page.getByTestId('designer-part-D1')).toHaveAttribute('data-article', '100411');
  // the base standard snaps onto the jack, the standard onto the base standard
  await page.getByTestId('designer-kind-base').click();
  await page.getByTestId('designer-cat-100014').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  let b = await bbox(page, 'D1');
  await at(page, b.x + b.width / 2, b.y - 5);
  await expect(page.getByTestId('designer-part-D2')).toHaveAttribute('data-z', '0.2');
  await page.getByTestId('designer-cat-100009').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  b = await bbox(page, 'D2');
  await at(page, b.x + b.width / 2, b.y - 20);
  await expect(page.getByTestId('designer-part-D3')).toHaveAttribute('data-z', '0.44');
  // second column 0.75 m beside it: the scale from the drawn standard (2.16 m with its spigot)
  await page.getByTestId('designer-cat-100411').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  b = await bbox(page, 'D3');
  const s = b.height / 2.16;
  const j = await bbox(page, 'D1');
  await at(page, j.x + j.width / 2 + 0.75 * s, j.y + j.height / 2);
  await expect(page.getByTestId('designer-part-D4')).toHaveAttribute('data-article', '100411');
  const x1 = Number(await page.getByTestId('designer-part-D1').getAttribute('data-x'));
  const x4 = Number(await page.getByTestId('designer-part-D4').getAttribute('data-x'));
  expect(Math.abs(x4 - x1 - 0.75)).toBeLessThan(0.051);
  await page.getByTestId('designer-cat-100014').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  b = await bbox(page, 'D4');
  await at(page, b.x + b.width / 2, b.y - 5);
  await page.getByTestId('designer-cat-100009').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  b = await bbox(page, 'D5');
  await at(page, b.x + b.width / 2, b.y - 20);
  await expect(page.getByTestId('designer-part-D6')).toHaveAttribute('data-z', '0.44');
  // a ledger UH 75 between the rosettes of equal height
  await page.getByTestId('designer-kind-ledger').click();
  await page.getByTestId('designer-cat-114629').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  const l = await bbox(page, 'D3');
  const r = await bbox(page, 'D6');
  await at(page, (l.x + l.width / 2 + r.x + r.width / 2) / 2, l.y + 0.28 * (l.height / 2.16));
  await expect(page.getByTestId('designer-part-D7')).toHaveAttribute('data-article', '114629');
  // its deck: field width and the working load
  await page.getByTestId('designer-tool-select').click();
  await expect(page.getByTestId('designer-props')).toContainText('Horizontalriegel UH 75 Plus');
  await expect(page.getByTestId('designer-deck')).toBeChecked();
  await page.getByTestId('designer-width').fill('3');
  await page.getByTestId('designer-work').check();
  // decks on both sides: the field on the other side the same unless given
  await expect(page.getByTestId('designer-deck-D7')).toContainText('b = 3,00 | 3,00 m');
  await expect(page.getByTestId('designer-deck-span')).toContainText('3');
  await page.getByTestId('designer-width2').fill('2');
  await expect(page.getByTestId('designer-deck-D7')).toContainText('b = 3,00 | 2,00 m');
  await expect(page.getByTestId('designer-deck-span')).toContainText('2,5');
  // the end frame: decks on one side only
  await page.getByTestId('designer-deck-sides').selectOption('1');
  await expect(page.getByTestId('designer-width2')).toHaveCount(0);
  await expect(page.getByTestId('designer-deck-D7')).toContainText('b = 3,00 | – m');
  await expect(page.getByTestId('designer-deck-span')).toContainText('1,5');
  await page.getByTestId('designer-deck-sides').selectOption('2');
  await page.getByTestId('designer-width2').fill('3');
  await expect(page.getByTestId('designer-deck-D7')).toContainText('b = 3,00 | 3,00 m');
  // its own load class, written at the arrows of the load
  await expect(page.getByTestId('designer-deck-label-D7')).toContainText('кл. 3');
  await page.getByTestId('designer-deck-class').selectOption('4');
  await expect(page.getByTestId('designer-deck-label-D7')).toContainText('кл. 4');
  // the class of new decks in the settings does not change it
  await page.getByTestId('designer-class').selectOption('2');
  await expect(page.getByTestId('designer-deck-label-D7')).toContainText('кл. 4');
  // an anchor on the standard at a rosette
  await page.getByTestId('designer-tool-anchor').click();
  b = await bbox(page, 'D3');
  // the point on the standard, then the side of the wall (left of the standard)
  await at(page, b.x + b.width / 2, b.y + 0.28 * (b.height / 2.16));
  await page.mouse.move(b.x + b.width / 2 - 60, b.y + 0.28 * (b.height / 2.16) - 4);
  await expect(page.getByTestId('designer-anchor-ghost')).toHaveAttribute('data-angle', '180');
  await at(page, b.x + b.width / 2 - 60, b.y + 0.28 * (b.height / 2.16) - 4);
  await expect(page.getByTestId('designer-anchor-A1')).toHaveAttribute('data-angle', '180');
  await expect(page.getByTestId('designer-issue-noBracing')).toHaveCount(0);
  // undo / redo
  await page.getByTestId('designer-undo').click();
  await expect(page.getByTestId('designer-anchor-A1')).toHaveCount(0);
  await page.getByTestId('designer-redo').click();
  await expect(page.getByTestId('designer-anchor-A1')).toBeVisible();
  // its direction in the properties of the standard
  await page.getByTestId('designer-tool-select').click();
  b = await bbox(page, 'D3');
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.6);
  await expect(page.getByTestId('designer-anchor-dir-A1')).toHaveValue('180');
  await page.getByTestId('designer-anchor-dir-A1').selectOption('0');
  await expect(page.getByTestId('designer-anchor-A1')).toHaveAttribute('data-angle', '0');
  // an anchor is selected on the drawing and deleted (and back with undo)
  await page.getByTestId('designer-anchor-A1').locator('line').first().click({ force: true });
  await expect(page.getByTestId('designer-props')).toContainText('A1');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('designer-anchor-A1')).toHaveCount(0);
  await page.getByTestId('designer-undo').click();
  await expect(page.getByTestId('designer-anchor-A1')).toBeVisible();
  // a double diagonal: the second UBK of the bay on the other side of the rosettes
  await page.getByTestId('designer-kind-diagonal').click();
  await page.getByTestId('designer-cat-424170').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  const dl = await bbox(page, 'D3');
  const dr = await bbox(page, 'D6');
  const mid = { x: (dl.x + dl.width / 2 + dr.x + dr.width / 2) / 2, y: dl.y + dl.height * 0.55 };
  await at(page, mid.x, mid.y);
  await expect(page.getByTestId('designer-part-D8')).toHaveAttribute('data-side', '1');
  await at(page, mid.x, mid.y);
  await expect(page.getByTestId('designer-part-D9')).toHaveAttribute('data-side', '-1');
  await expect(page.getByTestId('designer-part-D9')).toHaveAttribute('data-x', (await page.getByTestId('designer-part-D8').getAttribute('data-x'))!);
  await page.getByTestId('designer-tool-select').click();
  // calculated with the analysis of the scaffold mode
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-verdict', /^(ok|check|fail)$/, { timeout: 30_000 });
  await expect(page.getByTestId('designer-eta-D7')).toBeVisible();
  // shear force diagram of the ledger (can be switched off in the settings of the display)
  await expect(page.getByTestId('designer-shear-D7')).toBeVisible();
  await page.getByTestId('designer-checks').locator('summary').click();
  await expect(page.getByTestId('designer-checks')).toContainText('Сечение ригеля');
  // parts list
  await page.getByTestId('designer-bom-toggle').click();
  await expect(page.getByTestId('designer-bom-table')).toContainText('Horizontalriegel UH 75 Plus');
  // kept after a reload, the result out of date after a change
  await page.reload();
  await expect(page.getByTestId('designer-part-D7')).toBeVisible();
  await expect(page.getByTestId('designer-anchor-A1')).toBeVisible();
  // deleting a part
  await page.getByTestId('designer-part-D7').click({ force: true });
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('designer-part-D7')).toHaveCount(0);
});

test('designer: the example section works and every setting explains itself', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  await page.getByTestId('designer-example').click();
  await expect(page.locator('[data-testid^="designer-part-"]')).toHaveCount(13);
  // grid: thin lines every 25 cm, thick ones every metre
  await expect(page.locator('[data-grid="q"]').first()).toBeAttached();
  await expect(page.locator('[data-grid="m"]').first()).toBeAttached();
  // the wheel zooms the drawing; the page does not scroll
  await page.evaluate('window.scrollTo(0, 120)');
  const y0 = await page.evaluate('window.scrollY');
  const h0 = (await page.getByTestId('designer-part-D3').boundingBox())!.height;
  const cv = (await page.getByTestId('designer-canvas').boundingBox())!;
  await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await page.getByTestId('designer-part-D3').boundingBox())!.height).toBeGreaterThan(h0 * 1.1);
  expect(await page.evaluate('window.scrollY')).toBe(y0);
  await page.getByTestId('designer-fit').click();
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-verdict', 'ok', { timeout: 30_000 });
  // load class 6 on all decks: the nodes of the rosettes are shown at their place
  await page.getByTestId('designer-tool-select').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  {
    const c = (await page.getByTestId('designer-canvas').boundingBox())!;
    await page.mouse.move(c.x + 5, c.y + 5);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 4 });
    await page.mouse.move(c.x + c.width - 5, c.y + c.height - 40, { steps: 4 });
    await page.mouse.up();
  }
  await page.getByTestId('designer-deck-class').selectOption('6');
  // scaffold on one side: all decks at once (and back to both sides)
  await page.getByTestId('designer-sides-all').selectOption('1');
  await expect(page.getByTestId('designer-deck-sides')).toHaveValue('1');
  await page.getByTestId('designer-sides-all').selectOption('2');
  await expect(page.getByTestId('designer-deck-sides')).toHaveValue('2');
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('scaffold-verdict')).not.toContainText('устарели', { timeout: 30_000 });
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-verdict', /^(ok|check|fail)$/);
  await expect(page.locator('[data-testid^="designer-point-node-"]').first()).toBeVisible();
  // reactions under the supports (the base jacks) and the forces of the anchors
  await expect(page.getByTestId('designer-reaction-D1')).toContainText('V =');
  await expect(page.getByTestId('designer-reaction-D1')).toContainText('H =');
  await expect(page.getByTestId('designer-anchor-force-A1')).toContainText('kN');
  // characteristic values (γ = 1.0): the same section recalculated, the forces about 1 / 1.5
  const vOf = async () => Number(((await page.getByTestId('designer-reaction-D1').textContent()) ?? '').match(/V = ([\d\s.,]+)/)![1].replace(/\s/g, '').replace(',', '.'));
  const vd = await vOf();
  await page.getByTestId('designer-values').selectOption('char');
  await expect.poll(vOf, { timeout: 30_000 }).toBeLessThan(vd * 0.8);
  expect(await vOf()).toBeGreaterThan(vd / 1.5 * 0.9);
  await page.getByTestId('designer-values').selectOption('design');
  await expect.poll(vOf).toBeCloseTo(vd, 5);
  // nodes and joints: all, from a threshold, none (settings)
  const all = await page.locator('[data-testid^="designer-point-"]').count();
  await page.getByTestId('designer-view-toggle').click();
  await page.getByTestId('designer-view-points').selectOption('threshold');
  await page.getByTestId('designer-view-threshold').fill('60');
  await expect.poll(async () => page.locator('[data-testid^="designer-point-"]').count()).toBeLessThan(all);
  await page.getByTestId('designer-view-points').selectOption('none');
  await expect(page.locator('[data-testid^="designer-point-"]')).toHaveCount(0);
  await page.getByTestId('designer-view-reactions').uncheck();
  await expect(page.getByTestId('designer-reaction-D1')).toHaveCount(0);
  await expect(page.locator('[data-testid^="designer-shear-"]').first()).toBeVisible();
  await page.getByTestId('designer-view-shear').uncheck();
  await expect(page.locator('[data-testid^="designer-shear-"]')).toHaveCount(0);
  await page.getByTestId('designer-view-shear').check();
  await page.getByTestId('designer-view-points').selectOption('all');
  await page.getByTestId('designer-view-reactions').check();
  await page.getByTestId('help-designer-field').click();
  await expect(page.getByTestId('help-text-designer-field')).toContainText('Что меняет');
  await page.keyboard.press('Escape');
  // a group: selected by a band, copied and pasted beside it
  await page.getByTestId('designer-tool-select').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  const c = (await page.getByTestId('designer-canvas').boundingBox())!;
  await page.mouse.move(c.x + 5, c.y + 5);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 4 });
  await page.mouse.move(c.x + c.width - 5, c.y + c.height - 40, { steps: 4 });
  await expect(page.getByTestId('designer-band')).toBeVisible();
  await page.mouse.up();
  await expect(page.getByTestId('designer-props')).toContainText('13');
  await page.keyboard.press('Control+c');
  await expect(page.getByTestId('designer-paste')).toContainText('13');
  await page.keyboard.press('Control+v');
  const s1 = (await page.getByTestId('designer-part-D1').boundingBox())!;
  const s3 = (await page.getByTestId('designer-part-D3').boundingBox())!;
  // three metres to the right: the scale from the drawn standard UVR 200 (2.16 m with its spigot)
  const px = s3.height / 2.16;
  await page.mouse.move(s1.x + 3 * px, s1.y + s1.height);
  // the distance of the copy from the original is shown while moving it
  await expect(page.getByTestId('designer-paste-offset')).toContainText('Δx =');
  await expect(page.getByTestId('designer-hint')).toContainText('Δz =');
  await page.mouse.click(s1.x + 3 * px, s1.y + s1.height);
  await expect(page.locator('[data-testid^="designer-part-"]')).toHaveCount(26);
  await expect(page.getByTestId('designer-anchor-A4')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('designer-undo').click();
  await expect(page.locator('[data-testid^="designer-part-"]')).toHaveCount(13);
});

test('designer: a frame without bracing is said to lose its stability; a reinforced ledger is drawn as such', async ({ page }) => {
  // two standards 2 m apart, UH 200 at the bottom, UHV 200 with a deck of class 6 at the top, indoors, no anchors
  const design = {
    name: '',
    parts: [
      { id: 'D1', article: '100411', x: 0, z: 0, ext: 0.2 },
      { id: 'D2', article: '100014', x: 0, z: 0.2 },
      { id: 'D3', article: '100009', x: 0, z: 0.44 },
      { id: 'D4', article: '100411', x: 2, z: 0, ext: 0.2 },
      { id: 'D5', article: '100014', x: 2, z: 0.2 },
      { id: 'D6', article: '100009', x: 2, z: 0.44 },
      { id: 'D7', article: '114645', x: 0, z: 0.32, deck: { width: 1, work: false } },
      { id: 'D8', article: '114687', x: 0, z: 2.32, deck: { width: 3, work: true, cls: 6 } },
    ],
    anchors: [],
    settings: { loadClass: 3, g: 300, field: 2.5, outdoor: false, qMax: 0 },
  };
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  await expect(page.getByTestId('designer-uhv-D8')).toContainText('UHV');
  await expect(page.getByTestId('designer-deck-label-D8')).toContainText('кл. 6');
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-verdict', 'fail', { timeout: 30_000 });
  // not "101 %" on the standards: the loss of stability is said as such
  await expect(page.getByTestId('designer-unstable')).toContainText('теряет устойчивость');
  await expect(page.getByTestId('designer-eta-D3')).not.toContainText('101');
  // the ledger by the permissible load of the PERI Tabellenbuch
  await page.getByTestId('designer-checks').locator('summary').click();
  await expect(page.getByTestId('designer-checks')).toContainText('Сечение ригеля');
});

test('designer: outdoors no part is used less than indoors', async ({ page }) => {
  // two standards 2 m apart, UH 200 at both levels decked 3 m wide, class 3, no anchors
  const design = {
    name: '',
    parts: [
      { id: 'D1', article: '100411', x: 0, z: 0, ext: 0.2 },
      { id: 'D2', article: '100014', x: 0, z: 0.2 },
      { id: 'D3', article: '100009', x: 0, z: 0.44 },
      { id: 'D4', article: '100411', x: 2, z: 0, ext: 0.2 },
      { id: 'D5', article: '100014', x: 2, z: 0.2 },
      { id: 'D6', article: '100009', x: 2, z: 0.44 },
      { id: 'D7', article: '114645', x: 0, z: 0.32, deck: { width: 3, work: false, cls: 3 } },
      { id: 'D8', article: '114645', x: 0, z: 2.32, deck: { width: 3, work: true, cls: 3 } },
    ],
    anchors: [],
    settings: { loadClass: 3, g: 300, field: 2.5, outdoor: false, qMax: 0 },
  };
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  const rows = async () => {
    const out = new Map<string, { eta: number; combo: string }>();
    const list = page.getByTestId('designer-check-row');
    for (let i = 0, n = await list.count(); i < n; i++) {
      const r = list.nth(i);
      const key = `${await r.getAttribute('data-part')} ${await r.getAttribute('data-check')}`;
      const eta = Number(await r.getAttribute('data-eta'));
      if (eta > (out.get(key)?.eta ?? -1)) out.set(key, { eta, combo: (await r.locator('td').nth(2).textContent()) ?? '' });
    }
    return out;
  };
  const verdict = page.getByTestId('scaffold-verdict');
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('designer-check-row').first()).toBeAttached({ timeout: 30_000 });
  await expect(verdict).toHaveAttribute('data-stale', '0');
  const indoor = await rows();
  expect(indoor.size).toBeGreaterThan(8);
  // indoors: in service only (A, and SA: stability in service with the service loads where they overturn)
  expect([...indoor.values()].every((r) => /^S?A /.test(r.combo))).toBe(true);

  // the same section outdoors: the working wind, and the day without wind as the combinations A0
  await page.getByTestId('designer-exposure').selectOption('out');
  await expect(verdict).toHaveAttribute('data-stale', '1');
  await page.getByTestId('designer-run').click();
  await expect(verdict).toHaveAttribute('data-stale', '0', { timeout: 30_000 });
  const outdoor = await rows();
  for (const [key, r] of indoor) expect(outdoor.get(key)?.eta ?? 0, key).toBeGreaterThanOrEqual(r.eta - 1e-4);
  await page.getByTestId('designer-checks').locator('summary').click();
  await expect(page.getByTestId('designer-combo-legend')).toContainText('A0');

  // and with the maximum wind no less again
  await page.getByTestId('designer-qmax').fill('1');
  await page.getByTestId('designer-qmax').blur();
  await expect(verdict).toHaveAttribute('data-stale', '1');
  await page.getByTestId('designer-run').click();
  await expect(verdict).toHaveAttribute('data-stale', '0', { timeout: 30_000 });
  const storm = await rows();
  for (const [key, r] of outdoor) expect(storm.get(key)?.eta ?? 0, key).toBeGreaterThanOrEqual(r.eta - 1e-4);
  expect([...storm.values()].some((r) => r.combo.startsWith('R '))).toBe(true);
});

test('designer: ballast on the bottom ledger — G min found by the analysis, then taken as its weight', async ({ page }) => {
  // a free frame 1.5 m wide, 4 m high, braced, in the maximum wind, no anchor: it overturns without ballast
  const design = {"name":"","parts":[{"id":"D1","article":"100411","x":0,"z":0,"ext":0.2},{"id":"D2","article":"100014","x":0,"z":0.2},{"id":"D3","article":"100009","x":0,"z":0.44},{"id":"D4","article":"100009","x":0,"z":2.44},{"id":"D5","article":"100411","x":1.5,"z":0,"ext":0.2},{"id":"D6","article":"100014","x":1.5,"z":0.2},{"id":"D7","article":"100009","x":1.5,"z":0.44},{"id":"D8","article":"100009","x":1.5,"z":2.44},{"id":"D9","article":"114641","x":0,"z":0.32},{"id":"D10","article":"114641","x":0,"z":2.32,"deck":{"width":2.5,"work":true,"cls":3}},{"id":"D11","article":"114641","x":0,"z":4.32,"deck":{"width":2.5,"work":true,"cls":3}},{"id":"D12","article":"400057","x":0,"z":0.32,"dir":1}],"anchors":[],"settings":{"loadClass":3,"g":300,"field":2.5,"outdoor":true,"qMax":1000}};
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  // the ballast tool: the block lies on the ledger under the pointer
  await page.getByTestId('designer-tool-ballast').click();
  const l = await bbox(page, 'D9');
  await at(page, l.x + l.width / 2, l.y - 20);
  await expect(page.getByTestId('designer-ballast-B1')).toBeVisible();
  await expect(page.getByTestId('designer-ballast-label-B1')).toHaveText('G min = ?');
  await expect(page.getByTestId('designer-props')).toContainText('D9');
  await expect(page.getByTestId('designer-ballast-gmin-B1')).toContainText('G min = ?');
  // the analysis finds the least weight and shows the result with it
  const verdict = page.getByTestId('scaffold-verdict');
  await page.getByTestId('designer-run').click();
  // (several analyses: doubling, then halving the weight)
  await expect(page.getByTestId('designer-ballast-label-B1')).toHaveText(/^G min = [\d\s ]+ kg$/, { timeout: 90_000 });
  await expect(verdict).toHaveAttribute('data-stale', '0');
  const label = (await page.getByTestId('designer-ballast-label-B1').textContent())!;
  const kg = Number(label.replace(/\D/g, ''));
  expect(kg).toBeGreaterThan(500);
  expect(kg).toBeLessThan(3000);
  await expect(page.locator('[data-testid="designer-check-row"][data-check="uplift"]')).toHaveCount(0);
  // taken as its weight: the section with it holds as well
  await page.getByTestId('designer-ballast-take-B1').click();
  await expect(page.getByTestId('designer-ballast-label-B1')).toHaveText(label.replace('G min', 'G'));
  await expect(page.getByTestId('designer-ballast-kg-B1')).toHaveValue(String(kg));
  // removed with its ledger
  await page.getByTestId('designer-remove').click();
  await expect(page.getByTestId('designer-ballast-B1')).toHaveCount(0);
});

test('designer: a point load on a ledger — placed with its tool, changed in the properties, calculated, removed', async ({ page }) => {
  const design = {"name":"","parts":[{"id":"D1","article":"100411","x":0,"z":0,"ext":0.2},{"id":"D2","article":"100014","x":0,"z":0.2},{"id":"D3","article":"100009","x":0,"z":0.44},{"id":"D4","article":"100009","x":0,"z":2.44},{"id":"D5","article":"100411","x":1.5,"z":0,"ext":0.2},{"id":"D6","article":"100014","x":1.5,"z":0.2},{"id":"D7","article":"100009","x":1.5,"z":0.44},{"id":"D8","article":"100009","x":1.5,"z":2.44},{"id":"D9","article":"114641","x":0,"z":0.32},{"id":"D10","article":"114641","x":0,"z":2.32,"deck":{"width":2.5,"work":true,"cls":3}},{"id":"D11","article":"114641","x":0,"z":4.32,"deck":{"width":2.5,"work":true,"cls":3}},{"id":"D12","article":"400057","x":0,"z":0.32,"dir":1}],"anchors":[],"settings":{"loadClass":3,"g":300,"field":2.5,"outdoor":false,"qMax":1000}};
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  // the ULS Flex elements are in the catalogue
  await page.getByTestId('designer-kind-girder').click();
  await expect(page.getByTestId('designer-cat-124805')).toBeVisible();
  // (the connectors are set with the elements, not offered in the catalogue)
  await expect(page.getByTestId('designer-kind-connector')).toHaveCount(0);
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  // the tool: 1 kN variable downwards on the ledger under the pointer
  await page.getByTestId('designer-tool-load').click();
  const l = await bbox(page, 'D10');
  await at(page, l.x + l.width / 2, l.y + l.height / 2);
  await expect(page.getByTestId('designer-load-P1')).toBeVisible();
  await expect(page.getByTestId('designer-load-label-P1')).toHaveText(/^Q = 1,0/);
  await expect(page.getByTestId('designer-props')).toContainText('D10');
  await expect(page.getByTestId('designer-load-pos-P1')).toHaveValue('0,75');
  // changed in the properties: 5 kN permanent
  await page.getByTestId('designer-load-F-P1').fill('5');
  await page.getByTestId('designer-load-F-P1').press('Enter');
  await page.getByTestId('designer-load-case-P1').selectOption('G');
  await expect(page.getByTestId('designer-load-label-P1')).toHaveText(/^G = 5,0/);
  // calculated with it
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-stale', '0', { timeout: 90_000 });
  // removed
  await page.getByTestId('designer-remove').click();
  await expect(page.getByTestId('designer-load-P1')).toHaveCount(0);
});

test('designer: the simple check with the tables — loads against permissible loads at once, overturning, G min of the ballast', async ({ page }) => {
  // a bay of 2.0 m with a bracket of 1.5 m on a UBK-2 (class 5 on it), indoors, no anchors
  const design = {"name":"","parts":[{"article":"100411","x":0,"z":0,"ext":0.2,"id":"D1"},{"article":"100014","x":0,"z":0.2,"id":"D2"},{"article":"132234","x":0,"z":0.44,"id":"D3"},{"article":"132234","x":0,"z":2.44,"id":"D4"},{"article":"100411","x":2,"z":0,"ext":0.2,"id":"D5"},{"article":"100014","x":2,"z":0.2,"id":"D6"},{"article":"132234","x":2,"z":0.44,"id":"D7"},{"article":"132234","x":2,"z":2.44,"id":"D8"},{"article":"137025","x":0,"z":0.32,"id":"D9"},{"article":"137025","x":0,"z":2.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":false,"cls":3},"id":"D10"},{"article":"137025","x":0,"z":4.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":true,"cls":3},"id":"D11"},{"id":"R1","article":"132239","x":3.5,"z":1.94},{"article":"137020","x":2,"z":2.32,"id":"D13"},{"article":"137020","x":2,"z":4.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":true,"cls":5},"id":"D14"},{"id":"G1","article":"133436","x":3.5,"z":2.32,"dir":-1}],"anchors":[],"ballast":[],"loads":[],"settings":{"loadClass":3,"g":300,"field":2.5,"outdoor":false,"qMax":0,"secured":true}};
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  // the frame analysis by default: calculated on its button
  await expect(page.getByTestId('designer-method')).toHaveAttribute('data-method', 'frame');
  await expect(page.getByTestId('designer-run')).toBeVisible();
  await expect(page.getByTestId('simple-result')).toHaveCount(0);
  // the simple check: no button, the result is there at once
  await page.getByTestId('designer-method-simple').click();
  await expect(page.getByTestId('designer-method')).toHaveAttribute('data-method', 'simple');
  await expect(page.getByTestId('designer-run')).toHaveCount(0);
  await expect(page.getByTestId('designer-simple-live')).toBeVisible();
  const res = page.getByTestId('simple-result');
  await expect(res).toHaveAttribute('data-verdict', 'fail');
  await expect(page.getByTestId('simple-verdict-title')).toHaveText('Не проходит');
  // the strut carries the post of the bracket: 9.9 kN (and its weight) against zul V = 5.16 kN
  const strut = page.locator('[data-testid="simple-check-row"][data-part="G1"]');
  await expect(strut).toHaveAttribute('data-check', 'diagonal');
  expect(Number(await strut.getAttribute('data-eta'))).toBeGreaterThan(1.9);
  expect(Number(await strut.getAttribute('data-eta'))).toBeLessThan(2.0);
  await expect(strut).toContainText('Tabellenbuch');
  await expect(page.getByTestId('simple-max')).toHaveText(/^19\d %$/);
  // the ledger of the bracket: 13.2 kN/m of 19.8 kN/m
  const ledger = page.locator('[data-testid="simple-check-row"][data-part="D14"][data-check="ledger"]');
  await expect(ledger).toHaveAttribute('data-eta', '0.6667');
  await expect(ledger).toContainText('13,20 kN/m');
  await expect(ledger).toContainText('19,80 kN/m');
  // the parts are coloured by it, the supports show their loads
  await expect(page.getByTestId('designer-part-G1')).toHaveAttribute('data-eta', /^1\.9/);
  await expect(page.getByTestId('designer-reaction-D5')).toContainText('V =');
  await expect(page.getByTestId('simple-base-D5')).toBeVisible();
  // a row selects its part
  await strut.click();
  await expect(page.getByTestId('designer-props')).toContainText('UBK-2 150/200');
  // it overturns about the right support: what would hold it
  await expect(res).toHaveAttribute('data-stability', 'fails');
  await expect(page.getByTestId('simple-tip-right')).toBeVisible();
  await expect(page.getByTestId('simple-suggest')).toBeVisible();
  // where ballast holds it: in the result and on the drawing
  await expect(page.getByTestId('designer-ballast-plan')).toBeVisible();
  await expect(page.getByTestId('designer-ballast-plan-item')).toHaveCount(1);
  await expect(page.getByTestId('designer-ballast-plan-item')).toContainText('kg');
  await expect(page.getByTestId('designer-ballast-suggest-0')).toBeVisible();
  await expect(page.getByTestId('simple-thrust-G1')).toContainText('4,32');
  // a ballast on the bottom ledger: its least weight at once
  await page.getByTestId('designer-canvas').scrollIntoViewIfNeeded();
  await page.getByTestId('designer-tool-ballast').click();
  const l = await bbox(page, 'D9');
  await at(page, l.x + l.width / 2, l.y - 20);
  await expect(page.getByTestId('designer-ballast-B1')).toBeVisible();
  await expect(res).toHaveAttribute('data-stability', 'ballast');
  const kg = Number(await page.getByTestId('simple-gmin').getAttribute('data-kg'));
  expect(kg).toBeGreaterThan(1500);
  expect(kg).toBeLessThan(2500);
  await expect(page.getByTestId('designer-ballast-label-B1')).toHaveText(/^G min = [\d\s ]+ kg$/);
  // taken as its weight it holds; less does not
  await page.getByTestId('designer-ballast-take-B1').click();
  await expect(page.getByTestId('designer-ballast-kg-B1')).toHaveValue(String(kg));
  await expect(res).toHaveAttribute('data-stability', 'ballast');
  await expect(page.getByTestId('simple-gmin')).toHaveCount(0);
  await page.getByTestId('designer-ballast-kg-B1').fill(String(kg - 200));
  await page.getByTestId('designer-ballast-kg-B1').blur();
  await expect(res).toHaveAttribute('data-stability', 'fails');
  // what it leaves out is said; the choice is kept
  await expect(page.getByTestId('simple-limits')).toContainText('ветер');
  await page.reload();
  await page.getByTestId('mode-designer').click();
  await expect(page.getByTestId('designer-method')).toHaveAttribute('data-method', 'simple');
  await expect(page.getByTestId('simple-result')).toBeVisible();
  // back to the frame analysis
  await page.getByTestId('designer-method-frame').click();
  await expect(page.getByTestId('simple-result')).toHaveCount(0);
  await expect(page.getByTestId('designer-run')).toBeVisible();
  await expect(page.getByTestId('help-designer-method')).toBeVisible();
});

test('designer: the analysis shows where ballast holds the section and puts it on a button — in both methods', async ({ page }) => {
  test.setTimeout(120_000);
  // a bay of 2.0 m with a bracket of 1.5 m on a UBK-2 (class 5 on it), indoors, no anchors: it overturns
  const design = {"name":"","parts":[{"article":"100411","x":0,"z":0,"ext":0.2,"id":"D1"},{"article":"100014","x":0,"z":0.2,"id":"D2"},{"article":"132234","x":0,"z":0.44,"id":"D3"},{"article":"132234","x":0,"z":2.44,"id":"D4"},{"article":"100411","x":2,"z":0,"ext":0.2,"id":"D5"},{"article":"100014","x":2,"z":0.2,"id":"D6"},{"article":"132234","x":2,"z":0.44,"id":"D7"},{"article":"132234","x":2,"z":2.44,"id":"D8"},{"article":"137025","x":0,"z":0.32,"id":"D9"},{"article":"137025","x":0,"z":2.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":false,"cls":3},"id":"D10"},{"article":"137025","x":0,"z":4.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":true,"cls":3},"id":"D11"},{"id":"R1","article":"132239","x":3.5,"z":1.94},{"article":"137020","x":2,"z":2.32,"id":"D13"},{"article":"137020","x":2,"z":4.32,"deck":{"width":2.5,"width2":3,"sides":2,"work":true,"cls":5},"id":"D14"},{"id":"G1","article":"133436","x":3.5,"z":2.32,"dir":-1}],"anchors":[],"ballast":[],"loads":[],"settings":{"loadClass":3,"g":300,"field":2.5,"outdoor":false,"qMax":0,"secured":true}};
  await page.addInitScript((d) => localStorage.setItem('balken.designer', d), JSON.stringify(design));
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  // the frame analysis: the supports lift — the ballast is searched beside them
  await page.getByTestId('designer-run').click();
  const plan = page.getByTestId('designer-ballast-plan');
  await expect(plan).toBeVisible({ timeout: 90_000 });
  const item = page.getByTestId('designer-ballast-plan-item').first();
  const kg = Number(await item.getAttribute('data-kg'));
  expect(kg).toBeGreaterThan(0);
  await expect(page.getByTestId('designer-ballast-suggest-0')).toBeVisible();
  // put: the ballast is in the section with its weight; calculated again it holds
  const n = await page.getByTestId('designer-ballast-plan-item').count();
  await page.getByTestId('designer-ballast-plan-apply').click();
  await expect(page.getByTestId('designer-ballast-label-B1')).toHaveText(/^G = [\d\s\u00a0\u202f]+ kg$/);
  expect(Number((await page.getByTestId('designer-ballast-label-B1').textContent())!.replace(/\D/g, ''))).toBe(kg);
  await expect(page.locator('[data-testid^="designer-ballast-label-B"]')).toHaveCount(n);
  await expect(plan).toHaveCount(0);
  await page.getByTestId('designer-run').click();
  await expect(page.getByTestId('designer-run')).toBeEnabled({ timeout: 90_000 });
  await expect(page.getByTestId('scaffold-verdict')).toHaveAttribute('data-stale', '0');
  await expect(plan).toHaveCount(0);
  // the simple check with that ballast: it stands, nothing more to put
  await page.getByTestId('designer-method-simple').click();
  await expect(page.getByTestId('simple-result')).not.toHaveAttribute('data-stability', 'fails');
});

test('designer: a series added to the catalogue later stays in it after a restart (ULS Flex)', async ({ page }) => {
  // as saved by the version before: the choice without ULS Flex, its marker "shown once" already set
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('balken.designer.families.gen2', '1');
    localStorage.setItem('balken.designer.families', JSON.stringify(['UVR-2', 'UVH-2', 'UVB 25/50', 'UJB', 'UH-2', 'UHV-2', 'UCM', 'UBK-2', 'UBL-2', 'tube', 'spigot', 'UEV']));
    localStorage.setItem('balken.designer.families.ULS Flex', '1');
  });
  await page.goto('/');
  await page.getByTestId('mode-designer').click();
  const flex = page.getByTestId('designer-cat-124795');
  await page.getByTestId('designer-search').fill('Flex');
  await expect(flex).toBeVisible();
  // after a restart it is still there
  await page.reload();
  await page.getByTestId('mode-designer').click();
  await page.getByTestId('designer-search').fill('Flex');
  await expect(flex).toBeVisible();
  // unticked by the user it stays hidden
  await page.getByTestId('designer-families-toggle').click();
  await page.getByTestId('designer-family-ULS Flex').uncheck();
  await expect(flex).toHaveCount(0);
  await page.reload();
  await page.getByTestId('mode-designer').click();
  await page.getByTestId('designer-search').fill('Flex');
  await expect(flex).toHaveCount(0);
});

