import { requestWeeklySales } from './requestWeeklySales';

describe('requestWeeklySales', () => {
  it('asks the server and returns the numbers with any note', async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, message: 'Weekly sales ready.', weeklySales: { v: 8 }, weeklySalesNote: 'Simulated.' });
    await expect(requestWeeklySales(post)).resolves.toEqual({ weekly: { v: 8 }, note: 'Simulated.' });
    expect(post).toHaveBeenCalledWith({ intent: 'loadWeeklySales' });
  });
  it('returns no numbers and no note when there is nothing to say', async () => {
    await expect(requestWeeklySales(async () => ({ ok: true, message: 'x' }))).resolves.toEqual({ weekly: {} });
  });
  it('carries the per-location numbers, and treats a server that sends none as empty', async () => {
    const withLocations = await requestWeeklySales(async () => ({ ok: true, message: 'x', weeklySales: { v: 8 }, weeklySalesByLocation: { v: { L1: 5 } } }));
    expect(withLocations.byLocation).toEqual({ v: { L1: 5 } });
    const older = await requestWeeklySales(async () => ({ ok: true, message: 'x', weeklySales: { v: 8 } }));
    expect(older).toEqual({ weekly: { v: 8 } });
    expect('byLocation' in older).toBe(false); // so the page shows only the Total figure, not a zero in every cell
  });
  it('returns no numbers, with the message, when the request fails', async () => {
    const out = await requestWeeklySales(async () => ({ ok: false, message: 'Shopify is busy.' }));
    expect(out.weekly).toEqual({});
    expect(out.note).toMatch(/Weekly sales could not be read\. Shopify is busy\./);
    expect(out.failed).toBe(true);
  });
  it('turns a thrown error into a note, never a rejection', async () => {
    const out = await requestWeeklySales(async () => { throw new Error('offline'); });
    expect(out).toMatchObject({ weekly: {}, failed: true });
  });
});
