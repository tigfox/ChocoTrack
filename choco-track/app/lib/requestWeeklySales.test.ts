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
