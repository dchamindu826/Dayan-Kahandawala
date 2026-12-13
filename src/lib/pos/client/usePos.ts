"use client";

import { useSyncExternalStore } from "react";
import { getServerView, getView, subscribe } from "./store";

/** The counter's data (works offline). Re-renders when anything changes. */
export function usePos() {
  return useSyncExternalStore(subscribe, getView, getServerView);
}
