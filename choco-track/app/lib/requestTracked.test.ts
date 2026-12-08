import { requestTracked } from './requestTracked';

describe('requestTracked', () => {
  it('asks the server and returns the products and stock', async () => {
    const post = vi.fn().mockResolvedValue({ ok: true, message: 'x', tracked: { products: [{ id: 'p' }], levels: { v: {} } } });
    await expect(requestTracked(post)).resolves.toEqual({ ok: true, products: [{ id: 'p' }], levels: { v: {} } });
    expect(post).toHaveBeenCalledWith({ intent: 'loadTracked' });
  });
  it('treats an answer with no data as nothing tracked', async () => {
    await expect(requestTracked(async () => ({ ok: true, message: 'x' }))).resolves.toEqual({ ok: true, products: [], levels: {} });
  });
  it('passes a failure message through', async () => {
    await expect(requestTracked(async () => ({ ok: false, message: 'Shopify is busy.' }))).resolves.toEqual({ ok: false, message: 'Shopify is busy.' });
  });
});
