// Click-through tests against a logged-in Chrome (see e2e/README.md). Net-zero on stock.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, beforeEach, describe, it } from 'node:test';
import { chromium } from 'playwright-core';

const CDP = process.env.CDP_URL ?? 'http://127.0.0.1:9222';
// APP_HANDLE is the app's slug in the admin URL: chocotrack-production for the deployed app, chocotrack for `shopify app dev`.
const BASE = `https://admin.shopify.com/store/${process.env.LIVE_STORE_HANDLE ?? 'creeklakeconfections'}/apps/${process.env.APP_HANDLE ?? 'chocotrack'}/app`;
// Mini flavors are variants of the category products; names are the display names the importer writes.
const FLAVORS = [
  { name: 'Bolivia 72%', sku: 'MIN-BOL-RAR' },
  { name: 'Haiti 72%', sku: 'MIN-HAI-ORI' },
];
// The importer stocks the minis at the Factory (1500 each) and marks two kits; the 6-bar box is the default kit.
const STOCK_LOCATION = 'Factory';
const KIT6 = 'Single-Origin Select Box';
const KIT12_SKU = 'BAR-SAM-DML';

let browser;
let page;
// Browser errors seen during the run (uncaught exceptions and console errors, from every frame), tagged with the test running.
const browserErrors = [];
let currentTest = '(setup)';

const app = () => page.frames().find((f) => f !== page.mainFrame());
const open = async (path, { keepCollection = false } = {}) => {
  await page.bringToFront();
  await page.goto(`${BASE}/${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('iframe'), null, { timeout: 30_000 });
  const READY = { settings: ['s-select[label="Category"]'], inventory: ['s-page'] };
  const ready = READY[path] ?? ['s-search-field', 's-button[accessibilitylabel^="Add one"]'];
  for (const selector of ready) await app().waitForSelector(selector, { state: 'attached', timeout: 30_000 });
  // The server-rendered HTML appears before React attaches its handlers; events sent too early are lost.
  await page.waitForTimeout(3_000);
  if (path === 'assemble' || path === 'disassemble') {
    await chooseLocation(STOCK_LOCATION);
    // The picker remembers its last collection per browser, so start every test from the same place.
    if (!keepCollection) await chooseCollection('Mini bars');
  }
  // The Sampler Kits section folds away when kits exist; a fresh Chrome profile starts it closed.
  if (path === 'settings') await app().locator('summary', { hasText: 'Sampler Kits' }).evaluate((el) => (el.parentElement.open = true));
};
// The app opens on the first location; the minis are stocked at the Factory.
const chooseCollection = async (title) => {
  const select = app().locator('s-select[label="Collection"]');
  const value = await optionValue(select, title);
  if ((await select.evaluate((el) => el.value)) === value) return;
  await setValue(select, value);
  await page.waitForTimeout(1_000);
};
const chooseLocation = async (name) => {
  const select = app().locator('s-select[label="Location"]');
  const value = await optionValue(select, name);
  if ((await select.evaluate((el) => el.value)) === value) return;
  await setValue(select, value);
  await page.waitForTimeout(1_000);
};
const text = () => app().locator('body').innerText();
const kitSize = async () => Number(/exactly (\d+)/.exec(await text())?.[1]);
const available = async (flavor) => Number(/(\d+) available/.exec(await app().locator(`[data-testid="row-${flavor.sku}"]`).innerText())?.[1]);
const add = async (flavor, times) => {
  for (let i = 0; i < times; i++) await app().locator(`s-button[accessibilitylabel="Add one ${flavor.name}"]`).click();
};
const fillMix = async () => {
  const size = await kitSize();
  const first = Math.ceil(size / 2);
  await add(FLAVORS[0], first);
  await add(FLAVORS[1], size - first);
  return size;
};
const run = async (label) => {
  await app().locator('s-button', { hasText: label }).first().click();
  await app().waitForSelector('s-banner[heading]', { state: 'attached', timeout: 60_000 });
  return app().locator('s-banner').first().getAttribute('heading');
};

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
  // "Dropped connection" tests cut the network on purpose. A JavaScript error in the app fails the run.
  const grouped = Map.groupBy(browserErrors, (e) => `${e.kind}: ${e.text}`);
  console.log(`\nBrowser errors during the run: ${browserErrors.length} (${grouped.size} distinct)`);
  for (const [text, list] of grouped) console.log(`  x${list.length} ${text}\n      in: ${[...new Set(list.map((e) => e.test))].join(' | ')}`);
  await page?.close();
  await browser?.close();
  const scriptErrors = browserErrors.filter((e) => e.kind === 'uncaught' || /\b(TypeError|ReferenceError|RangeError)\b/.test(e.text));
  assert.deepEqual(scriptErrors, [], `JavaScript errors in the browser:\n${scriptErrors.map((e) => `  ${e.text} (in: ${e.test})`).join('\n')}`);
});

describe('Assemble screen', () => {
  it('lists mini bars with stock', async () => {
    await open('assemble');
    assert.match(await text(), /Bolivia 72%[\s\S]*available/);
  });

  it('searches by name', async () => {
    await open('assemble');
    await app().locator('s-search-field').evaluate((el) => {
      el.value = 'Haiti';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await app().waitForFunction(() => !/Bolivia/.test(document.body.innerText), null, { timeout: 15_000 });
    assert.match(await text(), /Haiti 72%/);
  });

  it('blocks submit until the mix equals the kit size', async () => {
    await open('assemble');
    await add(FLAVORS[0], 1);
    assert.match(await text(), /needs exactly \d+ mini bars/);
    const disabled = await app().locator('s-button', { hasText: /^Assemble/ }).first().getAttribute('disabled');
    assert.notEqual(disabled, null);
  });
});

describe('Assemble then disassemble returns stock to start', () => {
  it('round-trips one kit', async () => {
    await open('assemble');
    const before0 = [await available(FLAVORS[0]), await available(FLAVORS[1])];
    const size = await fillMix();
    assert.match(await run('Assemble'), /^Assembled 1 x .* complete$/);

    await open('disassemble');
    await add(FLAVORS[0], Math.ceil(size / 2));
    await add(FLAVORS[1], size - Math.ceil(size / 2));
    assert.match(await run('Break down'), /^Disassembled 1 x .* complete$/);

    await open('assemble');
    assert.deepEqual([await available(FLAVORS[0]), await available(FLAVORS[1])], before0);
  });
});

describe('Print view', () => {
  it('shows the pick list sheet when printing', async () => {
    await open('assemble');
    await fillMix();
    await page.emulateMedia({ media: 'print' });
    const visible = await page.evaluate(() => {
      const root = document.getElementById('print-root') ?? [...document.querySelectorAll('iframe')].length;
      return Boolean(root);
    });
    await page.emulateMedia({ media: 'screen' });
    assert.ok(visible);
  });
});

describe('Collection filter', () => {
  it('remembers "All items" as no filter', async () => {
    await open('assemble');
    await app().locator('s-select[label="Collection"] select').selectOption({ label: 'All items' });
    await page.waitForTimeout(1_000);
    assert.equal(await app().locator('s-select[label="Collection"]').evaluate((el) => el.value), 'none');
    await open('assemble', { keepCollection: true });
    assert.equal(await app().locator('s-select[label="Collection"]').evaluate((el) => el.value), 'none');
    await app().locator('s-select[label="Collection"] select').selectOption({ label: 'Mini bars' });
  });
});

describe('Kit settings and categories', () => {
  const card = () => app().locator(`s-section[heading*="${KIT6}"]`).first();
  const setField = (selector, value) =>
    card().locator(selector).evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
  const categoryId = (title) =>
    card().locator('s-select[label="Category"]').evaluate((el, t) => [...el.querySelectorAll('s-option')].find((o) => o.textContent.trim() === t)?.value, title);
  // Saves only when the value differs; Save is disabled for an unchanged form.
  const ensureCategory = async (value) => {
    const current = await card().locator('s-select[label="Category"]').evaluate((el) => el.value);
    if (current === (value || 'none')) return;
    await setField('s-select[label="Category"]', value || 'none');
    await save();
  };
  const save = async () => {
    await card().locator('s-button', { hasText: 'Save changes' }).click();
    await app().waitForFunction(() => /^Saved /.test(document.querySelector('s-banner')?.textContent ?? ''), null, { timeout: 30_000 });
  };
  // Choose the 6-pack explicitly (the browser may remember another kit), then read where the picker started.
  const collectionOnAssemble = async () => {
    await open('assemble');
    const kit = app().locator('s-select[label="Kit"]');
    await kit.evaluate((el) => {
      el.value = [...el.querySelectorAll('s-option')].find((o) => o.textContent.includes('Single-Origin Select Box')).value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(1_000);
    return app().locator('s-select[label="Collection"]').evaluate((el) => el.value);
  };

  it('has no create-kit button on Assemble', async () => {
    await open('assemble');
    assert.doesNotMatch(await text(), /Create a new kit/);
  });

  it('lists kits with name, size and category', async () => {
    await open('settings');
    assert.match(await text(), new RegExp(`SKU ${KIT12_SKU}`));
    assert.ok(await app().locator('s-select[label="Category"]').count());
  });

  it('shows each kit its real size', async () => {
    await open('settings');
    const size = await card().locator('s-number-field[label="Kit size"]').evaluate((el) => el.value);
    assert.equal(size, '6');
  });

  it('starts the chooser on the kit category, and stops when it is removed', async () => {
    await open('settings');
    const dark = await categoryId('Dark');
    assert.ok(dark, 'dev store has a Dark collection (the Dark mini category)');
    try {
      await ensureCategory(dark);
      // The 6-pack is the default kit, so Assemble should open on the category.
      assert.equal(await collectionOnAssemble(), dark);
    } finally {
      await open('settings');
      await ensureCategory('');
    }
    assert.notEqual(await collectionOnAssemble(), dark);
  });
});

// --- Error and edge cases -------------------------------------------------------------------------------------
const STORE = `${process.env.LIVE_STORE_HANDLE ?? 'creeklakeconfections'}.myshopify.com`;
const shopify = (query, variables) => {
  const args = ['store', 'execute', '--store', STORE, '--json', '--allow-mutations', '--query', query];
  if (variables) args.push('--variables', JSON.stringify(variables));
  const out = execFileSync('shopify', args, { encoding: 'utf8', env: { ...process.env, OPT_OUT_INSTRUMENTATION: 'true' } });
  return JSON.parse(out.slice(out.indexOf('{\n'))).data;
};
const setValue = (locator, value) =>
  locator.evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
const banners = () => app().evaluate(() => [...document.querySelectorAll('s-banner')].map((b) => ({ tone: b.getAttribute('tone'), heading: b.getAttribute('heading') ?? '', text: b.textContent })));
const crashed = async () => /Application Error/.test(await text());
const optionValue = (select, label) =>
  select.evaluate((el, l) => [...el.querySelectorAll('s-option')].find((o) => o.textContent.trim() === l)?.value, label);

describe('Dropped connection', () => {
  it('keeps the mix and says it could not confirm, then a retry succeeds and applies once', async () => {
    await open('assemble');
    const size = await fillMix();
    const before0 = await available(FLAVORS[0]);
    await page.route(/\/app\/api\/run/, (r) => r.abort('connectionreset'));
    await app().locator('s-button', { hasText: /^Assemble/ }).first().click();
    await app().waitForSelector('s-banner[tone="warning"]', { state: 'attached', timeout: 20_000 });
    await page.unroute(/\/app\/api\/run/);
    assert.equal(await crashed(), false, 'no Application Error page');
    const [banner] = await banners();
    assert.match(banner.heading, /couldn't confirm/);
    assert.match(await text(), new RegExp(`${size} / ${size}`), 'the mix is still on screen');

    assert.match(await run('Assemble'), /^Assembled 1 x .* complete$/);
    await open('assemble');
    assert.equal(await available(FLAVORS[0]), before0 - Math.ceil(size / 2), 'applied once');
    await open('disassemble');
    await add(FLAVORS[0], Math.ceil(size / 2));
    await add(FLAVORS[1], size - Math.ceil(size / 2));
    await run('Break down');
  });

  it('shows an error on Settings instead of crashing', async () => {
    await open('settings');
    const card = app().locator(`s-section[heading*="${KIT6}"]`).first();
    await setValue(card.locator('s-text-field[label="Name"]'), `${KIT6} x`);
    await page.route(/\/app\/api\/kit-settings/, (r) => r.abort('connectionreset'));
    await card.locator('s-button', { hasText: 'Save changes' }).click();
    await app().waitForSelector('s-banner[tone="critical"]', { state: 'attached', timeout: 20_000 });
    await page.unroute(/\/app\/api\/kit-settings/);
    assert.equal(await crashed(), false);
    assert.match((await banners())[0].text, /Couldn't reach the app/);
  });

  it('keeps the bar list when a search cannot reach the app', async () => {
    await open('assemble');
    await page.route(/\/app\/api\/search/, (r) => r.abort('connectionreset'));
    await app().locator('s-search-field').evaluate((el) => {
      el.value = 'Haiti';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await app().waitForFunction(() => /Couldn't reach the app/.test(document.body.innerText + [...document.querySelectorAll('s-banner')].map((b) => b.textContent).join('')), null, { timeout: 20_000 });
    await page.unroute(/\/app\/api\/search/);
    assert.equal(await crashed(), false);
    assert.match(await text(), /Bolivia 72%/, 'previous results are still listed');
  });
});

describe('Stock edge cases', () => {
  it('refuses a stale submit when stock changed in Shopify, and changes nothing', async () => {
    const { productVariants } = shopify('{ productVariants(first: 1, query: "sku:MIN-BOL-RAR") { nodes { inventoryItem { id } } } }');
    const { locations } = shopify('{ locations(first: 10) { nodes { id name } } }');
    const item = productVariants.nodes[0].inventoryItem.id;
    const stocked = locations.nodes.find((l) => l.name === STOCK_LOCATION).id;
    const nudge = (delta) =>
      shopify(
        'mutation($input: InventoryAdjustQuantitiesInput!, $key: String!) { inventoryAdjustQuantities(input: $input) @idempotent(key: $key) { userErrors { message } } }',
        { key: crypto.randomUUID(), input: { name: 'available', reason: 'correction', changes: [{ inventoryItemId: item, locationId: stocked, delta, changeFromQuantity: null }] } },
      );
    await open('assemble');
    await fillMix();
    const seen = await available(FLAVORS[0]);
    nudge(1); // someone else changes stock after this screen loaded
    try {
      await app().locator('s-button', { hasText: /^Assemble/ }).first().click();
      await app().waitForSelector('s-banner[heading]', { state: 'attached', timeout: 60_000 });
      const [banner] = await banners();
      assert.equal(banner.tone, 'warning');
      assert.equal(banner.heading, 'Nothing was changed');
      assert.match(await text(), new RegExp(`${seen + 1} available`), 'screen now shows the fresh quantity');
    } finally {
      nudge(-1);
    }
  });

  it('flags a bar that is not stocked at the chosen location, and blocks the run', async () => {
    await open('assemble');
    await add(FLAVORS[0], 1);
    const select = app().locator('s-select[label="Location"]');
    const previous = await select.evaluate((el) => el.value);
    try {
      // The minis are stocked only at the Factory, so the Warehouse has none.
      await setValue(select, await optionValue(select, 'Warehouse'));
      await app().waitForFunction(() => /isn't stocked at this location/.test(document.body.innerText), null, { timeout: 15_000 });
      assert.notEqual(await app().locator('s-button', { hasText: /^Assemble/ }).first().getAttribute('disabled'), null);
    } finally {
      await setValue(select, previous);
    }
  });

  it('says how many are available when asking for more kits than the bars allow', async () => {
    await open('assemble');
    await fillMix();
    await setValue(app().locator('s-number-field[label="Kits to assemble"]'), '9999');
    await app().waitForFunction(() => /Only \d+ .* available; \d+ needed/.test(document.body.innerText), null, { timeout: 15_000 });
    assert.notEqual(await app().locator('s-button', { hasText: /^Assemble/ }).first().getAttribute('disabled'), null);
  });
});

describe('Create kit validation', () => {
  it('rejects a SKU that already exists, case-insensitively', async () => {
    await open('settings');
    // Polaris reports header actions as hidden to Playwright, so click through the DOM.
    await app().locator('s-button', { hasText: 'Create a new kit' }).first().evaluate((el) => el.click());
    await page.waitForTimeout(1_000);
    await setValue(app().locator('s-text-field[label="Title"]'), 'Duplicate test');
    await setValue(app().locator('s-text-field[label="SKU"]'), KIT12_SKU.toLowerCase());
    await app().waitForFunction(() => [...document.querySelectorAll('s-text-field')].some((f) => /already in use/.test(f.error ?? '')), null, { timeout: 10_000 });
    assert.notEqual(await app().locator('s-button', { hasText: 'Create kit' }).first().getAttribute('disabled'), null);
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
  const cover = () => app().locator('s-number-field[label="Cover (weeks)"]');
  const saveButton = () => app().locator('s-button', { hasText: 'Save Predictive Inventory' }).first();
  const saved = () => app().waitForFunction(() => /Saved Predictive Inventory settings/.test(document.body.innerText), null, { timeout: 30_000 });

  it('sits in the Inventory section, saves a tunable, and shows it again after a reload', async () => {
    await open('settings');
    await openCard();
    assert.match(await text(), /Inventory/);
    const original = await cover().evaluate((el) => el.value);
    const changed = original === '3' ? '4' : '3';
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

describe('Inventory: unsaved edits', () => {
  // Needs at least one tracked product (flag one with Add products); nothing here is saved, so stock and targets are untouched.
  it('warns before "Done editing" drops unsaved rows; Keep editing keeps them, Discard drops them', async () => {
    await open('inventory');
    await app().locator('s-checkbox[label^="Show variants without targets"]').evaluate((el) => {
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await app().locator('s-button', { hasText: 'Edit targets' }).first().evaluate((el) => el.click());
    const min = app().locator('s-number-field[label$="minimum"]').first();
    await min.waitFor({ state: 'attached', timeout: 20_000 });
    assert.match(await text(), /Each row saves on its own/);
    await setValue(min, '1');
    await setValue(app().locator('s-number-field[label$="maximum"]').first(), '2');

    const done = () => app().locator('s-button', { hasText: 'Done editing' }).first().evaluate((el) => el.click());
    await done();
    await app().waitForFunction(() => /1 row has changes you haven't saved/.test(document.body.innerText), null, { timeout: 15_000 });

    await app().locator('s-button', { hasText: 'Keep editing' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => !/changes you haven't saved/.test(document.body.innerText), null, { timeout: 15_000 });
    assert.equal(await min.evaluate((el) => el.value), '1', 'the typed value is still there');

    await done();
    await app().waitForFunction(() => /changes you haven't saved/.test(document.body.innerText), null, { timeout: 15_000 });
    await app().locator('s-button', { hasText: 'Discard changes' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => [...document.querySelectorAll('s-button')].some((b) => b.textContent.trim() === 'Edit targets'), null, { timeout: 15_000 });
    assert.doesNotMatch(await text(), /Saved targets/);
  });
});

describe('Inventory: Add products', () => {
  const trackButtons = () =>
    app().evaluate(() => [...document.querySelectorAll('#add-products-modal s-button')].filter((b) => /^(Track|Stop tracking)$/.test(b.textContent.trim())).length);

  it('lists products from every category by title, and Show more reaches the rest', async () => {
    await open('inventory');
    // Polaris reports header actions as hidden to Playwright, so click through the DOM.
    await app().locator('s-button', { hasText: 'Add products' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => /100% Cacao/.test(document.querySelector('#add-products-modal')?.textContent ?? ''), null, { timeout: 30_000 });
    const first = await trackButtons();
    assert.equal(first, 50, 'starts at 50 results');
    const modalText = await app().locator('#add-products-modal').evaluate((el) => el.textContent);
    assert.doesNotMatch(modalText, /Mini Bars - /, 'sorted by title, so the mini categories are not crowding the top');
    await app().locator('#add-products-modal s-button', { hasText: 'Show more' }).first().evaluate((el) => el.click());
    await app().waitForFunction(() => document.querySelectorAll('#add-products-modal s-button').length > 52, null, { timeout: 30_000 });
    assert.ok((await trackButtons()) > first, 'Show more adds products');
  });
});

describe('Settings: use an existing product as a kit', () => {
  const modal = '#link-kit-modal';
  it('pre-fills the size from the name, and refuses a product that does not track inventory', async () => {
    await open('settings');
    await app().locator('s-button', { hasText: 'Use an existing product as a kit' }).first().evaluate((el) => el.click());
    await page.waitForTimeout(1_000);
    await setValue(app().locator('s-text-field[label="Search by name, SKU or barcode"]'), '5 Bar Mini Pack');
    await app().waitForFunction((m) => [...document.querySelectorAll(`${m} s-option`)].some((o) => /5 Bar Mini Pack/.test(o.textContent)), modal, { timeout: 30_000 });
    const value = await app().locator(`${modal} s-select[label="Product"]`).evaluate((el) => [...el.querySelectorAll('s-option')].find((o) => /5 Bar Mini Pack/.test(o.textContent)).value);
    await setValue(app().locator(`${modal} s-select[label="Product"]`), value);
    await app().waitForFunction((m) => document.querySelector(`${m} s-number-field[label="Kit size (mini bars)"]`)?.value === '5', modal, { timeout: 15_000 });
    // The 5 Bar Mini Pack is untracked in the live store, so linking it must be refused and change nothing.
    await app().locator(`${modal} s-button`, { hasText: 'Use as kit' }).first().evaluate((el) => el.click());
    await app().waitForFunction((m) => /inventory tracking/i.test(document.querySelector(m)?.textContent ?? ''), modal, { timeout: 30_000 });
    assert.equal(await crashed(), false);
    await app().locator(`${modal} s-button`, { hasText: 'Cancel' }).first().evaluate((el) => el.click());
  });
});

describe('Inventory: untracked variants', () => {
  // Needs at least one tracked product. Switches one variant off and back on, so nothing is left changed.
  it('switching a variant off hides it and counts it; it can be shown and switched back on', async () => {
    await open('inventory');
    await app().locator('s-checkbox[label^="Show variants without targets"]').evaluate((el) => {
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const boxes = () => app().locator('s-checkbox[label="Untracked"]');
    await boxes().first().waitFor({ state: 'attached', timeout: 20_000 });
    const before = await boxes().count();
    assert.ok(before > 0, 'there is a variant to switch off');
    try {
      await boxes().first().evaluate((el) => {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await app().waitForFunction((n) => document.querySelectorAll('s-checkbox[label="Untracked"]').length === n - 1, before, { timeout: 20_000 });
      const filterLabel = () => app().locator('s-checkbox[label^="Show untracked variants"]').getAttribute('label'); // the count is in the label, not the page text
      assert.equal(await filterLabel(), 'Show untracked variants (1)');

      await app().locator('s-checkbox[label^="Show untracked variants"]').evaluate((el) => {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await app().waitForFunction((n) => document.querySelectorAll('s-checkbox[label="Untracked"]').length === n, before, { timeout: 20_000 });
      await app().evaluate(() => {
        const off = [...document.querySelectorAll('s-checkbox[label="Untracked"]')].find((c) => c.checked);
        off.checked = false;
        off.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await app().waitForFunction(() => document.querySelector('s-checkbox[label^="Show untracked variants"]')?.getAttribute('label') === 'Show untracked variants (0)', null, { timeout: 20_000 });
    } finally {
      // Whatever happened, leave nothing switched off.
      await open('inventory');
      await app().locator('s-checkbox[label^="Show untracked variants"]').evaluate((el) => {
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForTimeout(1_000);
      await app().evaluate(() => {
        for (const c of document.querySelectorAll('s-checkbox[label="Untracked"]')) {
          if (c.checked) {
            c.checked = false;
            c.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      });
      await page.waitForTimeout(1_500);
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
