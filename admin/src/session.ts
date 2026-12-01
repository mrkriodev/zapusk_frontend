import { useSyncExternalStore } from "react";
import type { AdminMe } from "./types";

const TOKEN_KEY = "zapusk.admin.token";
const ME_KEY = "zapusk.admin.me";

type State = { token: string | null; me: AdminMe | null; notice: string | null };

function read(): State {
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const raw = sessionStorage.getItem(ME_KEY);
    return { token, me: token && raw ? (JSON.parse(raw) as AdminMe) : null, notice: null };
  } catch {
    return { token: null, me: null, notice: null };
  }
}

let state: State = read();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const session = {
  getToken: () => state.token,
  get: () => state,
  set(token: string, me: AdminMe) {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(ME_KEY, JSON.stringify(me));
    state = { token, me, notice: null };
    emit();
  },
  setMe(me: AdminMe) {
    if (!state.token) return;
    sessionStorage.setItem(ME_KEY, JSON.stringify(me));
    state = { ...state, me };
    emit();
  },
  clear(notice: string | null = null) {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ME_KEY);
    state = { token: null, me: null, notice };
    emit();
  },
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};

export const useSession = () => useSyncExternalStore(session.subscribe, session.get);
