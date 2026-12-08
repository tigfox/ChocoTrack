import { requestForecasts } from './requestForecasts';

describe('requestForecasts', () => {
  it('asks the server for the forecast and returns it with any note', async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, message: 'Forecast ready.', forecasts: { v: { l: { weeklyAvg: 1, expected: 1, days: 3 } } }, forecastNote: 'Simulated.' });
    await expect(requestForecasts(post)).resolves.toEqual({ forecasts: { v: { l: { weeklyAvg: 1, expected: 1, days: 3 } } }, note: 'Simulated.' });
    expect(post).toHaveBeenCalledWith({ intent: 'loadForecasts' });
  });
  it('returns no forecasts and no note when there is nothing to say', async () => {
    await expect(requestForecasts(async () => ({ ok: true, message: 'x' }))).resolves.toEqual({ forecasts: {} });
  });
  it('falls back to the plain plan, with a note, when the request fails', async () => {
    const out = await requestForecasts(async () => ({ ok: false, message: 'Shopify is busy.' }));
    expect(out.forecasts).toEqual({});
    expect(out.note).toMatch(/plain minimums and maximums\. Shopify is busy\./);
  });
});
