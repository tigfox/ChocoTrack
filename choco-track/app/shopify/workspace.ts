import type { Collection, Location } from '../domain/types';
import { listCollections } from './catalog';
import type { GraphqlClient } from './client';
import { listLocations } from './locations';

export interface Workspace {
  readonly locations: readonly Location[];
  readonly collections: readonly Collection[];
}

/** What the Settings screen needs to start, in a single round trip (the two reads run in parallel). */
export const loadWorkspace = async (client: GraphqlClient): Promise<Workspace> => {
  const [locations, collections] = await Promise.all([listLocations(client), listCollections(client)]);
  return { locations, collections };
};
