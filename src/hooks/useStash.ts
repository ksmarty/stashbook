import { useSyncExternalStore } from 'react';
import { getSnapshot, subscribe } from '../lib/storage';
import type { StashState } from '../types';

export function useStash(): StashState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
