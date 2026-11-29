import { DEFAULT_PREDICTIVE } from '../domain/predictive';
import { draftChanged, fromDraft, setLocation, toDraft } from './predictiveForm';

const L1 = 'gid://shopify/Location/1';
const L2 = 'gid://shopify/Location/2';

describe('predictiveForm', () => {
  it('shows saved settings as text and reads them back', () => {
    const settings = { ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1], safetyFactor: 1.25 };
    const draft = toDraft(settings);
    expect(draft).toMatchObject({ lookbackWeeks: '4', safetyFactor: '1.25', enabledLocationIds: [L1] });
    expect(fromDraft(draft)).toEqual({ ok: true, settings });
  });
  it('explains a number that is not allowed, and treats blank as missing', () => {
    expect(fromDraft({ ...toDraft(DEFAULT_PREDICTIVE), restockDay: '9' })).toEqual({ ok: false, error: expect.stringContaining('day of the week') });
    expect(fromDraft({ ...toDraft(DEFAULT_PREDICTIVE), safetyFactor: '' })).toMatchObject({ ok: false });
    expect(fromDraft({ ...toDraft(DEFAULT_PREDICTIVE), safetyFactor: 'abc' })).toMatchObject({ ok: false });
  });
  it('turns a location on and off without changing the original list or repeating it', () => {
    const ids = [L1] as const;
    expect(setLocation(ids, L2, true)).toEqual([L1, L2]);
    expect(setLocation(ids, L1, true)).toEqual([L1]);
    expect(setLocation([L1, L2], L1, false)).toEqual([L2]);
    expect(ids).toEqual([L1]);
  });
  it('sees a change in a location or a number, regardless of order', () => {
    const base = toDraft({ ...DEFAULT_PREDICTIVE, enabledLocationIds: [L1, L2] });
    expect(draftChanged(base, base)).toBe(false);
    expect(draftChanged({ ...base, enabledLocationIds: [L2, L1] }, base)).toBe(false);
    expect(draftChanged({ ...base, enabledLocationIds: [L1] }, base)).toBe(true);
    expect(draftChanged({ ...base, restockDay: '3' }, base)).toBe(true);
  });
});
