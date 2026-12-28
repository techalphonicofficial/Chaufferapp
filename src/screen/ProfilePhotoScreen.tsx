import React, { useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { resolveMediaUrl } from '../api';
import {
  DriverDocument,
  PickedFile,
  useAuthStore,
  useDocumentsStore,
} from '../store';
import { DocumentPhoto } from './DocumentParts';
import { pickFile, PickSource } from './filePicker';
import { Card, initialsOf, StatusPill, Tone } from './parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PrimaryButton,
  wideColumn,
} from './ui';

const PHOTO_TYPE = 'profile_photo';
const BIG = 184;

/** What the office says about the newest photo of the chauffeur. */
export const profilePhotoState = (
  documents: DriverDocument[],
  avatarUrl?: string | null,
): {
  latest: DriverDocument | null;
  state: 'none' | DriverDocument['status'];
  text: string;
} => {
  const latest =
    documents
      .filter(doc => doc.type === PHOTO_TYPE)
      .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0] ?? null;
  const state = latest?.status ?? (avatarUrl ? 'approved' : 'none');
  const text = {
    none: 'Add your photo. Customers see who is coming.',
    pending: 'Being checked by the office',
    approved: 'Customers see this photo',
    rejected: latest?.rejectionReason
      ? `Take a new photo: “${latest.rejectionReason}”`
      : 'Take a new photo',
  }[state];
  return { latest, state, text };
};

/** The approved photo, or the initials while there is none. */
export const ProfileAvatar = ({
  name,
  avatarUrl,
  size,
}: {
  name: string;
  avatarUrl?: string | null;
  size: number;
}) => {
  const url = resolveMediaUrl(avatarUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.avatar, round]}>
      {url && url !== failedUrl ? (
        <Image
          source={{ uri: url }}
          style={round}
          resizeMode="cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <Text style={[styles.initials, { fontSize: size * 0.35 }]}>
          {initialsOf(name)}
        </Text>
      )}
    </View>
  );
};

/** A small camera drawn with views (the app has no icon library). */
export const CameraIcon = () => (
  <View style={styles.camera}>
    <View style={styles.cameraTop} />
    <View style={styles.cameraBody}>
      <View style={styles.cameraLens} />
    </View>
  </View>
);

const PILLS: Record<DriverDocument['status'], { label: string; tone: Tone }> = {
  pending: { label: 'Being checked by the office', tone: 'dark' },
  approved: { label: 'Customers see this photo', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
};

/** The chauffeur's own photo: customers see who is coming. */
const ProfilePhotoScreen = ({ onBack }: { onBack: () => void }) => {
  const insets = useSafeAreaInsets();
  const account = useAuthStore(state => state.account);
  const loadAccount = useAuthStore(state => state.loadAccount);
  const documents = useDocumentsStore(state => state.documents);
  const isLoading = useDocumentsStore(state => state.isLoadingDocuments);
  const fetchDocuments = useDocumentsStore(state => state.fetchDocuments);
  const uploadDocument = useDocumentsStore(state => state.uploadDocument);

  const [file, setFile] = useState<PickedFile | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDocuments();
    loadAccount();
  }, [fetchDocuments, loadAccount]);

  const name = account?.name?.trim() || 'Chauffeur';
  const { latest, state } = profilePhotoState(documents, account?.avatarUrl);

  const choose = async (source: PickSource) => {
    setError('');
    try {
      const picked = await pickFile(source);
      if (picked) {
        setFile(picked);
        setSendFailed(false);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Could not open the picture.',
      );
    }
  };

  const send = async () => {
    if (!file) {
      return;
    }
    setError('');
    setIsSending(true);
    const result = await uploadDocument({
      type: PHOTO_TYPE,
      file,
      photoOnly: true,
    });
    setIsSending(false);
    if (result.ok) {
      setFile(null);
      setSendFailed(false);
      loadAccount();
    } else {
      // The picture stays: only the sending is tried again.
      setSendFailed(true);
      setError(result.message);
    }
  };

  const takeLabel =
    state === 'rejected'
      ? 'Take a new photo'
      : state === 'none'
      ? 'Take a photo'
      : 'Change photo';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title="My photo" eyebrow="Profile" onBack={onBack} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={() => {
              fetchDocuments();
              loadAccount();
            }}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        <EnterView fromY={18}>
          <Card style={styles.card}>
            <TouchableOpacity
              onPress={() => choose('camera')}
              disabled={isSending}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={takeLabel}
            >
              {file ? (
                <Image
                  source={{ uri: file.uri }}
                  style={styles.big}
                  resizeMode="cover"
                />
              ) : latest && !account?.avatarUrl && state === 'pending' ? (
                <DocumentPhoto id={latest.id} style={styles.big} />
              ) : (
                <ProfileAvatar
                  name={name}
                  avatarUrl={account?.avatarUrl}
                  size={BIG}
                />
              )}
              <View style={styles.cameraButton}>
                <CameraIcon />
              </View>
            </TouchableOpacity>

            {file ? (
              <Text style={styles.text}>
                This is how customers will see your photo.
              </Text>
            ) : state === 'none' ? (
              <Text style={styles.text}>
                Add your photo. Customers see who is coming.
              </Text>
            ) : (
              <StatusPill
                label={PILLS[state].label}
                tone={PILLS[state].tone}
                style={styles.pill}
              />
            )}
            {!file && state === 'pending' && account?.avatarUrl ? (
              <Text style={styles.hint}>
                Customers see your old photo until the new one is approved.
              </Text>
            ) : null}
            {!file && state === 'rejected' && latest?.rejectionReason ? (
              <Text style={styles.reason}>
                Office: “{latest.rejectionReason}”
              </Text>
            ) : null}
          </Card>
        </EnterView>

        {error ? <ErrorCard message={error} /> : null}

        {file ? (
          <View style={styles.buttons}>
            <PrimaryButton
              tone="gold"
              label={sendFailed ? 'Try again' : 'Send photo'}
              loading={isSending}
              onPress={send}
            />
            <Button
              variant="secondary"
              fullWidth
              label="Take another photo"
              disabled={isSending}
              onPress={() => choose('camera')}
            />
            <Button
              variant="text"
              size="sm"
              label="Cancel"
              disabled={isSending}
              onPress={() => {
                setFile(null);
                setSendFailed(false);
                setError('');
              }}
            />
          </View>
        ) : (
          <View style={styles.buttons}>
            <PrimaryButton
              tone="gold"
              label={takeLabel}
              onPress={() => choose('camera')}
            />
            <Button
              variant="secondary"
              fullWidth
              label="Choose from gallery"
              onPress={() => choose('library')}
            />
          </View>
        )}

        <Text style={styles.hint}>
          Your face, looking at the camera, good light, no sunglasses. Customers
          see this photo.
        </Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  card: { alignItems: 'center', gap: 16, paddingVertical: 28 },
  avatar: {
    backgroundColor: COLORS.gold,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  initials: { fontWeight: '800', color: COLORS.ink },
  big: {
    width: BIG,
    height: BIG,
    borderRadius: BIG / 2,
    backgroundColor: COLORS.fill,
  },
  cameraButton: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: COLORS.card,
    backgroundColor: COLORS.goldLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  camera: { alignItems: 'center' },
  cameraTop: {
    width: 8,
    height: 3,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    backgroundColor: COLORS.ink,
  },
  cameraBody: {
    width: 20,
    height: 13,
    borderRadius: 3,
    backgroundColor: COLORS.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cameraLens: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    textAlign: 'center',
    color: COLORS.ink,
  },
  pill: { alignSelf: 'center' },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: COLORS.muted,
  },
  reason: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    color: COLORS.error,
  },
  buttons: { gap: 12 },
});

export default ProfilePhotoScreen;
