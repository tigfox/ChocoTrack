// Click-through tests against a logged-in Chrome (see e2e/README.md). They restore every setting they change.
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { chromium } from 'playwright-core';

const CDP = process.env.CDP_URL ?? 'http://127.0.0.1:9222';
// APP_HANDLE is the app's slug in the admin URL: chocotrack-production for the deployed app, chocotrack for `shopify app dev`.
const BASE = `https://admin.shopify.com/store/${process.env.LIVE_STORE_HANDLE ?? 'creeklakeconfections'}/apps/${process.env.APP_HANDLE ?? 'chocotrack'}/app`;
let browser;
let page;
// Browser errors seen during the run (uncaught exceptions and console errors, from every frame), tagged with the test running.
const browserErrors = [];
let currentTest = '(setup)';

const app = () => page.frames().find((f) => f !== page.mainFrame());
const open = async (path) => {
  await page.bringToFront();
  await page.goto(`${BASE}/${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('iframe'), null, { timeout: 30_000 });
  await app().waitForSelector('s-page', { state: 'attached', timeout: 30_000 });
  // The server-rendered HTML appears before React attaches its handlers; events sent too early are lost.
  await page.waitForTimeout(3_000);
};
const text = () => app().locator('body').innerText();
before(async () => {
  browser = await chromium.connectOverCDP(CDP);
  page = await browser.contexts()[0].newPage();
  page.on('pageerror', (e) => browserErrors.push({ test: currentTest, kind: 'uncaught', text: `${e.name}: ${e.message}`.slice(0, 220) }));
  page.on('console', (m) => m.type() === 'error' && browserErrors.push({ test: currentTest, kind: 'console', text: m.text().slice(0, 220) }));
});
beforeEach((t) => {
  currentTest = t.name;
});
after(async () => {
  // Network noise is reported only: the Shopify admin tries an old `shopify app dev` tunnel on every page, and the
  // tests that cut the network on purpose are the exception. A JavaScript error in the app fails the run.
  const grouped = Map.groupBy(browserErrors, (e) => `${e.kind}: ${e.text}`);
  console.log(`\nBrowser errors during the run: ${browserErrors.length} (${grouped.size} distinct)`);
  for (const [text, list] of grouped) console.log(`  x${list.length} ${text}\n      in: ${[...new Set(list.map((e) => e.test))].join(' | ')}`);
  await page?.close();
  await browser?.close();
  const scriptErrors = browserErrors.filter((e) => e.kind === 'uncaught' || /\b(TypeError|ReferenceError|RangeError)\b/.test(e.text));
  assert.deepEqual(scriptErrors, [], `JavaScript errors in the browser:\n${scriptErrors.map((e) => `  ${e.text} (in: ${e.test})`).join('\n')}`);
});

const setValue = (locator, value) =>
  locator.evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
const crashed = async () => /Application Error/.test(await text());

describe('Navigation', () => {
  it('offers only Inventory and Settings, and the removed sampler pages are gone', async () => {
    await open('inventory');
    const links = await app().evaluate(() => [...document.querySelectorAll('s-app-nav s-link')].map((l) => l.getAttribute('href')));
    assert.deepEqual(links, ['/app/inventory', '/app/settings']);
    await open('settings');
    assert.doesNotMatch(await text(), /Sampler Kits|Create a new kit|Use an existing product as a kit/);
  });
});

describe('Settings: Pack Size', () => {
  const openCard = () => app().locator('summary', { hasText: 'Pack Size' }).evaluate((el) => (el.parentElement.open = true));
  const groupCount = () => app().locator('s-number-field[label^="Pack size, group"]').count();
  const click = (label, which = 'first') => app().locator('s-button', { hasText: label })[which]().evaluate((el) => el.click());
  const saved = () => app().waitForFunction(() => /Saved pack sizes/.test(document.body.innerText), null, { timeout: 30_000 });

  it('adds a group with a mini flavor, saves it, and shows it by name after a reload', async () => {
    await open('settings');
    await openCard();
    assert.match(await text(), /Pack Size/);
    assert.doesNotMatch(await text(), /Send in multiples of/);
    const before = await groupCount();
    try {
      await click('Add a pack size group');
      await setValue(app().locator(`s-number-field[label="Pack size, group ${before + 1}"]`), '100');
      await click('Add products', 'last');
      await page.waitForTimeout(1_000);
      await setValue(app().locator('#pack-group-picker s-search-field'), 'MIN-BOL-RAR');
      await app().waitForSelector('#pack-group-picker [data-testid="pick-MIN-BOL-RAR"]', { state: 'attached', timeout: 30_000 });
      await app().locator('#pack-group-picker [data-testid="pick-MIN-BOL-RAR"] s-button').first().evaluate((el) => el.click());
      await app().locator('#pack-group-picker s-button', { hasText: 'Done' }).first().evaluate((el) => el.click());
      await page.waitForTimeout(500);
      assert.match(await text(), /Bolivia 72%/);
      await click('Save pack sizes');
      await saved();

      await open('settings');
      await openCard();
      assert.equal(await groupCount(), before + 1, 'the group is still there after a reload');
      assert.match(await text(), /Bolivia 72%/, 'the saved variant is shown by name');
      assert.equal(await app().locator(`s-number-field[label="Pack size, group ${before + 1}"]`).evaluate((el) => el.value), '100');
    } finally {
      // Put the setting back: remove any group beyond the ones that existed, then save.
      await open('settings');
      await openCard();
      let extra = (await groupCount()) - before;
      while (extra-- > 0) await click('Remove group', 'last');
      if ((await app().locator('s-button', { hasText: 'Save pack sizes' }).first().getAttribute('disabled')) === null) {
        await click('Save pack sizes');
        await saved();
      }
    }
  });
});

describe('Settings: Predictive Inventory', () => {
  const openCard = () => app().locator('summary', { hasText: 'Predictive Inventory' }).evaluate((el) => (el.parentElement.open = true));
  const cover = () => app().locator('s-number-field[label="Lookback (weeks)"]');
  const saveButton = () => app().locator('s-button', { hasText: 'Save Predictive Inventory' }).first();
  const saved = () => app().waitForFunction(() => /Saved Predictive Inventory settings/.test(document.body.innerText), null, { timeout: 30_000 });

  it('sits in the Inventory section, saves a tunable, and shows it again after a reload', async () => {
    await open('settings');
    await openCard();
    assert.match(await text(), /Inventory/);
    const original = await cover().evaluate((el) => el.value);
    const changed = original === '5' ? '6' : '5';
    try {
      await setValue(cover(), changed);
      await page.waitForTimeout(500);
      await saveButton().evaluate((el) => el.click());
      await saved();
      await open('settings');
      await openCard();
      assert.equal(await cover().evaluate((el) => el.value), changed, 'the saved value is still there after a reload');
    } finally {
      // Put the setting back.
      await open('settings');
      await openCard();
      if ((await cover().evaluate((el) => el.value)) !== original) {
        await setValue(cover(), original);
        await page.waitForTimeout(500);
        await saveButton().evaluate((el) => el.click());
        await saved();
      }
    }
  });
});

describe('Inventory page is for looking', () => {
  it('has no Add products, Edit targets, Untracked switch or target fields, and keeps search and the location choices', async () => {
    await open('inventory');
    const t = await text();
    for (const word of ['Add products', 'Edit targets', 'Done editing', 'Show untracked', 'Show variants without targets']) assert.doesNotMatch(t, new RegExp(word));
    assert.equal(await app().locator('s-checkbox[label="Untracked"]').count(), 0);
    assert.equal(await app().locator('s-number-field[label$="minimum"]').count(), 0);
    assert.ok(await app().locator('s-search-field').count(), 'the search is still there');
    assert.match(await text(), /Locations/);
  });
});

describe('Settings: Tracked products', () => {
  const openCard = () => app().locator('summary', { hasText: 'Tracked products' }).evaluate((el) => (el.parentElement.open = true));
  const trackButtons = () =>
    app().evaluate(() => [...document.querySelectorAll('#add-products-modal s-button')].filter((b) => /^(Track|Stop tracking)$/.test(b.textContent.trim())).length);

  it('lists products from every category by title, and Show more reaches the rest', async () => {
    await open('settings');
    await openCard();
    // The card reads its products when opened and shows its button after that; Pack Size has an Add products button of its own, so name the card.
    await app().locator('details', { has: app().locator('summary', { hasText: 'Tracked products' }) }).locator('s-button', { hasText: 'Add products' }).evaluate((el) => el.click(), null, { timeout: 30_000 });
    await app().waitForFunction(() => /100% Cacao/.test(document.querySelector('#add-products-modal')?.textContent ?? ''), null, { timeout: 30_000 });
    const first = await trackButtons();
    assert.equal(first, 50, 'starts at 50 results');
    const modalText = await app().locator('#add-products-modal').evaluate((el) => el.textContent);
    assert.doesNotMatch(modalText, /Mini Bars - /, 'sorted by title, so the mini categories are not crowding the top');
    await app().locator('#add-products-modal s-button', { hasText: 'Show more' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => document.querySelectorAll('#add-products-modal s-button').length > 52, null, { timeout: 30_000 });
    assert.ok((await trackButtons()) > first, 'Show more adds products');
  });

  it('does not read the tracked products until the card is opened', async () => {
    const reads = [];
    // The body is not always visible to Playwright, and loading Settings sends no other write to this endpoint, so count its POSTs.
    const onRequest = (r) => r.method() === 'POST' && /\/app\/api\/inventory/.test(r.url()) && reads.push(r.url());
    page.on('request', onRequest);
    try {
      await open('settings');
      await page.waitForTimeout(1_500);
      assert.equal(await app().locator('s-number-field[label$="minimum"]').count(), 0, 'no target fields yet');
      assert.equal(reads.length, 0, 'the page load did not ask for the tracked products');
      await openCard();
      await app().locator('s-number-field[label$="minimum"]').first().waitFor({ state: 'attached', timeout: 30_000 });
      assert.equal(reads.length, 1, 'opening the card asked once');
    } finally {
      page.off('request', onRequest);
    }
  });

  it('edits targets in place, with an Untracked switch on every variant', async () => {
    await open('settings');
    await openCard();
    await app().locator('s-number-field[label$="minimum"]').first().waitFor({ state: 'attached', timeout: 20_000 });
    assert.match(await text(), /Each row saves on its own/);
    assert.ok((await app().locator('s-checkbox[label="Untracked"]').count()) > 0, 'there is a variant to switch off');
    assert.ok((await app().locator('s-button', { hasText: /^Save$/ }).count()) > 0, 'each row has its own Save');
  });
});

describe('Settings: untracked variants', () => {
  // Needs at least one tracked product. Switches one variant off and back on, so nothing is left changed.
  const openCard = () => app().locator('summary', { hasText: 'Tracked products' }).evaluate((el) => (el.parentElement.open = true));
  const boxes = () => app().locator('s-checkbox[label="Untracked"]');
  const flip = (checked) =>
    app().evaluate((on) => {
      const box = [...document.querySelectorAll('s-checkbox[label="Untracked"]')].find((c) => c.checked !== on);
      box.checked = on;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }, checked);
  const checkedCount = () => app().evaluate(() => [...document.querySelectorAll('s-checkbox[label="Untracked"]')].filter((c) => c.checked).length);

  it('switching a variant off keeps it on this page, dimmed, and it can be switched back on', async () => {
    await open('settings');
    await openCard();
    await boxes().first().waitFor({ state: 'attached', timeout: 20_000 });
    const before = await checkedCount();
    try {
      await flip(true);
      await app().waitForFunction((n) => [...document.querySelectorAll('s-checkbox[label="Untracked"]')].filter((c) => c.checked).length === n + 1, before, { timeout: 20_000 });
      await flip(false);
      await app().waitForFunction((n) => [...document.querySelectorAll('s-checkbox[label="Untracked"]')].filter((c) => c.checked).length === n, before, { timeout: 20_000 });
    } finally {
      // Whatever happened, leave nothing switched off that was not before.
      await open('settings');
      await openCard();
      await page.waitForTimeout(1_000);
      while ((await checkedCount()) > before) {
        await flip(false);
        await page.waitForTimeout(1_500);
      }
    }
  });
});

describe('Inventory: setup guide', () => {
  // Restarts the guide from Settings, checks that nothing alerts, finishes the guide, checks that alerts return, and closes
  // the guide. Needs tracked products with targets and at least one low cell (the dev store has them). It always ends with
  // alerts on and the guide closed, which is how an install that predates the guide behaves.
  const click = (locator) => locator.first().evaluate((el) => el.click());
  const guide = () => app().locator('s-section[heading="Setup guide"]');
  const navLabel = () => app().locator('s-app-nav s-link[href="/app/inventory"]').first().evaluate((el) => el.textContent.trim());
  const waitFor = (fn, arg, timeout = 30_000) => app().waitForFunction(fn, arg, { timeout });
  const lowBanners = () => app().evaluate(() => [...document.querySelectorAll('s-banner')].filter((b) => /below the minimum/.test(b.getAttribute('heading') ?? '')).length);
  const lowBadges = () => app().evaluate(() => [...document.querySelectorAll('s-badge')].filter((b) => /^Low/.test(b.textContent.trim())).length);
  const hasButton = (label) => app().evaluate((l) => [...document.querySelectorAll('s-button')].some((b) => b.textContent.trim() === l), label);
  const hasButtonStarting = (prefix) => app().evaluate((p) => [...document.querySelectorAll('s-button')].some((b) => b.textContent.trim().startsWith(p)), prefix);
  const progress = () => app().evaluate(() => /(\d) of 4 steps completed/.exec(document.querySelector('s-section[heading="Setup guide"]')?.textContent ?? '')?.[1]);
  const restart = async () => {
    await open('settings');
    await app().locator('summary', { hasText: 'Setup guide and reset' }).evaluate((el) => (el.parentElement.open = true));
    await click(app().locator('s-button', { hasText: 'Pause alerts and restart setup' }));
    await click(app().locator('s-button', { hasText: 'Pause alerts now' }));
    await waitFor(() => /Setup restarted/.test(document.body.innerText));
  };
  // Leaves alerts on with the guide closed, whatever state a failed run left behind.
  const restore = async () => {
    await open('inventory');
    await page.waitForTimeout(1_000);
    if (await guide().count()) {
      if (!(await hasButton('Dismiss guide')) && !(await app().locator('s-button[accessibilitylabel="Dismiss guide"]').count())) {
        if (!(await hasButton('Turn on alerts'))) await click(app().locator('s-button[accessibilitylabel="Toggle Turn on alerts details"]'));
        await click(app().locator('s-button', { hasText: /^Turn on alerts$/ }));
        await waitFor(() => document.querySelector('s-button[accessibilitylabel="Dismiss guide"]'));
      }
      await click(app().locator('s-button[accessibilitylabel="Dismiss guide"]'));
      await waitFor(() => !document.querySelector('s-section[heading="Setup guide"]'));
    }
  };

  it('restarting pauses every alert; finishing the guide brings them back; the guide can be closed', async () => {
    try {
      await restart();
      await open('inventory');
      await guide().waitFor({ state: 'attached', timeout: 30_000 });

      // The guide follows Shopify's pattern and ticks steps from the data.
      assert.match(await guide().innerText(), /of 4 steps completed/);
      assert.equal(await guide().locator('s-checkbox').count(), 4);
      assert.equal(await app().locator('s-button[accessibilitylabel="Dismiss guide"]').count(), 0, 'no X while alerts are off');
      assert.ok(Number(await progress()) >= 2, 'products and targets are already done in this store');

      // Nothing alerts while setup is unfinished.
      await waitFor(() => /\(setup\)/.test(document.querySelector('s-app-nav s-link[href="/app/inventory"]')?.textContent ?? ''));
      assert.equal(await navLabel(), 'Inventory (setup)');
      assert.equal(await lowBanners(), 0, 'no low banner');
      assert.equal(await lowBadges(), 0, 'no low badges');
      assert.equal(await hasButtonStarting('Suggest transfers'), false, 'no Suggest transfers');
      assert.equal(await app().locator('s-checkbox[label="Low only"]').count(), 0, 'no low filter');
      assert.ok((await app().locator('table').count()) > 0, 'the table is still there');

      // Skip the optional step when it is open, then turn alerts on.
      if (await hasButton('Skip')) {
        const before = Number(await progress());
        await click(app().locator('s-button', { hasText: /^Skip$/ }));
        await waitFor((n) => document.querySelector('s-section[heading="Setup guide"]')?.textContent.includes(`${n + 1} of 4`), before);
      }
      if (!(await hasButton('Turn on alerts'))) await click(app().locator('s-button[accessibilitylabel="Toggle Turn on alerts details"]'));
      assert.match(await guide().innerText(), /variants? (is|are) watched/);
      await click(app().locator('s-button', { hasText: /^Turn on alerts$/ }));
      await waitFor(() => document.querySelector('s-button[accessibilitylabel="Dismiss guide"]'));
      assert.match(await guide().innerText(), /4 of 4 steps completed/);

      // Alerts are back, and the sidebar looks again without a page change.
      await waitFor(() => [...document.querySelectorAll('s-banner')].some((b) => /below the minimum/.test(b.getAttribute('heading') ?? '')));
      assert.ok((await lowBadges()) > 0, 'low badges are back');
      assert.equal(await hasButtonStarting('Suggest transfers'), true, 'Suggest transfers is back');
      await waitFor(() => /^Inventory \(\d+\)$/.test(document.querySelector('s-app-nav s-link[href="/app/inventory"]')?.textContent.trim() ?? ''));

      // Close the guide; it stays closed after a reload.
      await click(app().locator('s-button[accessibilitylabel="Dismiss guide"]'));
      await waitFor(() => !document.querySelector('s-section[heading="Setup guide"]'));
      await open('inventory');
      await page.waitForTimeout(1_000);
      assert.equal(await guide().count(), 0, 'the guide stays closed');
      assert.equal(await crashed(), false);
    } finally {
      await restore();
    }
  });

  it('the server refuses a setup action it does not know, and changes nothing', async () => {
    await open('inventory');
    const bad = await app().evaluate(async () => {
      const res = await fetch('/app/api/inventory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ intent: 'setup', action: 'drop' }) });
      return res.json();
    });
    assert.deepEqual(bad, { ok: false, message: 'Invalid request.' });
  });
});

describe('Settings: reset all settings', () => {
  // Opens the confirmation and cancels. The reset itself clears the dev store's targets, so it is not part of the suite.
  it('asks before resetting, names the consequences, and Cancel changes nothing', async () => {
    await open('inventory');
    const snapshot = async () => ({ tables: await app().locator('table').count(), guides: await app().locator('s-section[heading="Setup guide"]').count() });
    const before = await snapshot();

    await open('settings');
    await app().locator('summary', { hasText: 'Setup guide and reset' }).evaluate((el) => (el.parentElement.open = true));
    const modal = app().locator('s-modal[heading="Reset all settings?"]');
    await modal.waitFor({ state: 'attached', timeout: 20_000 });
    const modalText = await modal.evaluate((el) => el.textContent);
    assert.match(modalText, /tracked products/);
    assert.match(modalText, /minimum and maximum targets/);
    assert.match(modalText, /transfer sources and pack sizes/);
    assert.match(modalText, /not changed/);
    assert.match(modalText, /This action cannot be undone\./);

    // The trigger sits outside the modal (no slot); the primary button inside it is the one that resets.
    await app().locator('s-button:not([slot])', { hasText: /^Reset all settings$/ }).first().evaluate((el) => el.click());
    await page.waitForTimeout(2_500);
    const cancel = modal.locator('s-button[slot="secondary-actions"]', { hasText: 'Cancel' }).first();
    assert.equal(await cancel.isVisible(), true, 'the confirmation is really on screen, not just in the page');
    await cancel.evaluate((el) => el.click());
    await page.waitForTimeout(800);
    assert.doesNotMatch(await text(), /Settings reset\./);

    await open('inventory');
    assert.deepEqual(await snapshot(), before, 'nothing changed after Cancel');
  });
});

describe('Inventory table: pinned header, Product and Total', () => {
  const box = () => app().locator('.inv-scroll');
  // Pixel positions of the pinned cells next to the scrolling box, measured after scrolling it.
  const measure = (top, left) =>
    box().evaluate(
      (el, [t, l]) => {
        el.scrollTop = t;
        el.scrollLeft = l;
        const r = (n) => n.getBoundingClientRect();
        const b = r(el);
        const scrollable = { y: el.scrollHeight > el.clientHeight, x: el.scrollWidth > el.clientWidth };
        const lastRow = [...el.querySelectorAll('tbody tr:not(.inv-group)')].pop();
        return {
          scrollable,
          top: el.scrollTop,
          left: el.scrollLeft,
          headerGap: r(el.querySelector('thead th.inv-total')).top - b.top,
          productGap: r(el.querySelector('tbody th.inv-sticky')).left - b.left,
          totalGap: r(el.querySelector('tbody td.inv-total')).left - b.left,
          productWidth: r(el.querySelector('thead th.inv-sticky')).width,
          totalWidth: r(el.querySelector('thead th.inv-total')).width,
          lastRowVisible: r(lastRow).top < b.bottom,
        };
      },
      [top, left],
    );

  it('keeps the location headers at the top while scrolling down', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    const m = await measure(400, 0);
    assert.ok(m.scrollable.y, 'the table has more rows than fit in its box');
    assert.ok(m.top > 0, 'it really scrolled');
    assert.ok(Math.abs(m.headerGap) <= 1, `header stays at the top of the box (gap ${m.headerGap})`);
  });

  it('keeps Product and Total at the left while scrolling across, with exact widths', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    const m = await measure(0, 300);
    if (!m.scrollable.x) return; // a wide window fits every column: nothing to scroll across
    assert.ok(m.left > 0, 'it really scrolled sideways');
    assert.ok(Math.abs(m.productGap) <= 1, `Product stays at the left edge (gap ${m.productGap})`);
    assert.ok(Math.abs(m.totalGap - m.productWidth) <= 1, `Total sits right after Product (gap ${m.totalGap}, Product ${m.productWidth})`);
    assert.ok(Math.abs(m.productWidth - 220) <= 1 && Math.abs(m.totalWidth - 72) <= 1, `fixed widths hold (${m.productWidth} / ${m.totalWidth})`);
  });

  it('shows a Total that sums every location, and hiding a location does not change it', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    const totals = () => app().locator('tbody td.inv-total').allInnerTexts();
    const before = await totals();
    assert.ok(before.length > 0 && before.every((t) => /^\d+$/.test(t.trim())), `numeric totals (${before.slice(0, 5)})`);
    // Each cell shows its available count first ("-" when the location does not stock it).
    const sumOfCells = await app().locator('tbody tr:not(.inv-group)').first().evaluate((tr) =>
      [...tr.querySelectorAll('td.inv-cell')].reduce((n, td) => n + (Number(td.querySelector('s-text')?.textContent.trim()) || 0), 0),
    );
    const allShown = await app().locator('s-checkbox[label]').evaluateAll((boxes) => boxes.filter((b) => b.hasAttribute('checked') || b.checked).length === boxes.length);
    if (allShown) assert.equal(Number(before[0]), sumOfCells, 'with every location shown, the total is the sum of the cells');
    else assert.ok(Number(before[0]) >= sumOfCells, 'hidden locations still count in the total');
    const checkbox = app().locator('s-checkbox[label="Warehouse"]').first();
    await checkbox.evaluate((el) => el.click());
    await page.waitForTimeout(1_500);
    assert.equal(await app().locator('thead th', { hasText: /^Warehouse$/ }).count(), 0, 'the Warehouse column is gone');
    assert.deepEqual(await totals(), before, 'the totals did not change');
    await checkbox.evaluate((el) => el.click()); // put it back (the choice is remembered per browser)
    await page.waitForTimeout(1_000);
  });

  it('pins the same way in the Settings table', async () => {
    await open('settings');
    await app().locator('summary', { hasText: 'Tracked products' }).evaluate((el) => (el.parentElement.open = true));
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 60_000 });
    const m = await measure(300, 300);
    assert.ok(Math.abs(m.headerGap) <= 1, `header stays at the top (gap ${m.headerGap})`);
    if (m.scrollable.x) assert.ok(Math.abs(m.productGap) <= 1, `Product stays at the left (gap ${m.productGap})`);
  });
});

describe('Inventory: Predict Sales', () => {
  const box = () => app().locator('.inv-scroll');
  const secondary = () => app().locator('s-button[slot="secondary-actions"]');
  it('sits in the top row after Refresh and Suggest transfers, with no estimates yet', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    const labels = await app().locator('s-page > s-button').evaluateAll((els) => els.map((e) => e.textContent.trim().replace(/\s*\(\d+\)$/, '')));
    assert.ok(labels.indexOf('Refresh') >= 0 && labels.indexOf('Predict Sales') === labels.indexOf('Refresh') + 1, `Predict Sales follows Refresh (${labels})`);
    assert.equal(await app().locator('.inv-weekly').count(), 0, 'nothing under Total before it is pressed');
  });

  it('shows a working dialog, then a weekly estimate under every Total, and Refresh clears it', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    await secondary().filter({ hasText: 'Predict Sales' }).first().evaluate((el) => el.click());
    await app().waitForSelector('.inv-weekly', { state: 'attached', timeout: 90_000 });
    const lines = await app().locator('tbody td.inv-total .inv-weekly').allInnerTexts();
    assert.ok(lines.length > 0 && lines.every((t) => /^(≈\d+\/wk|<1\/wk|0\/wk|-)$/.test(t.trim())), `estimate labels (${lines.slice(0, 5)})`);
    // The count is still first in the cell and the pinned layout is intact.
    const m = await box().evaluate((el) => ({ w: el.querySelector('thead th.inv-total').getBoundingClientRect().width, fits: el.querySelector('td.inv-total').scrollWidth <= el.querySelector('td.inv-total').clientWidth + 1 }));
    assert.ok(Math.abs(m.w - 72) <= 1 && m.fits, `Total stays 72px and the line fits (${JSON.stringify(m)})`);
    await secondary().filter({ hasText: 'Refresh' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => document.querySelectorAll('.inv-weekly').length === 0, null, { timeout: 30_000 });
    assert.equal(await app().locator('.inv-weekly').count(), 0, 'Refresh clears the estimates');
  });

  it('shows each location\'s weekly figure to the right of its count, in the same small light text as Total', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    await secondary().filter({ hasText: 'Predict Sales' }).first().evaluate((el) => el.click());
    await app().waitForSelector('td.inv-cell .inv-weekly', { state: 'attached', timeout: 90_000 });
    const cells = await app().locator('tbody td.inv-cell .inv-count-row').evaluateAll((rows) =>
      rows.map((row) => {
        // s-text has no box of its own, so measure its text.
        const range = document.createRange();
        range.selectNodeContents(row.firstElementChild);
        const count = range.getBoundingClientRect();
        const weekly = row.querySelector('.inv-weekly');
        const w = weekly.getBoundingClientRect();
        const style = getComputedStyle(weekly);
        const total = document.querySelector('td.inv-total .inv-weekly');
        if (!total) throw new Error('no weekly line under Total to compare with');
        const ts = getComputedStyle(total);
        return {
          label: weekly.textContent.trim(),
          geometry: { count: [count.left, count.right, count.top, count.bottom].map(Math.round), weekly: [w.left, w.right, w.top, w.bottom].map(Math.round), display: getComputedStyle(row).display },
          right: w.left >= count.right - 1,
          sameLine: w.top < count.bottom && w.bottom > count.top,
          sameStyle: style.fontSize === ts.fontSize && style.color === ts.color,
          small: parseFloat(style.fontSize) < 13,
          fits: row.scrollWidth <= row.clientWidth + 1,
        };
      }),
    );
    assert.ok(cells.length > 0, 'location cells show a weekly figure');
    assert.ok(cells.every((c) => /^(≈\d+\/wk|<1\/wk|0\/wk|-)$/.test(c.label)), `labels (${cells.slice(0, 5).map((c) => c.label)})`);
    assert.ok(cells.every((c) => c.right && c.sameLine), `the figure is to the right of the count, on the same line (${JSON.stringify(cells.find((c) => !(c.right && c.sameLine)))})`);
    assert.ok(cells.every((c) => c.sameStyle && c.small), 'same size and color as the line under Total, and smaller than the count');
    assert.ok(cells.every((c) => c.fits), 'nothing clips inside a cell');
    // Total is untouched: still 72px wide with its own line.
    const total = await box().evaluate((el) => el.querySelector('thead th.inv-total').getBoundingClientRect().width);
    assert.ok(Math.abs(total - 72) <= 1, `Total stays 72px (${total})`);
  });

  it('removes a hidden location\'s figures with its column, and leaves Total alone', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    await secondary().filter({ hasText: 'Predict Sales' }).first().evaluate((el) => el.click());
    await app().waitForSelector('td.inv-cell .inv-weekly', { state: 'attached', timeout: 90_000 });
    const columns = () => app().locator('thead th[scope="col"]').count();
    const figures = () => app().locator('tbody td.inv-cell .inv-weekly').count();
    const totals = () => app().locator('tbody td.inv-total .inv-weekly').allInnerTexts();
    const [cols, figs, tot] = [await columns(), await figures(), await totals()];
    const names = await app().locator('thead th[scope="col"]').allInnerTexts();
    const hide = names.map((n) => n.trim()).filter((n) => !['Product', 'Total'].includes(n))[0];
    const checkbox = app().locator(`s-checkbox[label="${hide}"]`).first(); // the first location column, whatever it is called
    await checkbox.evaluate((el) => el.click());
    await page.waitForTimeout(1_500);
    assert.equal(await columns(), cols - 1, 'the column is hidden');
    assert.ok((await figures()) < figs, 'its figures go with it');
    assert.deepEqual(await totals(), tot, 'Total does not change');
    await checkbox.evaluate((el) => el.click());
    await page.waitForTimeout(1_000);
    assert.equal(await figures(), figs, 'the figures come back with the column');
  });

  it('does not change when a location is hidden (it counts every location, like Total)', async () => {
    await open('inventory');
    await app().waitForSelector('.inv-scroll', { state: 'attached', timeout: 30_000 });
    await secondary().filter({ hasText: 'Predict Sales' }).first().evaluate((el) => el.click());
    await app().waitForSelector('.inv-weekly', { state: 'attached', timeout: 90_000 });
    const before = await app().locator('tbody td.inv-total .inv-weekly').allInnerTexts();
    const checkbox = app().locator('s-checkbox[label="Warehouse"]').first();
    await checkbox.evaluate((el) => el.click());
    await page.waitForTimeout(1_500);
    assert.deepEqual(await app().locator('tbody td.inv-total .inv-weekly').allInnerTexts(), before);
    await checkbox.evaluate((el) => el.click());
    await page.waitForTimeout(1_000);
  });
});
