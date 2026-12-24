import { fakeClient } from './fakeClient';
import { loadWorkspace } from './workspace';

describe('loadWorkspace', () => {
  it('loads locations and collections in one round trip', async () => {
    const client = fakeClient(
      { locations: { nodes: [{ id: 'L1', name: 'Warehouse', isActive: true }] } },
      { collections: { nodes: [{ id: 'c1', title: 'Mini' }] } },
    );
    const ws = await loadWorkspace(client);
    expect(ws.locations).toEqual([{ id: 'L1', name: 'Warehouse' }]);
    expect(ws.collections).toEqual([{ id: 'c1', title: 'Mini' }]);
    expect(client.calls).toHaveLength(2);
  });
});
