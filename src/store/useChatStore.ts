/**
 * Chat with the customer, one per job (see /docs/driver, section 11e2).
 * Messages live on our API: there is no live connection, the chat screen
 * asks for newer ones every 5 seconds and at once on a chat push.
 */
import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS } from '../api';
import type { ChatMessage, ChatThread } from './types';

/** A message being sent, or one that failed and can be sent again. */
export type PendingMessage = {
  /** Same id on every try: the server saves the message only once. */
  clientId: string;
  body: string;
  failed: boolean;
};

type ChatState = {
  thread: ChatThread | null;
  pending: PendingMessage[];
  isLoading: boolean;
  error: string | null;
};

type ChatStoreState = {
  chats: Record<string, ChatState>;
  /** The chat on screen now: its pushes only refresh it, no banner. */
  visibleJobId: string | null;
  setVisible: (jobId: string | null) => void;
  /** First load (newest 200), or only newer messages when there are some. */
  load: (jobId: string, full?: boolean) => Promise<void>;
  send: (jobId: string, body: string) => Promise<SendResult>;
  /** A failed message, sent again with the same clientId. */
  retry: (jobId: string, clientId: string) => Promise<SendResult>;
  forget: (jobId: string) => void;
  reset: () => void;
};

export type SendResult =
  | { ok: true }
  | { ok: false; code: string | null; message: string };

const EMPTY: ChatState = {
  thread: null,
  pending: [],
  isLoading: false,
  error: null,
};

/** A random uuid v4 for clientId (no native crypto needed). */
export const newClientId = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.floor(Math.random() * 16);
    // The y digit is one of 8, 9, a, b.
    return (c === 'x' ? r : 8 + (r % 4)).toString(16);
  });

const lastSeq = (thread: ChatThread | null) =>
  thread && thread.messages.length > 0
    ? thread.messages[thread.messages.length - 1].seq
    : null;

/** Adds messages once each, in seq order. */
const mergeMessages = (old: ChatMessage[], fresh: ChatMessage[]) => {
  const bySeq = new Map<number, ChatMessage>();
  old.forEach(message => bySeq.set(message.seq, message));
  fresh.forEach(message => bySeq.set(message.seq, message));
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
};

const describe = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

/** Loads in flight, so a 5 s tick does not start a second one. */
const loading = new Set<string>();
/** The newest seq already marked read, per job. */
const readUpTo: Record<string, number> = {};

export const useChatStore = create<ChatStoreState>((set, get) => {
  const patch = (jobId: string, next: Partial<ChatState>) =>
    set(state => ({
      chats: {
        ...state.chats,
        [jobId]: { ...(state.chats[jobId] ?? EMPTY), ...next },
      },
    }));

  const chatOf = (jobId: string) => get().chats[jobId] ?? EMPTY;

  /** Clears the unread badge and shows "Seen" to the customer. */
  const markRead = (jobId: string, thread: ChatThread) => {
    const seq = lastSeq(thread);
    if (seq === null || (readUpTo[jobId] ?? -1) >= seq) {
      return;
    }
    readUpTo[jobId] = seq;
    apiClient.post(ENDPOINTS.JOBS.chatRead(jobId), { seq }).catch(() => {
      delete readUpTo[jobId];
    });
  };

  const sendOnce = async (
    jobId: string,
    clientId: string,
    body: string,
  ): Promise<SendResult> => {
    try {
      const response = await apiClient.post<{ data: ChatMessage }>(
        ENDPOINTS.JOBS.chat(jobId),
        { body, clientId },
      );
      const current = chatOf(jobId);
      patch(jobId, {
        pending: current.pending.filter(item => item.clientId !== clientId),
        thread: current.thread
          ? {
              ...current.thread,
              messages: mergeMessages(current.thread.messages, [response.data]),
            }
          : current.thread,
      });
      return { ok: true };
    } catch (err: unknown) {
      const code = err instanceof ApiError ? err.code ?? null : null;
      const current = chatOf(jobId);
      if (code === 'chat_closed') {
        // The trip ended: show it read only.
        patch(jobId, {
          pending: current.pending.filter(item => item.clientId !== clientId),
        });
        get().load(jobId, true);
      } else {
        patch(jobId, {
          pending: current.pending.map(item =>
            item.clientId === clientId ? { ...item, failed: true } : item,
          ),
        });
      }
      return {
        ok: false,
        code,
        message: describe(err, 'Could not send the message.'),
      };
    }
  };

  return {
    chats: {},
    visibleJobId: null,

    setVisible: jobId => set({ visibleJobId: jobId }),

    load: async (jobId, full = false) => {
      if (loading.has(jobId)) {
        return;
      }
      loading.add(jobId);
      const current = chatOf(jobId);
      const after = full ? null : lastSeq(current.thread);
      if (!current.thread || full) {
        patch(jobId, { isLoading: true });
      }
      try {
        const response = await apiClient.get<{ data: ChatThread }>(
          ENDPOINTS.JOBS.chat(jobId),
          { params: after !== null ? { after } : undefined },
        );
        const fresh = response.data;
        const before = chatOf(jobId).thread;
        const thread: ChatThread =
          before && after !== null
            ? {
                ...fresh,
                messages: mergeMessages(before.messages, fresh.messages),
              }
            : fresh;
        patch(jobId, { thread, isLoading: false, error: null });
        markRead(jobId, thread);
      } catch (err: unknown) {
        patch(jobId, {
          isLoading: false,
          error: describe(err, 'Could not load the messages.'),
        });
      } finally {
        loading.delete(jobId);
      }
    },

    send: async (jobId, text) => {
      const body = text.trim();
      if (!body) {
        return { ok: false, code: 'empty_message', message: '' };
      }
      const clientId = newClientId();
      patch(jobId, {
        pending: [...chatOf(jobId).pending, { clientId, body, failed: false }],
      });
      return sendOnce(jobId, clientId, body);
    },

    retry: async (jobId, clientId) => {
      const item = chatOf(jobId).pending.find(p => p.clientId === clientId);
      if (!item) {
        return { ok: true };
      }
      patch(jobId, {
        pending: chatOf(jobId).pending.map(p =>
          p.clientId === clientId ? { ...p, failed: false } : p,
        ),
      });
      return sendOnce(jobId, clientId, item.body);
    },

    forget: jobId =>
      set(state => {
        const chats = { ...state.chats };
        delete chats[jobId];
        delete readUpTo[jobId];
        return { chats };
      }),

    reset: () => {
      Object.keys(readUpTo).forEach(key => delete readUpTo[key]);
      set({ chats: {}, visibleJobId: null });
    },
  };
});
