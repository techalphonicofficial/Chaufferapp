import { create } from 'zustand';
import type { AppNotification } from './types';

/**
 * A push that arrived while the app is open. The push layer puts it here, the
 * banner shows it, and a tap hands it to the home screen to open.
 */
type PushBannerState = {
  /** Shown now (one at a time: a newer push replaces it). */
  current: AppNotification | null;
  /** Tapped: the home screen opens it, then clears it. */
  toOpen: AppNotification | null;
  show: (item: AppNotification) => void;
  hide: () => void;
  open: () => void;
  /** Open a push straight away (tapped in the notification tray). */
  openPush: (item: AppNotification) => void;
  clearOpen: () => void;
};

export const usePushBannerStore = create<PushBannerState>((set, get) => ({
  current: null,
  toOpen: null,
  show: item => set({ current: item }),
  hide: () => set({ current: null }),
  open: () => {
    const item = get().current;
    set({ current: null, toOpen: item });
  },
  openPush: item => set({ current: null, toOpen: item }),
  clearOpen: () => set({ toOpen: null }),
}));
