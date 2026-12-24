import { suggestTransfers, type SuggestInput } from './suggest';
import type { TrackedVariant } from './tracking';

const WH = 'WH'; // source
const FA = 'FA'; // source
const MK = 'MK'; // destination
const CF = 'CF'; // destination

const variant = (id: string, targets: TrackedVariant['targets']): TrackedVariant => ({
  id,
  productId: `p-${id}`,
  productTitle: id,
  title: 'Mini',
  sku: id,
  targets,
});
const lvl = (available: number, incoming = 0) => ({ available, incoming });

const input = (over: Partial<SuggestInput> = {}): SuggestInput => ({
  variants: [variant('v', { [WH]: { min: 300, max: 500 }, [MK]: { min: 20, max: 60 } })],
  levels: { v: { [WH]: lvl(420), [MK]: lvl(12) } },
  pending: {},
  sourceIds: [WH, FA],
  locationIds: [WH, FA, MK, CF],
  ...over,
});

describe('suggestTransfers', () => {
  it('suggests nothing when every destination is at or above its minimum', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(420), [MK]: lvl(20) } } }));
    expect(r).toEqual({ transfers: [], shortfalls: [] });
  });

  it('fills a low destination up to its maximum from a source, keeping the source at its minimum', () => {
    const r = suggestTransfers(input());
    expect(r.transfers).toEqual([{ originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 48 }] }]);
    expect(r.shortfalls).toEqual([]);
  });

  it('counts incoming stock and pending drafts as already on the way', () => {
    expect(suggestTransfers(input({ levels: { v: { [WH]: lvl(420), [MK]: lvl(12, 40) } } })).transfers).toEqual([]);
    // A draft of 10 lifts 12 to 22, above the minimum of 20, so nothing more is suggested.
    expect(suggestTransfers(input({ pending: { v: { [MK]: 10 } } })).transfers).toEqual([]);
    // A draft of 5 leaves it at 17, still below the minimum: top up to the maximum from there.
    const withDraft = suggestTransfers(input({ pending: { v: { [MK]: 5 } } }));
    expect(withDraft.transfers[0]?.lines[0]?.quantity).toBe(43); // 60 - (12 + 5)
  });

  it('limits a source to what it has above its own minimum and reports the rest as a shortfall', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(310), [MK]: lvl(12) } } }));
    expect(r.transfers).toEqual([{ originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 10 }] }]);
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 38, stillLow: false }]); // 12 + 10 >= 20
  });

  it('flags a shortfall that leaves the destination below its minimum', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(305), [MK]: lvl(12) } } }));
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 43, stillLow: true }]); // 12 + 5 < 20
  });

  it('draws from sources in order, one transfer per source', () => {
    const variants = [variant('v', { [WH]: { min: 300, max: 500 }, [FA]: { min: 0, max: 100 }, [MK]: { min: 20, max: 60 } })];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(310), [FA]: lvl(100), [MK]: lvl(12) } } }));
    expect(r.transfers).toEqual([
      { originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 10 }] },
      { originId: FA, destinationId: MK, lines: [{ variantId: 'v', quantity: 38 }] },
    ]);
    expect(r.shortfalls).toEqual([]);
  });

  it('serves destinations in location order and shares a source between them', () => {
    const variants = [variant('v', { [WH]: { min: 300, max: 500 }, [MK]: { min: 20, max: 60 }, [CF]: { min: 10, max: 40 } })];
    const r = suggestTransfers(
      input({ variants, levels: { v: { [WH]: lvl(360), [MK]: lvl(12), [CF]: lvl(0) } } }), // surplus 60
    );
    expect(r.transfers).toEqual([
      { originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 48 }] },
      { originId: WH, destinationId: CF, lines: [{ variantId: 'v', quantity: 12 }] },
    ]);
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: CF, quantity: 28, stillLow: false }]); // 12 >= its minimum of 10
  });

  it('treats a source with no target as free to give all its stock', () => {
    const variants = [variant('v', { [MK]: { min: 20, max: 60 } })];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(30), [MK]: lvl(12) } } }));
    expect(r.transfers[0]?.lines[0]?.quantity).toBe(30);
  });

  it('never sends to a source location, even one that is low', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(5), [FA]: lvl(900), [MK]: lvl(60) } } }));
    expect(r.transfers).toEqual([]);
  });

  it('leaves an item off a transfer to a destination that does not stock it, and says so', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(420) } } }));
    expect(r).toEqual({ transfers: [], shortfalls: [], notStocked: [{ variantId: 'v', destinationId: MK }] });
  });

  it('still restocks an item the destination stocks at zero', () => {
    const r = suggestTransfers(input({ levels: { v: { [WH]: lvl(420), [MK]: lvl(0) } } }));
    expect(r.transfers).toEqual([{ originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 60 }] }]);
    expect(r).not.toHaveProperty('notStocked');
  });

  it('plans the destinations that do stock the item when another does not', () => {
    const both = variant('v', { [WH]: { min: 300, max: 500 }, [MK]: { min: 20, max: 60 }, [CF]: { min: 20, max: 60 } });
    const r = suggestTransfers(input({ variants: [both], levels: { v: { [WH]: lvl(420), [MK]: lvl(12) } }, locationIds: [WH, FA, MK, CF] }));
    expect(r.transfers).toEqual([{ originId: WH, destinationId: MK, lines: [{ variantId: 'v', quantity: 48 }] }]);
    expect(r.notStocked).toEqual([{ variantId: 'v', destinationId: CF }]);
  });

  it('skips destinations without a target and variants without any targets', () => {
    const variants = [variant('v', { [WH]: { min: 300, max: 500 } }), variant('w', {})];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(420), [MK]: lvl(0) }, w: { [WH]: lvl(9), [MK]: lvl(0) } } }));
    expect(r).toEqual({ transfers: [], shortfalls: [] });
  });

  it('combines several variants for the same route into one transfer', () => {
    const variants = [
      variant('a', { [WH]: { min: 0, max: 100 }, [MK]: { min: 10, max: 20 } }),
      variant('b', { [WH]: { min: 0, max: 100 }, [MK]: { min: 5, max: 8 } }),
    ];
    const levels = { a: { [WH]: lvl(100), [MK]: lvl(0) }, b: { [WH]: lvl(100), [MK]: lvl(1) } };
    expect(suggestTransfers(input({ variants, levels })).transfers).toEqual([
      {
        originId: WH,
        destinationId: MK,
        lines: [
          { variantId: 'a', quantity: 20 },
          { variantId: 'b', quantity: 7 },
        ],
      },
    ]);
  });

  it('uses each variant surplus independently', () => {
    const variants = [
      variant('a', { [WH]: { min: 0, max: 9 }, [MK]: { min: 5, max: 10 } }),
      variant('b', { [WH]: { min: 0, max: 9 }, [MK]: { min: 5, max: 10 } }),
    ];
    const levels = { a: { [WH]: lvl(10), [MK]: lvl(0) }, b: { [WH]: lvl(10), [MK]: lvl(0) } };
    const lines = suggestTransfers(input({ variants, levels })).transfers[0]?.lines;
    expect(lines).toEqual([
      { variantId: 'a', quantity: 10 },
      { variantId: 'b', quantity: 10 },
    ]);
  });

  it('handles min equal to max', () => {
    const variants = [variant('v', { [MK]: { min: 20, max: 20 } })];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(100), [MK]: lvl(15) } } }));
    expect(r.transfers[0]?.lines[0]?.quantity).toBe(5);
  });

  it('suggests nothing when there are no sources', () => {
    const r = suggestTransfers(input({ sourceIds: [] , locationIds: [MK, CF] }));
    expect(r.transfers).toEqual([]);
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 48, stillLow: true }]);
  });

  it('does not modify its input', () => {
    const frozen = input();
    const deepFreeze = (o: unknown): void => {
      if (o && typeof o === 'object') {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
    };
    deepFreeze(frozen);
    expect(() => suggestTransfers(frozen)).not.toThrow();
  });
});

describe('suggestTransfers in multiples', () => {
  const by5 = { multipleOf: () => 5 };
  const one = (min: number, max: number, have: number, whAvailable = 1000, over: Partial<SuggestInput> = {}) =>
    suggestTransfers(
      input({
        variants: [variant('v', { [WH]: { min: 0, max: 5000 }, [MK]: { min, max } })],
        levels: { v: { [WH]: lvl(whAvailable), [MK]: lvl(have) } },
        ...by5,
        ...over,
      }),
    );
  const qty = (r: ReturnType<typeof suggestTransfers>) => r.transfers.flatMap((t) => t.lines.map((l) => l.quantity));

  it('rounds the amount needed down to the highest multiple that does not pass the maximum', () => {
    expect(qty(one(30, 60, 23))).toEqual([35]); // need 37
    expect(qty(one(30, 60, 20))).toEqual([40]); // need 40 exactly
  });

  it('leaves the destination at or below its maximum when the minimum is still met', () => {
    expect(qty(one(20, 24, 19))).toEqual([5]); // 24
    expect(one(20, 24, 19).transfers[0]?.lines[0]).toEqual({ variantId: 'v', quantity: 5 });
  });

  it('rounds up past the maximum rather than leave a destination below its minimum, and says so', () => {
    const r = one(20, 22, 19); // rounding down gives 0 and 19 is below 20
    expect(r.transfers[0]?.lines).toEqual([{ variantId: 'v', quantity: 5, overMax: true }]); // 24
    expect(r.shortfalls).toEqual([]);
  });

  it('never leaves a destination below its minimum when the source has enough', () => {
    for (const [min, max] of [[1, 1], [3, 4], [20, 22], [20, 60], [7, 7], [10, 10], [0, 3]] as const) {
      for (let have = 0; have < min; have += 1) {
        const r = one(min, max, have);
        const q = qty(r).reduce((a, b) => a + b, 0);
        expect(q % 5).toBe(0);
        expect(have + q).toBeGreaterThanOrEqual(min);
        const lines = r.transfers.flatMap((t) => t.lines);
        if (have + q > max) expect(lines.every((l) => l.overMax === true)).toBe(true);
      }
    }
  });

  it('counts incoming stock and drafts before rounding', () => {
    const r = one(30, 60, 20, 1000, { levels: { v: { [WH]: lvl(1000), [MK]: lvl(10, 3) } }, pending: { v: { [MK]: 4 } } });
    expect(qty(r)).toEqual([40]); // have 17, need 43
  });

  it('lets a source give only multiples, rounding its surplus down', () => {
    const r = one(30, 200, 0, 347, { variants: [variant('v', { [WH]: { min: 300, max: 5000 }, [MK]: { min: 30, max: 200 } })] });
    expect(qty(r)).toEqual([45]); // surplus 47
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 155, stillLow: false }]);
  });

  it('splits a need across sources in multiples only', () => {
    const variants = [variant('v', { [WH]: { min: 300, max: 5000 }, [FA]: { min: 0, max: 5000 }, [MK]: { min: 20, max: 100 } })];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(323), [FA]: lvl(31), [MK]: lvl(0) } }, ...by5 }));
    expect(r.transfers.map((t) => [t.originId, t.lines[0]?.quantity])).toEqual([[WH, 20], [FA, 30]]);
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 50, stillLow: false }]);
  });

  it('reports a still-low shortfall when the sources cannot reach the minimum in multiples', () => {
    const r = one(20, 60, 12, 304, { variants: [variant('v', { [WH]: { min: 300, max: 5000 }, [MK]: { min: 20, max: 60 } })] });
    expect(r.transfers).toEqual([]); // surplus 4 rounds to 0
    expect(r.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 45, stillLow: true }]);
  });

  it('rounds a source with no target down too', () => {
    const variants = [variant('v', { [MK]: { min: 20, max: 60 } })];
    const r = suggestTransfers(input({ variants, levels: { v: { [WH]: lvl(33), [MK]: lvl(12) } }, ...by5 }));
    expect(qty(r)).toEqual([30]);
  });

  it('uses a different multiple per variant', () => {
    const variants = [
      { ...variant('full', { [WH]: { min: 0, max: 5000 }, [MK]: { min: 20, max: 60 } }), title: 'Full' },
      variant('mini', { [WH]: { min: 0, max: 5000 }, [MK]: { min: 20, max: 200 } }),
    ];
    const levels = { full: { [WH]: lvl(1000), [MK]: lvl(1) }, mini: { [WH]: lvl(1000), [MK]: lvl(1) } };
    const multipleOf = (v: { title: string }) => (v.title === 'Full' ? 5 : 25);
    const r = suggestTransfers(input({ variants, levels, multipleOf }));
    expect(r.transfers[0]?.lines).toEqual([
      { variantId: 'full', quantity: 55 }, // need 59
      { variantId: 'mini', quantity: 175 }, // need 199
    ]);
  });

  it('treats a multiple of 1, or an unusable multiple, as no rounding', () => {
    for (const m of [1, 0, -5, 2.5, Number.NaN]) {
      expect(qty(one(30, 60, 23, 1000, { multipleOf: () => m }))).toEqual([37]);
    }
  });

  it('does not modify its input', () => {
    const frozen = input(by5);
    const deepFreeze = (o: unknown): void => {
      if (o && typeof o === 'object') {
        Object.values(o).forEach(deepFreeze);
        Object.freeze(o);
      }
    };
    deepFreeze(frozen);
    expect(() => suggestTransfers(frozen)).not.toThrow();
  });
});

describe('suggestTransfers with a forecast (expected sales by the restock day)', () => {
  // min 10, max 30, packs of 12. Today is three days before the restock day.
  const v = variant('v', { [WH]: { min: 0, max: 1000 }, [MK]: { min: 10, max: 30 } });
  const expecting = (expected: number | undefined) => (variantId: string, locationId: string) => (variantId === 'v' && locationId === MK ? expected : undefined);
  const run = (have: number, expected: number | undefined, over: Partial<SuggestInput> = {}) =>
    suggestTransfers(input({ variants: [v], levels: { v: { [WH]: lvl(900), [MK]: lvl(have) } }, multipleOf: () => 12, expectedSales: expecting(expected), ...over }));
  const lines = (r: ReturnType<typeof run>) => r.transfers[0]?.lines;

  it('includes an item above its minimum that is expected to fall below it by the restock day', () => {
    // 14 on hand, 9 to sell: 5 on Friday, below 10. ideal 30+9=39, ceiling 30+12=42, so 24 (two packs) -> 38 now, 29 on Friday.
    expect(lines(run(14, 9))).toEqual([{ variantId: 'v', quantity: 24, projected: true, expectedSales: 9 }]);
  });

  it('leaves out an item that stays at or above its minimum through the restock day', () => {
    expect(run(20, 5)).toEqual({ transfers: [], shortfalls: [] }); // 15 on Friday
    expect(run(20, 10)).toEqual({ transfers: [], shortfalls: [] }); // exactly 10 on Friday is enough
    expect(run(20, 0)).toEqual({ transfers: [], shortfalls: [] });
  });

  it('still includes an item that is below its minimum now, aiming for the maximum on the restock day', () => {
    // 4 on hand, 9 to sell: 24 puts 28 on the shelf and 19 on Friday. Not marked projected: it is low now.
    expect(lines(run(4, 9))).toEqual([{ variantId: 'v', quantity: 24, expectedSales: 9 }]);
  });

  it('never goes more than one pack above the maximum when it arrives', () => {
    const one = run(14, 9, { multipleOf: () => 1 }); // ceiling 31
    expect(lines(one)).toEqual([{ variantId: 'v', quantity: 17, projected: true, expectedSales: 9 }]); // 14 + 17 = 31
    expect(14 + (lines(one)?.[0]?.quantity ?? 0)).toBeLessThanOrEqual(30 + 1);
  });

  it('adds one pack when rounding down would leave it below the minimum on the restock day, if the ceiling allows', () => {
    const small = variant('v', { [WH]: { min: 0, max: 1000 }, [MK]: { min: 12, max: 15 } });
    // have 5, 8 to sell, ideal 23, ceiling 25, floor to 10 -> 7 on Friday < 12, so add a pack: 20 -> 25 now, 17 on Friday.
    const r = suggestTransfers(input({ variants: [small], levels: { v: { [WH]: lvl(900), [MK]: lvl(5) } }, multipleOf: () => 10, expectedSales: expecting(8) }));
    expect(lines(r)).toEqual([{ variantId: 'v', quantity: 20, overMax: true, expectedSales: 8 }]);
  });

  it('says so when the ceiling stops it reaching the minimum on the restock day', () => {
    // have 0, 30 to sell: ceiling 42 allows 36, which leaves 6 on Friday, below 10; one more pack would pass the ceiling.
    expect(lines(run(0, 30))).toEqual([{ variantId: 'v', quantity: 36, expectedSales: 30, shortByDeadline: true }]);
  });

  it('sends nothing when the item is already at the ceiling, however fast it sells, and says so', () => {
    expect(run(45, 40)).toEqual({ transfers: [], shortfalls: [], heldBack: [{ variantId: 'v', destinationId: MK, expectedSales: 40 }] });
  });

  it('does not report an item as held back when it was simply left out', () => {
    expect(run(45, 5)).toEqual({ transfers: [], shortfalls: [] }); // 40 on the restock day: fine
    expect(run(20, 5)).not.toHaveProperty('heldBack');
  });

  it('counts incoming stock and drafts as already on the way', () => {
    // 8 + 12 incoming = 20, 9 to sell: 11 on Friday, enough.
    expect(run(8, 9, { levels: { v: { [WH]: lvl(900), [MK]: lvl(8, 12) } } }).transfers).toEqual([]);
    // 14 + a draft of 4 = 18, 9 to sell: 9 on Friday, short. ideal 39: floor(21/12)*12 = 12 -> 21 on Friday.
    expect(lines(run(14, 9, { pending: { v: { [MK]: 4 } } }))).toEqual([{ variantId: 'v', quantity: 12, projected: true, expectedSales: 9 }]);
  });

  it('keeps the source at its own minimum and measures the shortfall on the restock day', () => {
    const thin = variant('v', { [WH]: { min: 900, max: 1000 }, [MK]: { min: 10, max: 30 } });
    const base = { variants: [thin], multipleOf: () => 1, expectedSales: expecting(9) };
    // WH has 5 above its minimum: it gives 5 to a store with 14, leaving 19 now and 10 on Friday: enough, so no shortfall flag on the line.
    const enough = suggestTransfers(input({ ...base, levels: { v: { [WH]: lvl(905), [MK]: lvl(14) } } }));
    expect(lines(enough)).toEqual([{ variantId: 'v', quantity: 5, projected: true, expectedSales: 9 }]);
    expect(enough.shortfalls).toEqual([{ variantId: 'v', destinationId: MK, quantity: 12, stillLow: false }]);
    // WH has 2 above: 16 now, 7 on Friday: still short.
    const short = suggestTransfers(input({ ...base, levels: { v: { [WH]: lvl(902), [MK]: lvl(14) } } }));
    expect(lines(short)).toEqual([{ variantId: 'v', quantity: 2, projected: true, expectedSales: 9, shortByDeadline: true }]);
    expect(short.shortfalls[0]).toMatchObject({ stillLow: true });
  });

  it('behaves exactly as before at a location with no forecast', () => {
    expect(run(14, undefined)).toEqual(suggestTransfers(input({ variants: [v], levels: { v: { [WH]: lvl(900), [MK]: lvl(14) } }, multipleOf: () => 12 })));
    expect(run(4, undefined).transfers[0]?.lines).toEqual([{ variantId: 'v', quantity: 24 }]); // floor(26/12)*12, within the maximum
  });
});

describe('suggestTransfers: shared source stock goes to what is out now first', () => {
  // Cafe (CF) comes first in the location order but is only expected to run short; Market (MK) is below its minimum now.
  const v = variant('v', { [FA]: { min: 0, max: 1000 }, [CF]: { min: 40, max: 80 }, [MK]: { min: 20, max: 40 } });
  const run = (factoryStock: number) =>
    suggestTransfers({
      variants: [v],
      levels: { v: { [FA]: lvl(factoryStock), [CF]: lvl(67), [MK]: lvl(0) } },
      pending: {},
      sourceIds: [FA],
      locationIds: [FA, CF, MK], // Cafe first
      expectedSales: (id, loc) => (id === 'v' && loc === CF ? 52 : undefined),
    });

  it('gives a location that is below its minimum now the stock before one that is only expected to be', () => {
    const r = run(17);
    expect(r.transfers).toEqual([{ originId: FA, destinationId: MK, lines: [{ variantId: 'v', quantity: 17 }] }]);
    expect(r.shortfalls).toEqual([
      { variantId: 'v', destinationId: MK, quantity: 23, stillLow: true },
      { variantId: 'v', destinationId: CF, quantity: 14, stillLow: true },
    ]);
  });

  it('serves both when the source has enough, with the same quantities as before', () => {
    const r = run(100);
    expect(r.transfers.map((t) => [t.destinationId, t.lines[0]?.quantity])).toEqual([[CF, 14], [MK, 40]]);
    expect(r.shortfalls).toEqual([]);
  });
});

