import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageStyle,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { buildUrl, ENDPOINTS, formatDay, getAuthToken } from '../api';
import type { Compliance, DriverDocument } from '../store';
import {
  CheckIcon,
  COMPLIANCE_TEXT,
  formatBytes,
  PlusIcon,
  StatusPill,
  Tone,
} from './parts';
import { BottomSheet, Button, COLORS, PrimaryButton } from './ui';

const DOC_STATUS: Record<
  DriverDocument['status'],
  { label: string; tone: Tone }
> = {
  pending: { label: 'Being checked', tone: 'dark' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
};

/** An uploaded image, loaded with the sign-in (same as the preview). */
export const DocumentPhoto = ({
  id,
  style,
  onError,
}: {
  id: string;
  style: StyleProp<ImageStyle>;
  onError?: () => void;
}) => (
  <Image
    source={{
      uri: buildUrl(ENDPOINTS.ME.documentFile(id)),
      headers: {
        Authorization: `Bearer ${getAuthToken() ?? ''}`,
        'ngrok-skip-browser-warning': 'true',
      },
    }}
    style={style}
    resizeMode="cover"
    onError={onError}
  />
);

/** The document types that are photos of the car: outside first. */
export const CAR_PHOTO_TYPES = ['exterior_photo', 'interior_photo'];

/** The car's photos (never its papers, never a rejected photo). */
export const carPhotos = (documents: DriverDocument[]) =>
  documents
    .filter(
      doc => CAR_PHOTO_TYPES.includes(doc.type) && doc.status !== 'rejected',
    )
    .sort(
      (a, b) =>
        CAR_PHOTO_TYPES.indexOf(a.type) - CAR_PHOTO_TYPES.indexOf(b.type),
    );

/** A small photo that falls back to a plain tile when it cannot load. */
const Thumb = ({ doc }: { doc: DriverDocument }) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={styles.fileBadge}>
        <Text style={styles.fileBadgeText}>IMG</Text>
      </View>
    );
  }
  return (
    <DocumentPhoto
      id={doc.id}
      style={styles.thumb}
      onError={() => setFailed(true)}
    />
  );
};

/** One photo of the strip; it hides itself when it cannot load. */
const StripPhoto = ({
  doc,
  single,
}: {
  doc: DriverDocument;
  single: boolean;
}) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return null;
  }
  return (
    <View style={[styles.stripItem, single && styles.stripItemSingle]}>
      <DocumentPhoto
        id={doc.id}
        style={styles.stripPhoto}
        onError={() => setFailed(true)}
      />
      <Text style={styles.stripLabel} numberOfLines={1}>
        {doc.label}
      </Text>
    </View>
  );
};

/** The car's photos side by side (nothing when there are none). */
export const CarPhotoStrip = ({
  documents,
}: {
  documents: DriverDocument[];
}) => {
  const photos = carPhotos(documents);
  if (!photos.length) {
    return null;
  }
  if (photos.length === 1) {
    return <StripPhoto doc={photos[0]} single />;
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.strip}
    >
      {photos.map(doc => (
        <StripPhoto key={doc.id} doc={doc} single={false} />
      ))}
    </ScrollView>
  );
};

/** "3 of 4 ready" ring-less summary bar. */
export const ComplianceSummary = ({
  compliance,
}: {
  compliance: Compliance;
}) => {
  const total = compliance.items.length;
  const ready = compliance.items.filter(item => item.state === 'ok').length;
  const share = total ? ready / total : 1;
  return (
    <View
      style={[styles.summary, compliance.ok && styles.summaryOk]}
      accessibilityLabel={`${ready} of ${total} required documents approved`}
    >
      <View style={styles.summaryTop}>
        <Text style={styles.summaryTitle}>
          {compliance.ok
            ? 'All required documents approved'
            : `${ready} of ${total} required documents approved`}
        </Text>
        {compliance.ok ? <CheckIcon /> : null}
      </View>
      <View style={styles.bar}>
        <View
          style={[
            styles.barFill,
            { width: `${Math.round(share * 100)}%` },
            compliance.ok && styles.barFillOk,
          ]}
        />
      </View>
    </View>
  );
};

/** The documents the office requires, with what to do for each. */
export const ComplianceList = ({
  compliance,
  documents,
  onUpload,
}: {
  compliance: Compliance;
  documents: DriverDocument[];
  onUpload: (type: string) => void;
}) => (
  <View style={styles.group}>
    {compliance.items.map((item, index) => {
      const state = COMPLIANCE_TEXT[item.state];
      const latest = documents
        .filter(doc => doc.type === item.type)
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0];
      const action =
        item.state === 'missing'
          ? 'Upload'
          : item.state === 'rejected'
          ? 'Upload again'
          : item.state === 'expired' || item.state === 'expiring'
          ? 'Upload new'
          : null;
      return (
        <View key={item.type}>
          {index > 0 ? <View style={styles.divider} /> : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{item.label}</Text>
              <StatusPill
                label={state.label}
                tone={state.tone}
                style={styles.pill}
              />
              {item.state === 'rejected' && latest?.rejectionReason ? (
                <Text style={styles.reason}>“{latest.rejectionReason}”</Text>
              ) : null}
              {item.expiresOn ? (
                <Text
                  style={[
                    styles.rowMeta,
                    item.state === 'expired' && styles.metaError,
                    item.state === 'expiring' && styles.metaWarning,
                  ]}
                >
                  {item.state === 'expired' ? 'Expired on ' : 'Expires on '}
                  {formatDay(item.expiresOn)}
                </Text>
              ) : null}
            </View>
            {action ? (
              <Button
                variant="dark"
                size="sm"
                label={action}
                accessibilityLabel={`${action} ${item.label}`}
                onPress={() => onUpload(item.type)}
              />
            ) : item.state === 'ok' ? (
              <View style={styles.okBadge}>
                <CheckIcon />
              </View>
            ) : null}
          </View>
        </View>
      );
    })}
  </View>
);

/** One upload, big; remove it while it is not approved. */
export const DocumentSheet = ({
  doc: open,
  onRemove,
  onClose,
}: {
  doc: DriverDocument | null;
  /** Left out = only look. Returns the error to show, or null. */
  onRemove?: (doc: DriverDocument) => Promise<string | null>;
  onClose: () => void;
}) => {
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  const close = () => {
    onClose();
    setError('');
    setImageFailed(false);
  };

  return (
    <BottomSheet visible={open !== null} onBack={close} scroll>
      {open ? (
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{open.label}</Text>
          {open.status === 'rejected' && open.rejectionReason ? (
            <Text style={styles.reason}>Office: “{open.rejectionReason}”</Text>
          ) : null}
          {open.mime.startsWith('image/') && !imageFailed ? (
            <View style={styles.previewBox}>
              <ActivityIndicator
                color={COLORS.brandDark}
                style={StyleSheet.absoluteFill}
              />
              <Image
                source={{
                  uri: buildUrl(ENDPOINTS.ME.documentFile(open.id)),
                  headers: {
                    Authorization: `Bearer ${getAuthToken() ?? ''}`,
                    'ngrok-skip-browser-warning': 'true',
                  },
                }}
                style={styles.preview}
                resizeMode="contain"
                onError={() => setImageFailed(true)}
              />
            </View>
          ) : (
            <Text style={styles.rowMeta}>
              {open.mime === 'application/pdf'
                ? 'PDF uploaded. The office can open it in the admin panel.'
                : 'The preview could not be loaded.'}
            </Text>
          )}
          {error ? <Text style={styles.metaError}>{error}</Text> : null}
          {onRemove && open.status !== 'approved' ? (
            <PrimaryButton
              tone="danger"
              label="Remove this upload"
              loading={isRemoving}
              onPress={async () => {
                setIsRemoving(true);
                const message = await onRemove(open);
                setIsRemoving(false);
                if (message) {
                  setError(message);
                } else {
                  close();
                }
              }}
            />
          ) : null}
          <Button variant="text" size="sm" label="Close" onPress={close} />
        </View>
      ) : null}
    </BottomSheet>
  );
};

/** One photo of the car with what the office says about it. */
const PhotoTile = ({
  doc,
  onPress,
}: {
  doc: DriverDocument;
  onPress: () => void;
}) => {
  const [failed, setFailed] = useState(false);
  const status = DOC_STATUS[doc.status];
  return (
    <TouchableOpacity
      style={styles.tile}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${doc.label}, ${status.label}`}
    >
      {failed ? (
        <View style={[styles.tilePhoto, styles.tileCenter]}>
          <Text style={styles.fileBadgeText}>IMG</Text>
        </View>
      ) : (
        <DocumentPhoto
          id={doc.id}
          style={styles.tilePhoto}
          onError={() => setFailed(true)}
        />
      )}
      <StatusPill label={status.label} tone={status.tone} />
      {doc.status === 'rejected' && doc.rejectionReason ? (
        <Text style={styles.tileReason}>“{doc.rejectionReason}”</Text>
      ) : null}
    </TouchableOpacity>
  );
};

const PHOTO_GROUPS = [
  { type: 'exterior_photo', title: 'Outside' },
  { type: 'interior_photo', title: 'Inside' },
];

/** The photos customers see before the trip: outside and inside. */
export const CarPhotoGroups = ({
  documents,
  canAdd,
  onAdd,
  onOpen,
}: {
  documents: DriverDocument[];
  /** Which photo types can be uploaded; empty = only look. */
  canAdd: string[];
  onAdd: (type: string) => void;
  /** Show it big: the page draws the DocumentSheet, outside its scroll. */
  onOpen: (doc: DriverDocument) => void;
}) => {
  const photos = documents
    .filter(doc => CAR_PHOTO_TYPES.includes(doc.type))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  const seen = photos.some(doc => doc.status === 'approved');

  return (
    <View style={[styles.group, styles.photoCard]}>
      {canAdd.length && !seen ? (
        <Text style={styles.photoWarning}>
          Customers cannot see your car yet. Add a photo.
        </Text>
      ) : null}
      {PHOTO_GROUPS.map(group => {
        const items = photos.filter(doc => doc.type === group.type);
        const adding = canAdd.includes(group.type);
        return (
          <View key={group.type} style={styles.photoGroup}>
            <Text style={styles.rowTitle}>{group.title}</Text>
            {items.length || adding ? (
              <View style={styles.tiles}>
                {items.map(doc => (
                  <PhotoTile
                    key={doc.id}
                    doc={doc}
                    onPress={() => onOpen(doc)}
                  />
                ))}
                {adding ? (
                  <TouchableOpacity
                    style={styles.tile}
                    onPress={() => onAdd(group.type)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Add photo, ${group.title}`}
                  >
                    <View
                      style={[
                        styles.tilePhoto,
                        styles.tileCenter,
                        styles.tileAdd,
                      ]}
                    >
                      <PlusIcon color={COLORS.brandDark} />
                      <Text style={styles.tileAddText}>Add photo</Text>
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <Text style={styles.rowMeta}>No photo yet</Text>
            )}
          </View>
        );
      })}
      {canAdd.length ? (
        <Text style={styles.photoHint}>
          Outside: the whole car. Inside: the back seats, clean and empty.
        </Text>
      ) : null}
    </View>
  );
};

/** Every uploaded file; tap to open, remove while not approved. */
export const DocumentList = ({
  documents,
  onRemove,
}: {
  documents: DriverDocument[];
  onRemove: (doc: DriverDocument) => Promise<string | null>;
}) => {
  const [open, setOpen] = useState<DriverDocument | null>(null);

  return (
    <>
      <View style={styles.group}>
        {documents.map((doc, index) => {
          const status = DOC_STATUS[doc.status];
          return (
            <View key={doc.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <TouchableOpacity
                style={styles.row}
                onPress={() => setOpen(doc)}
                activeOpacity={0.75}
              >
                {doc.mime.startsWith('image/') ? (
                  <Thumb doc={doc} />
                ) : (
                  <View
                    style={[
                      styles.fileBadge,
                      doc.mime === 'application/pdf' && styles.fileBadgePdf,
                    ]}
                  >
                    <Text
                      style={[
                        styles.fileBadgeText,
                        doc.mime === 'application/pdf' &&
                          styles.fileBadgeTextPdf,
                      ]}
                    >
                      {doc.mime === 'application/pdf' ? 'PDF' : 'FILE'}
                    </Text>
                  </View>
                )}
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {doc.label}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {[
                      doc.number,
                      doc.expiresOn ? `exp. ${formatDay(doc.expiresOn)}` : null,
                      formatBytes(doc.sizeBytes),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <StatusPill
                  label={doc.expired ? 'Expired' : status.label}
                  tone={doc.expired ? 'error' : status.tone}
                />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      <DocumentSheet
        doc={open}
        onRemove={onRemove}
        onClose={() => setOpen(null)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  summary: {
    backgroundColor: COLORS.brandTint,
    borderWidth: 1,
    borderColor: COLORS.brandBorder,
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  summaryOk: { backgroundColor: '#E7F6EC', borderColor: '#BFE5CB' },
  summaryTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: COLORS.ink },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.07)',
    overflow: 'hidden',
  },
  barFill: { height: 6, borderRadius: 3, backgroundColor: COLORS.gold },
  barFillOk: { backgroundColor: COLORS.success },
  group: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: '#EFEAE0', marginHorizontal: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowTitle: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  rowMeta: { fontSize: 12.5, color: COLORS.muted, marginTop: 4 },
  metaError: { color: COLORS.error, fontSize: 12.5, marginTop: 4 },
  metaWarning: { color: '#B45309' },
  pill: { marginTop: 6 },
  reason: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.error,
    marginTop: 6,
    fontStyle: 'italic',
  },
  okBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E7F6EC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fileBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumb: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.fill,
  },
  photoCard: { padding: 16, gap: 16 },
  photoGroup: { gap: 10 },
  photoWarning: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: '#B45309',
    backgroundColor: '#FFF4E0',
    borderRadius: 14,
    padding: 12,
  },
  photoHint: { fontSize: 12.5, lineHeight: 18, color: COLORS.muted },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: 128, gap: 6, alignItems: 'flex-start' },
  tilePhoto: {
    width: 128,
    height: 92,
    borderRadius: 14,
    backgroundColor: COLORS.fill,
  },
  tileCenter: { justifyContent: 'center', alignItems: 'center', gap: 6 },
  tileAdd: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.brandBorder,
    backgroundColor: COLORS.brandTint,
  },
  tileAddText: { fontSize: 12.5, fontWeight: '700', color: COLORS.brandDark },
  tileReason: { fontSize: 12, lineHeight: 16, color: COLORS.error },
  strip: { gap: 10 },
  stripItem: {
    width: 170,
    height: 116,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: COLORS.fill,
  },
  stripItemSingle: { width: '100%', height: undefined, aspectRatio: 16 / 9 },
  stripPhoto: { width: '100%', height: '100%' },
  stripLabel: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    maxWidth: '85%',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  fileBadgePdf: { backgroundColor: COLORS.errorTint },
  fileBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.brandDark },
  fileBadgeTextPdf: { color: COLORS.error },
  sheet: { gap: 12 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
  previewBox: {
    height: 260,
    borderRadius: 16,
    backgroundColor: COLORS.fill,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  preview: { width: '100%', height: '100%' },
});
