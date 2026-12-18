import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { buildUrl, ENDPOINTS, formatDay, getAuthToken } from '../../api';
import type { DriverDocument } from '../../store';
import { formatBytes, StatusPill, Tone } from '../parts';
import { BottomSheet, Button, COLORS, PrimaryButton } from '../ui';

const DOC_STATUS: Record<
  DriverDocument['status'],
  { label: string; tone: Tone }
> = {
  pending: { label: 'Being checked', tone: 'dark' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
};

/**
 * A team member's uploads, like My documents: tap to see it, remove while
 * not approved. Pictures load from the team file endpoint.
 */
const MemberDocumentList = ({
  memberId,
  documents,
  onRemove,
}: {
  memberId: string;
  documents: DriverDocument[];
  onRemove: (doc: DriverDocument) => Promise<string | null>;
}) => {
  const [open, setOpen] = useState<DriverDocument | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  const close = () => {
    setOpen(null);
    setError('');
    setImageFailed(false);
  };

  return (
    <>
      <View style={styles.group}>
        {documents.map((doc, index) => {
          const status = DOC_STATUS[doc.status];
          const isPdf = doc.mime === 'application/pdf';
          return (
            <View key={doc.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <TouchableOpacity
                style={styles.row}
                onPress={() => setOpen(doc)}
                activeOpacity={0.75}
              >
                <View style={[styles.badge, isPdf && styles.badgePdf]}>
                  <Text
                    style={[styles.badgeText, isPdf && styles.badgeTextPdf]}
                  >
                    {isPdf ? 'PDF' : 'IMG'}
                  </Text>
                </View>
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

      <BottomSheet visible={open !== null} onBack={close} scroll>
        {open ? (
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{open.label}</Text>
            {open.status === 'rejected' && open.rejectionReason ? (
              <Text style={styles.reason}>
                Office: “{open.rejectionReason}”
              </Text>
            ) : null}
            {open.mime.startsWith('image/') && !imageFailed ? (
              <View style={styles.previewBox}>
                <ActivityIndicator
                  color={COLORS.brandDark}
                  style={StyleSheet.absoluteFill}
                />
                <Image
                  source={{
                    uri: buildUrl(
                      ENDPOINTS.TEAM.memberDocumentFile(memberId, open.id),
                    ),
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
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {open.status !== 'approved' ? (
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
    </>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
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
  error: { color: COLORS.error, fontSize: 12.5, marginTop: 4 },
  reason: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.error,
    fontStyle: 'italic',
  },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgePdf: { backgroundColor: COLORS.errorTint },
  badgeText: { fontSize: 11, fontWeight: '800', color: COLORS.brandDark },
  badgeTextPdf: { color: COLORS.error },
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

export default MemberDocumentList;
