import { parseSimulationInput, parsePredictiveInput, parseFlagInput, parsePackSizesInput, parseResetInput, parseSetupInput, parseSourcesInput, parseUntrackedInput, parseTargetsInput, parseTransferInput } from './inventoryInput';

const P = 'gid://shopify/Product/1';
const V = 'gid://shopify/ProductVariant/2';
const L1 = 'gid://shopify/Location/10';
const L2 = 'gid://shopify/Location/11';

describe('parseFlagInput', () => {
  it('accepts a product id and a boolean', () => {
    expect(parseFlagInput({ productId: P, tracked: true })).toEqual({ ok: true, value: { productId: P, tracked: true } });
    expect(parseFlagInput({ productId: P, tracked: false })).toMatchObject({ ok: true });
  });
  it.each([['not an object', 'x'], ['null', null], ['bad id', { productId: V, tracked: true }], ['no boolean', { productId: P, tracked: 'yes' }]])(
    'rejects %s',
    (_n, raw) => expect(parseFlagInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }),
  );
});

describe('parseTargetsInput', () => {
  const body = { variantId: V, digest: 'dg', targets: { [L1]: { min: 2, max: 9 }, [L2]: null } };
  it('keeps targets, drops nulls, and passes the digest through', () => {
    expect(parseTargetsInput(body)).toEqual({
      ok: true,
      value: { variantId: V, digest: 'dg', targets: { [L1]: { min: 2, max: 9 } } },
    });
  });
  it('accepts a null digest (a variant with no targets yet) and an empty set', () => {
    expect(parseTargetsInput({ ...body, digest: null, targets: {} })).toEqual({ ok: true, value: { variantId: V, digest: null, targets: {} } });
  });
  it.each([
    ['not an object', 'x', 'Invalid request.'],
    ['bad variant id', { ...body, variantId: P }, 'Invalid request.'],
    ['missing digest', { variantId: V, targets: {} }, 'Invalid request.'],
    ['digest too long', { ...body, digest: 'x'.repeat(300) }, 'Invalid request.'],
    ['targets not an object', { ...body, targets: [] }, 'Invalid request.'],
    ['bad location id', { ...body, targets: { nope: { min: 1, max: 2 } } }, 'Invalid request.'],
    ['target not an object', { ...body, targets: { [L1]: 5 } }, 'Invalid request.'],
    ['text numbers', { ...body, targets: { [L1]: { min: '1', max: 2 } } }, 'Invalid request.'],
    ['max below min', { ...body, targets: { [L1]: { min: 5, max: 2 } } }, 'Maximum must be at least the minimum.'],
    ['fraction', { ...body, targets: { [L1]: { min: 1.5, max: 2 } } }, 'Minimum must be a whole number.'],
  ])('rejects %s', (_n, raw, error) => expect(parseTargetsInput(raw)).toEqual({ ok: false, error }));
  it('limits how many locations one request can carry', () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`gid://shopify/Location/${i}`, { min: 1, max: 2 }]));
    expect(parseTargetsInput({ ...body, targets: many })).toEqual({ ok: false, error: 'Invalid request.' });
  });
});

describe('parseSourcesInput', () => {
  it('accepts an ordered list of location ids', () => {
    expect(parseSourcesInput({ sourceIds: [L2, L1] })).toEqual({ ok: true, value: { sourceIds: [L2, L1] } });
    expect(parseSourcesInput({ sourceIds: [] })).toMatchObject({ ok: true });
  });
  it.each([['no list', {}], ['not ids', { sourceIds: ['x'] }], ['duplicates', { sourceIds: [L1, L1] }], ['too many', { sourceIds: Array.from({ length: 30 }, (_, i) => `gid://shopify/Location/${i}`) }]])(
    'rejects %s',
    (_n, raw) => expect(parseSourcesInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }),
  );
});

describe('parsePackSizesInput', () => {
  const V = (n: number) => `gid://shopify/ProductVariant/${n}`;
  const ok = { defaultSize: 1, groups: [{ size: 5, variantIds: [V(1), V(2)] }, { size: 100, variantIds: [V(3)] }] };
  it('accepts a default and groups of variants', () => {
    expect(parsePackSizesInput(ok)).toEqual({ ok: true, value: { packSizes: ok } });
    expect(parsePackSizesInput({ defaultSize: 12, groups: [] })).toEqual({ ok: true, value: { packSizes: { defaultSize: 12, groups: [] } } });
  });
  it('gives the same messages as the screen for bad numbers', () => {
    expect(parsePackSizesInput({ ...ok, defaultSize: 0 })).toEqual({ ok: false, error: 'Enter a whole number from 1 to 1000.' });
    expect(parsePackSizesInput({ defaultSize: 1, groups: [{ size: 2.5, variantIds: [] }] })).toEqual({ ok: false, error: 'Enter a whole number from 1 to 1000.' });
  });
  it('refuses a variant listed in two groups, with a clear message', () => {
    const twice = { defaultSize: 1, groups: [{ size: 5, variantIds: [V(1)] }, { size: 7, variantIds: [V(1)] }] };
    expect(parsePackSizesInput(twice)).toEqual({ ok: false, error: 'A variant can be in only one pack size group.' });
  });
  it.each([
    ['not an object', 'x'],
    ['no default', { groups: [] }],
    ['no groups list', { defaultSize: 1 }],
    ['a group that is not an object', { defaultSize: 1, groups: ['x'] }],
    ['a group without a size', { defaultSize: 1, groups: [{ variantIds: [] }] }],
    ['a group without a list', { defaultSize: 1, groups: [{ size: 5 }] }],
    ['an id that is not a variant', { defaultSize: 1, groups: [{ size: 5, variantIds: ['gid://shopify/Product/1'] }] }],
    ['too many groups', { defaultSize: 1, groups: Array.from({ length: 21 }, () => ({ size: 5, variantIds: [] })) }],
    ['too many variants', { defaultSize: 1, groups: [{ size: 5, variantIds: Array.from({ length: 2001 }, (_, i) => V(i + 1)) }] }],
  ])('rejects %s', (_n, raw) => expect(parsePackSizesInput(raw)).toMatchObject({ ok: false }));
});

describe('parseTransferInput', () => {
  const key = 'abcdef12-3456';
  it('accepts a key alone, or with a route', () => {
    expect(parseTransferInput({ key })).toEqual({ ok: true, value: { key } });
    expect(parseTransferInput({ key, originId: L1, destinationId: L2 })).toEqual({ ok: true, value: { key, originId: L1, destinationId: L2 } });
  });
  it.each([['no key', {}], ['short key', { key: 'abc' }], ['bad origin', { key, originId: 'x' }], ['bad destination', { key, destinationId: P }], ['only one end', { key, originId: L1 }]])(
    'rejects %s',
    (_n, raw) => expect(parseTransferInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }),
  );
});

describe('parseUntrackedInput', () => {
  const variantId = 'gid://shopify/ProductVariant/1';
  it('accepts a variant id and a true or false', () => {
    expect(parseUntrackedInput({ variantId, untracked: true })).toEqual({ ok: true, value: { variantId, untracked: true } });
    expect(parseUntrackedInput({ variantId, untracked: false })).toEqual({ ok: true, value: { variantId, untracked: false } });
  });
  it.each([
    ['not an object', 'x'],
    ['a product id', { variantId: 'gid://shopify/Product/1', untracked: true }],
    ['no variant', { untracked: true }],
    ['a text flag', { variantId, untracked: 'true' }],
    ['no flag', { variantId }],
  ])('rejects %s', (_n, raw) => expect(parseUntrackedInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }));
});

describe('parseSetupInput', () => {
  it.each(['complete', 'restart', 'skipTransfers', 'dismissGuide'])('accepts %s', (action) => {
    expect(parseSetupInput({ intent: 'setup', action })).toEqual({ ok: true, value: { action } });
  });
  it.each([['no action', {}], ['unknown action', { action: 'drop' }], ['not a string', { action: 1 }], ['not an object', 'complete'], ['null', null]])(
    'rejects %s',
    (_n, raw) => expect(parseSetupInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }),
  );
});

describe('parseResetInput', () => {
  it('needs an explicit confirmation', () => {
    expect(parseResetInput({ intent: 'resetSettings', confirm: true })).toEqual({ ok: true, value: {} });
  });
  it.each([['none', {}], ['false', { confirm: false }], ['a string', { confirm: 'true' }], ['not an object', 'x'], ['null', null]])(
    'rejects %s',
    (_n, raw) => expect(parseResetInput(raw)).toEqual({ ok: false, error: 'Invalid request.' }),
  );
});

describe('parsePredictiveInput', () => {
  const body = { enabledLocationIds: [L1, L2], lookbackWeeks: 4, restockDay: 5, safetyFactor: 1.2, minHistoryWeeks: 2 };
  it('accepts valid settings', () => {
    expect(parsePredictiveInput(body)).toEqual({ ok: true, value: { predictive: body } });
    expect(parsePredictiveInput({ ...body, enabledLocationIds: [] })).toMatchObject({ ok: true });
  });
  it('explains an out of range number', () => {
    expect(parsePredictiveInput({ ...body, restockDay: 9 })).toEqual({ ok: false, error: expect.stringContaining('day of the week') });
    expect(parsePredictiveInput({ ...body, lookbackWeeks: 12 })).toEqual({ ok: false, error: expect.stringContaining('Lookback') });
    expect(parsePredictiveInput({ ...body, minHistoryWeeks: 5 })).toEqual({ ok: false, error: expect.stringContaining('Minimum history') });
  });
  it.each([
    ['not an object', 'x'],
    ['locations not a list', { ...body, enabledLocationIds: 'all' }],
    ['a bad location id', { ...body, enabledLocationIds: [V] }],
    ['a repeated location', { ...body, enabledLocationIds: [L1, L1] }],
    ['too many locations', { ...body, enabledLocationIds: Array.from({ length: 51 }, (_, i) => `gid://shopify/Location/${i + 1}`) }],
    ['a number sent as text', { ...body, restockDay: '5' }],
    ['a missing number', { ...body, safetyFactor: undefined }],
  ])('rejects %s', (_n, raw) => expect(parsePredictiveInput(raw)).toMatchObject({ ok: false }));
});

describe('parseSimulationInput', () => {
  const P1 = 'gid://shopify/Product/1';
  const body = { enabled: true, defaultRate: 15, rates: { [P1]: 90 } };
  it('accepts valid rates', () => {
    expect(parseSimulationInput(body)).toEqual({ ok: true, value: { simulation: body } });
    expect(parseSimulationInput({ ...body, enabled: false, rates: {} })).toMatchObject({ ok: true });
  });
  it('explains a rate that is out of range', () => {
    expect(parseSimulationInput({ ...body, defaultRate: 150 })).toEqual({ ok: false, error: expect.stringContaining('default rate') });
    expect(parseSimulationInput({ ...body, rates: { [P1]: -5 } })).toEqual({ ok: false, error: expect.stringContaining('Each rate') });
  });
  it.each([
    ['not an object', 'x'],
    ['enabled not a boolean', { ...body, enabled: 'yes' }],
    ['rates not an object', { ...body, rates: [1] }],
    ['a rate that is not a number', { ...body, rates: { [P1]: '90' } }],
    ['a key that is not a product', { ...body, rates: { nope: 20 } }],
    ['no default rate', { ...body, defaultRate: undefined }],
  ])('rejects %s', (_n, raw) => expect(parseSimulationInput(raw)).toMatchObject({ ok: false }));
});
