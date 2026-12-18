import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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

/** Every uploaded file; tap to open, remove while not approved. */
export const DocumentList = ({
  documents,
  onRemove,
}: {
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
          return (
            <View key={doc.id}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <TouchableOpacity
                style={styles.row}
                onPress={() => setOpen(doc)}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.fileBadge,
                    doc.mime === 'application/pdf' && styles.fileBadgePdf,
                  ]}
                >
                  <Text
                    style={[
                      styles.fileBadgeText,
                      doc.mime === 'application/pdf' && styles.fileBadgeTextPdf,
                    ]}
                  >
                    {doc.mime === 'application/pdf' ? 'PDF' : 'IMG'}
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
