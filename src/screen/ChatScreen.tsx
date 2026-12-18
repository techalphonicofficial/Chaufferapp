/**
 * Chat with the customer of one job (see /docs/driver, section 11e2).
 * Newer messages every 5 seconds while open, and at once on a chat push.
 * Quick replies so the chauffeur does not type while driving.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatClock, formatDateTime } from '../api';
import {
  ChatMessage,
  PendingMessage,
  useAppConfigStore,
  useChatStore,
  useJobsStore,
} from '../store';
import {
  Button,
  COLORS,
  ErrorCard,
  PageHeader,
  PressScale,
  useKeyboardSpace,
  wideColumn,
} from './ui';

/** A paper-plane-like arrow pointing right, 18 wide. */
const SendIcon = () => <View style={styles.sendArrow} />;

const POLL_MS = 5000;

const QUICK_REPLIES = [
  'I am here',
  '5 minutes away',
  'Running late, about 10 minutes',
  'Please call me',
];

type Row =
  | { kind: 'message'; key: string; message: ChatMessage; seen: boolean }
  | { kind: 'pending'; key: string; pending: PendingMessage };

/** One empty list, so the rows only change when the chat does. */
const NO_PENDING: PendingMessage[] = [];

const ChatScreen = ({
  jobId,
  onBack,
}: {
  jobId: string;
  onBack: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const keyboardSpace = useKeyboardSpace();
  const timezone = useAppConfigStore(state => state.config.timezone);
  const job = useJobsStore(state => state.jobs[jobId] ?? null);
  const chat = useChatStore(state => state.chats[jobId]);
  const load = useChatStore(state => state.load);
  const send = useChatStore(state => state.send);
  const retry = useChatStore(state => state.retry);
  const setVisible = useChatStore(state => state.setVisible);

  const [text, setText] = useState('');
  const [sendError, setSendError] = useState('');
  const listRef = useRef<FlatList<Row>>(null);

  const thread = chat?.thread ?? null;
  const pending = chat?.pending ?? NO_PENDING;
  const isOpen = thread?.open ?? false;

  // Load on open, then newer messages every 5 s while the app is in front.
  // In the background the poll stops; back in front: load at once, poll again.
  useEffect(() => {
    setVisible(jobId);
    load(jobId, true);
    let timer: ReturnType<typeof setInterval> | null = null;
    const startPoll = () => {
      if (!timer) {
        timer = setInterval(() => load(jobId), POLL_MS);
      }
    };
    const stopPoll = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    if (AppState.currentState !== 'background') {
      startPoll();
    }
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        load(jobId);
        startPoll();
      } else {
        stopPoll();
      }
    });
    return () => {
      stopPoll();
      sub.remove();
      setVisible(null);
      // The unread badge on the job goes away.
      useJobsStore
        .getState()
        .fetchJob(jobId)
        .catch(() => {});
    };
  }, [jobId, load, setVisible]);

  const rows: Row[] = useMemo(() => {
    const messages = thread?.messages ?? [];
    const seenUpTo = thread?.otherSeenSeq ?? null;
    // "Seen" only under our newest message the customer has read.
    const lastSeenMine =
      seenUpTo === null
        ? null
        : [...messages]
            .reverse()
            .find(message => message.mine && message.seq <= seenUpTo);
    return [
      ...messages.map(message => ({
        kind: 'message' as const,
        key: message.id,
        message,
        seen: lastSeenMine?.id === message.id,
      })),
      ...pending.map(item => ({
        kind: 'pending' as const,
        key: item.clientId,
        pending: item,
      })),
    ];
  }, [thread, pending]);

  // New messages, or the keyboard opened: show the newest message.
  useEffect(() => {
    if (rows.length > 0) {
      requestAnimationFrame(() =>
        listRef.current?.scrollToEnd({ animated: true }),
      );
    }
  }, [rows.length, keyboardSpace]);

  const handleSend = async (body: string) => {
    const message = body.trim();
    if (!message) {
      return;
    }
    setSendError('');
    if (body === text) {
      setText('');
    }
    const result = await send(jobId, message);
    if (!result.ok && result.code !== 'chat_closed' && result.message) {
      setSendError(result.message);
    }
  };

  const handleRetry = async (clientId: string) => {
    setSendError('');
    const result = await retry(jobId, clientId);
    if (!result.ok && result.code !== 'chat_closed' && result.message) {
      setSendError(result.message);
    }
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'pending') {
      return (
        <View style={[styles.bubbleRow, styles.bubbleRowMine]}>
          <TouchableOpacity
            style={[styles.bubble, styles.bubbleMine, styles.bubblePending]}
            onPress={() =>
              item.pending.failed ? handleRetry(item.pending.clientId) : null
            }
            disabled={!item.pending.failed}
            activeOpacity={0.8}
          >
            <Text style={styles.bodyMine}>{item.pending.body}</Text>
          </TouchableOpacity>
          <Text
            style={[styles.under, item.pending.failed && styles.underFailed]}
          >
            {item.pending.failed ? 'Not sent · Tap to send again' : 'Sending…'}
          </Text>
        </View>
      );
    }
    const { message, seen } = item;
    return (
      <View style={[styles.bubbleRow, message.mine && styles.bubbleRowMine]}>
        <View style={[styles.bubble, message.mine ? styles.bubbleMine : null]}>
          <Text style={message.mine ? styles.bodyMine : styles.body}>
            {message.body}
          </Text>
        </View>
        <Text style={styles.under}>
          {formatClock(message.at, timezone)}
          {seen ? ' · Seen' : ''}
        </Text>
      </View>
    );
  };

  const maxLength = thread?.maxLength || 4000;
  const canSend = text.trim().length > 0;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={job?.passenger.name ?? 'Chat'}
        eyebrow={job ? `Trip ${job.bookingNumber}` : undefined}
        onBack={onBack}
      />
      <Text style={styles.notice}>The office can read this chat.</Text>

      {chat?.error && !thread ? (
        <View style={styles.pad}>
          <ErrorCard message={chat.error} onAction={() => load(jobId, true)} />
        </View>
      ) : null}

      {!thread && !chat?.error ? (
        <View style={styles.loading}>
          <ActivityIndicator color={COLORS.brandDark} />
        </View>
      ) : null}

      {thread ? (
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={rows}
          keyExtractor={row => row.key}
          renderItem={renderRow}
          contentContainerStyle={[styles.list, wideColumn(16)]}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text style={styles.empty}>
              {isOpen
                ? 'No messages yet. Send one, or use a quick reply below.'
                : 'No messages.'}
            </Text>
          }
        />
      ) : null}

      {thread && !isOpen ? (
        <View
          style={[
            styles.closed,
            { paddingBottom: Math.max(insets.bottom, 14) + 4 },
          ]}
        >
          <Text style={[styles.closedText, wideColumn()]}>
            This chat is closed. You can still read the messages.
          </Text>
        </View>
      ) : null}

      {thread && isOpen ? (
        <View
          style={[
            styles.composer,
            {
              paddingBottom: Math.max(insets.bottom, 12) + 4,
              marginBottom: keyboardSpace,
            },
          ]}
        >
          <View style={wideColumn()}>
            {thread.closesAt ? (
              <Text style={styles.closesAt}>
                Open until {formatDateTime(thread.closesAt, timezone)}
              </Text>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quick}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK_REPLIES.map(reply => (
                <Button
                  key={reply}
                  variant="secondary"
                  size="sm"
                  style={styles.quickButton}
                  label={reply}
                  onPress={() => handleSend(reply)}
                />
              ))}
            </ScrollView>
            {sendError ? (
              <Text style={styles.sendError}>{sendError}</Text>
            ) : null}
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={value => {
                  setText(value);
                  if (sendError) {
                    setSendError('');
                  }
                }}
                placeholder="Message"
                placeholderTextColor={COLORS.placeholder}
                multiline
                maxLength={maxLength}
                accessibilityLabel="Message"
              />
              <PressScale
                style={[styles.send, !canSend && styles.sendDisabled]}
                onPress={() => handleSend(text)}
                disabled={!canSend}
                accessibilityLabel="Send"
                accessibilityState={{ disabled: !canSend }}
              >
                <SendIcon />
              </PressScale>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  pad: { padding: 18 },
  notice: {
    textAlign: 'center',
    fontSize: 12,
    color: COLORS.muted,
    paddingVertical: 8,
    backgroundColor: COLORS.fill,
  },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 16, gap: 10, flexGrow: 1 },
  empty: {
    textAlign: 'center',
    fontSize: 14,
    color: COLORS.muted,
    marginTop: 40,
  },
  bubbleRow: { alignItems: 'flex-start', maxWidth: '82%' },
  bubbleRowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
    borderBottomLeftRadius: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  bubbleMine: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brand,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 6,
  },
  bubblePending: { opacity: 0.7 },
  body: { fontSize: 15.5, lineHeight: 21, color: COLORS.ink },
  bodyMine: { fontSize: 15.5, lineHeight: 21, color: '#FFFFFF' },
  under: { fontSize: 11.5, color: COLORS.muted, marginTop: 3 },
  underFailed: { color: COLORS.error, fontWeight: '700' },
  closed: {
    paddingTop: 14,
    paddingHorizontal: 18,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    backgroundColor: COLORS.card,
  },
  closedText: { textAlign: 'center', fontSize: 14, color: COLORS.muted },
  composer: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    backgroundColor: COLORS.card,
  },
  closesAt: {
    fontSize: 12,
    color: COLORS.muted,
    textAlign: 'center',
    marginBottom: 6,
  },
  // 4 above and below: the small buttons keep a 44 touch area.
  quick: { paddingHorizontal: 12, paddingVertical: 4, gap: 8 },
  quickButton: { backgroundColor: COLORS.brandTint },
  sendError: {
    fontSize: 13,
    color: COLORS.error,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.page,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15.5,
    color: COLORS.ink,
  },
  // Icon button: 46 round, the same height as one line of the message box.
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.gold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendDisabled: { opacity: 0.45 },
  sendArrow: {
    width: 0,
    height: 0,
    marginLeft: 4,
    borderTopWidth: 9,
    borderBottomWidth: 9,
    borderLeftWidth: 16,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: COLORS.brand,
  },
});

export default ChatScreen;
