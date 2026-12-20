import { del, get, set } from 'idb-keyval';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';

const OFFLINE_CACHE_KEY = 'splitit.query.cache.v1';

const safeIdbStorage = {
  getItem: async (key: string): Promise<string | null> => {
    try {
      const value = await get<string>(key);
      return value ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    try {
      await set(key, value);
    } catch {
      // Ignore storage quota or restricted private browsing failures
    }
  },
  removeItem: async (key: string): Promise<void> => {
    try {
      await del(key);
    } catch {
      // Ignore storage cleanup errors
    }
  },
};

export function createOfflineQueryPersister() {
  return createAsyncStoragePersister({
    storage: safeIdbStorage,
    key: OFFLINE_CACHE_KEY,
    throttleTime: 1_000,
  });
}

export async function clearOfflineReadCache(): Promise<void> {
  await safeIdbStorage.removeItem(OFFLINE_CACHE_KEY);
}
