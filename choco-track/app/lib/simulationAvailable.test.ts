import { simulationAvailable } from './simulationAvailable';

describe('simulationAvailable', () => {
  it('is on only when SIMULATE_SALES is exactly 1', () => {
    expect(simulationAvailable({ SIMULATE_SALES: '1' })).toBe(true);
    for (const value of [undefined, '', '0', 'true', 'yes', ' 1']) expect(simulationAvailable({ SIMULATE_SALES: value })).toBe(false);
    expect(simulationAvailable({})).toBe(false);
  });
});
