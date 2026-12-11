import { salesReadNote } from './salesReadNote';

describe('salesReadNote', () => {
  it('says nothing for a complete, unslowed read', () => {
    expect(salesReadNote({ truncated: false }, 'Weekly sales')).toBeUndefined();
  });
  it('says how much Shopify slowed a complete read', () => {
    expect(salesReadNote({ truncated: false, slowedMs: 6000 }, 'Weekly sales')).toBe("Shopify's rate limit slowed the order read by about 6 seconds.");
    expect(salesReadNote({ truncated: false, slowedMs: 400 }, 'Weekly sales')).toBe("Shopify's rate limit slowed the order read by about 1 second.");
  });
  it('explains a read that ran past its time limit and the days it covered', () => {
    expect(salesReadNote({ truncated: true, stopped: 'time' }, 'Weekly sales', 12)).toBe(
      'Weekly sales could not read the whole period: the read took longer than 90 seconds. It covers the last 12 days, so the figures use just those days.',
    );
  });
  it('explains the order ceiling, with no days when the oldest order is unknown', () => {
    expect(salesReadNote({ truncated: true, stopped: 'pages' }, 'Predictive Inventory')).toBe(
      'Predictive Inventory could not read the whole period: the read reached its limit of 20,000 orders. The figures may be lower than they really are.',
    );
  });
  it("explains a read that Shopify's throttling stopped, and adds the slowdown", () => {
    expect(salesReadNote({ truncated: true, stopped: 'throttled', slowedMs: 62_000 }, 'Weekly sales', 3)).toBe(
      "Weekly sales could not read the whole period: Shopify's rate limit kept the read from finishing. It covers the last 3 days, so the figures use just those days. Shopify's rate limit slowed the order read by about 62 seconds.",
    );
  });
});
