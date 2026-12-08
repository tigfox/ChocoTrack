import { createLatest } from './latestOnly';

describe('createLatest', () => {
  it('treats only the newest request as current', () => {
    const latest = createLatest();
    const first = latest.start();
    expect(latest.isCurrent(first)).toBe(true);
    const second = latest.start();
    expect(latest.isCurrent(first)).toBe(false);
    expect(latest.isCurrent(second)).toBe(true);
  });
  it('drops whatever is in flight when cancelled', () => {
    const latest = createLatest();
    const ticket = latest.start();
    latest.cancel();
    expect(latest.isCurrent(ticket)).toBe(false);
    expect(latest.isCurrent(latest.start())).toBe(true);
  });
  it('keeps separate trackers independent', () => {
    const a = createLatest();
    const b = createLatest();
    const ticket = a.start();
    b.start();
    b.start();
    expect(a.isCurrent(ticket)).toBe(true);
  });
});
