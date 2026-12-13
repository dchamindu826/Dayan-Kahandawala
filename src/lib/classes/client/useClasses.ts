"use client";

import { useSyncExternalStore } from "react";
import { getServerView, getView, subscribe } from "./store";

export const useClasses = () => useSyncExternalStore(subscribe, getView, getServerView);
