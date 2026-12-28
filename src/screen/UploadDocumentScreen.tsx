import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDay, todayYmd } from '../api';
import {
  ActionResult,
  DocumentType,
  PickedFile,
  UploadInput,
  useAppConfigStore,
} from '../store';
import DatePicker from './DatePicker';
import { pickFile, PickSource } from './filePicker';
import { Card, Field, formatBytes, SectionTitle } from './parts';
import {
  Chip,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PressScale,
  PrimaryButton,
  wideColumn,
} from './ui';

const SOURCES: { key: PickSource; title: string; hint: string }[] = [
  { key: 'camera', title: 'Take a photo', hint: 'Use the camera' },
  { key: 'library', title: 'Choose a photo', hint: 'From your gallery' },
  { key: 'pdf', title: 'Choose a PDF', hint: 'From your files' },
];

const UploadDocumentScreen = ({
  title,
  eyebrow,
  types,
  initialType,
  onUpload,
  onClose,
}: {
  title: string;
  eyebrow?: string;
  /** What can be uploaded here (from the list endpoint's `types`). */
  types: DocumentType[];
  initialType?: string;
  onUpload: (input: UploadInput) => Promise<ActionResult>;
  onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const timezone = useAppConfigStore(state => state.config.timezone);
  const [typeCode, setTypeCode] = useState(
    initialType ?? (types.length === 1 ? types[0].code : ''),
  );
  const [number, setNumber] = useState('');
  const [expiresOn, setExpiresOn] = useState<string | null>(null);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState('');
  const [isUploading, setIsUploading] = useState(false);

  const type = types.find(item => item.code === typeCode);
  /** Photos of the car and of you: the camera or the gallery, never a PDF. */
  const photoOnly = type?.photoOnly ?? false;
  const sources = photoOnly
    ? SOURCES.filter(source => source.key !== 'pdf')
    : SOURCES;
  const isImage = file?.mime.startsWith('image/');

  const choose = async (source: PickSource) => {
    setError('');
    try {
      const picked = await pickFile(source);
      if (picked) {
        setFile(picked);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not open the file.');
    }
  };

  const handleUpload = async () => {
    if (!type) {
      setError('Please choose what you are uploading.');
      return;
    }
    if (type.expires && !expiresOn) {
      setError('Please choose the expiry date.');
      return;
    }
    if (!file) {
      setError(
        photoOnly
          ? 'Please take or choose a photo.'
          : 'Please take a photo or choose a file.',
      );
      return;
    }
    setError('');
    setIsUploading(true);
    const result = await onUpload({
      type: type.code,
      number: type.number ? number : undefined,
      expiresOn: type.expires ? expiresOn ?? undefined : undefined,
      file,
      photoOnly,
    });
    setIsUploading(false);
    if (result.ok) {
      onClose();
    } else {
      setError(result.message);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title={title} eyebrow={eyebrow} onBack={onClose} />
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {!initialType && types.length > 1 ? (
            <EnterView fromY={18} style={styles.section}>
              <SectionTitle>WHAT ARE YOU UPLOADING?</SectionTitle>
              <View style={styles.chips}>
                {types.map(item => (
                  <Chip
                    key={item.code}
                    label={item.label}
                    selected={item.code === typeCode}
                    onPress={() => {
                      setTypeCode(item.code);
                      if (item.photoOnly && !isImage) {
                        setFile(null);
                      }
                      setError('');
                    }}
                  />
                ))}
              </View>
            </EnterView>
          ) : null}

          {type?.number ? (
            <EnterView key={`n-${type.code}`} fromY={18} delay={60}>
              <Field
                label="Document number"
                value={number}
                onChangeText={setNumber}
                autoCapitalize="characters"
                maxLength={60}
                placeholder="As printed on the document"
              />
            </EnterView>
          ) : null}

          {type?.expires ? (
            <EnterView key={`e-${type.code}`} fromY={18} delay={90}>
              <Card style={styles.section}>
                <View style={styles.expiryHead}>
                  <Text style={styles.expiryLabel}>Expiry date</Text>
                  <Text style={styles.expiryValue}>
                    {expiresOn ? formatDay(expiresOn) : 'Choose a date'}
                  </Text>
                </View>
                <DatePicker
                  value={expiresOn}
                  minimum={todayYmd(timezone)}
                  onChange={setExpiresOn}
                />
              </Card>
            </EnterView>
          ) : null}

          <EnterView fromY={18} delay={120} style={styles.section}>
            <SectionTitle>{photoOnly ? 'PHOTO' : 'FILE'}</SectionTitle>
            {file ? (
              <EnterView key={file.uri} fromY={10}>
                <Card style={styles.preview}>
                  {isImage ? (
                    <Image
                      source={{ uri: file.uri }}
                      style={styles.previewImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.pdf}>
                      <Text style={styles.pdfText}>PDF</Text>
                    </View>
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={styles.fileMeta}>
                      {file.size ? formatBytes(file.size) : 'Ready to upload'}
                    </Text>
                  </View>
                </Card>
              </EnterView>
            ) : null}
            <View style={styles.sources}>
              {sources.map(source => (
                <PressScale
                  key={source.key}
                  style={styles.source}
                  onPress={() => choose(source.key)}
                  disabled={isUploading}
                >
                  <Text style={styles.sourceTitle}>{source.title}</Text>
                  <Text style={styles.sourceHint}>{source.hint}</Text>
                </PressScale>
              ))}
            </View>
          </EnterView>

          {error ? <ErrorCard message={error} /> : null}

          <PrimaryButton
            tone="gold"
            label={
              file
                ? 'Upload'
                : photoOnly
                ? 'Choose a photo first'
                : 'Choose a file first'
            }
            loading={isUploading}
            disabled={!file || !type}
            onPress={handleUpload}
          />
          <Text style={styles.note}>
            The office checks every document. You will see “Being checked” until
            it is approved.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  section: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  expiryHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  expiryLabel: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  expiryValue: { fontSize: 15, fontWeight: '700', color: COLORS.brandDark },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
  previewImage: { width: 72, height: 72, borderRadius: 14 },
  pdf: {
    width: 72,
    height: 72,
    borderRadius: 14,
    backgroundColor: COLORS.errorTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdfText: { fontSize: 15, fontWeight: '800', color: COLORS.error },
  fileName: { fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  fileMeta: { fontSize: 12.5, color: COLORS.muted, marginTop: 3 },
  sources: { flexDirection: 'row', gap: 10 },
  source: {
    flex: 1,
    minHeight: 78,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
    padding: 12,
    justifyContent: 'center',
  },
  sourceTitle: { fontSize: 13.5, fontWeight: '700', color: COLORS.ink },
  sourceHint: { fontSize: 11.5, color: COLORS.muted, marginTop: 3 },
  note: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    color: COLORS.muted,
  },
});

export default UploadDocumentScreen;
