"use client";

import { useSyncExternalStore } from "react";

interface ClockStore {
  listeners: Set<() => void>;
  firstUpdate: number;
  interval: number;
}

const stores = new Map<number, ClockStore>();
let currentNow = 0;

function storeFor(intervalMs: number): ClockStore {
  const existing = stores.get(intervalMs);
  if (existing) return existing;
  const store: ClockStore = {
    listeners: new Set(),
    firstUpdate: 0,
    interval: 0,
  };
  stores.set(intervalMs, store);
  return store;
}

/** Current time that only ticks on the client (avoids hydration mismatches). */
export function useNow(intervalMs = 60_000): number {
  return useSyncExternalStore(
    (onStoreChange) => {
      const store = storeFor(intervalMs);
      if (store.listeners.size === 0) {
        store.firstUpdate = window.setTimeout(() => {
          currentNow = Date.now();
          for (const listener of store.listeners) listener();
        }, 0);
        store.interval = window.setInterval(() => {
          currentNow = Date.now();
          for (const listener of store.listeners) listener();
        }, intervalMs);
      }
      store.listeners.add(onStoreChange);
      return () => {
        store.listeners.delete(onStoreChange);
        if (store.listeners.size === 0) {
          window.clearTimeout(store.firstUpdate);
          window.clearInterval(store.interval);
          stores.delete(intervalMs);
        }
      };
    },
    () => currentNow,
    () => 0,
  );
}
