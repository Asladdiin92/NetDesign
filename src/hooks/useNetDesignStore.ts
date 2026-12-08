import { useEffect, useState, useSyncExternalStore } from 'react';
import { netDesignRepository } from '../data/repository';
import type { ActiveWorkspaceSnapshot } from '../domain/models';

export interface NetDesignStoreState {
  ready: boolean;
  error: string | null;
  snapshot: ActiveWorkspaceSnapshot;
  repository: typeof netDesignRepository;
}

export function useNetDesignStore(): NetDesignStoreState {
  const snapshot = useSyncExternalStore(
    netDesignRepository.subscribe,
    netDesignRepository.getSnapshot,
    netDesignRepository.getSnapshot,
  );
  const [ready, setReady] = useState<boolean>(() => netDesignRepository.isReady());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    netDesignRepository
      .init()
      .then(() => {
        if (active) setReady(true);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to initialize offline SQLite database.');
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (snapshot.themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [snapshot.themeMode]);

  return {
    ready,
    error,
    snapshot,
    repository: netDesignRepository,
  };
}
