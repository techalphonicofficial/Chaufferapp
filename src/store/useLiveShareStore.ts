import { create } from 'zustand';

/**
 * What the position sharing is doing now, so the chauffeur (and we, when
 * something is wrong) can see it on the job screen.
 */
export type LiveShareStatus =
  | 'idle'
  /** Getting the sign-in for the map. */
  | 'connecting'
  /** Signed in, waiting for the phone's first position. */
  | 'waiting_gps'
  | 'sharing'
  /** 503: the office has not switched live tracking on. */
  | 'off'
  | 'no_permission'
  /** Android 12+: the chauffeur chose "Approximate". */
  | 'approximate'
  | 'gps_off'
  | 'no_network'
  /** Firebase said no (sign-in or rules): the office must fix it. */
  | 'refused';

export type CarPosition = {
  lat: number;
  lng: number;
  heading: number;
  speed: number;
};

type LiveShareState = {
  jobId: string | null;
  status: LiveShareStatus;
  /** Short technical reason, e.g. "database/permission-denied". */
  detail: string | null;
  /** When the last position reached the map (ms). */
  lastSentAt: number | null;
  position: CarPosition | null;
};

export const useLiveShareStore = create<LiveShareState>()(() => ({
  jobId: null,
  status: 'idle',
  detail: null,
  lastSentAt: null,
  position: null,
}));
