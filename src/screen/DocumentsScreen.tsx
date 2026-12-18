import React, { useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDocumentsStore } from '../store';
import {
  ComplianceList,
  ComplianceSummary,
  DocumentList,
} from './DocumentParts';
import { PlusIcon, SectionTitle } from './parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PageTransition,
  Skeleton,
  wideColumn,
} from './ui';
import UploadDocumentScreen from './UploadDocumentScreen';

/** Licence, permits and other papers of the chauffeur. */
const DocumentsScreen = ({ onBack }: { onBack: () => void }) => {
  const insets = useSafeAreaInsets();
  const documents = useDocumentsStore(state => state.documents);
  const compliance = useDocumentsStore(state => state.compliance);
  const types = useDocumentsStore(state => state.documentTypes);
  const isLoading = useDocumentsStore(state => state.isLoadingDocuments);
  const error = useDocumentsStore(state => state.documentsError);
  const fetchDocuments = useDocumentsStore(state => state.fetchDocuments);
  const uploadDocument = useDocumentsStore(state => state.uploadDocument);
  const removeDocument = useDocumentsStore(state => state.removeDocument);

  /** null = closed, '' = any type, else that type. */
  const [uploadType, setUploadType] = useState<string | null>(null);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const uploadTitle =
    types.find(type => type.code === uploadType)?.label ?? 'Upload a document';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title="My documents"
        eyebrow="Licence & permits"
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && compliance !== null}
            onRefresh={fetchDocuments}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {error ? <ErrorCard message={error} onAction={fetchDocuments} /> : null}

        {!compliance && !error ? (
          <>
            <Skeleton style={styles.skeletonShort} />
            <Skeleton style={styles.skeletonTall} />
          </>
        ) : null}

        {compliance ? (
          <EnterView fromY={18} style={styles.sections}>
            <ComplianceSummary compliance={compliance} />

            {compliance.items.length ? (
              <View style={styles.section}>
                <SectionTitle>REQUIRED BY THE OFFICE</SectionTitle>
                <ComplianceList
                  compliance={compliance}
                  documents={documents}
                  onUpload={setUploadType}
                />
              </View>
            ) : null}

            {documents.length ? (
              <View style={styles.section}>
                <SectionTitle>MY UPLOADS</SectionTitle>
                <DocumentList
                  documents={documents}
                  onRemove={async doc => {
                    const result = await removeDocument(doc.id);
                    return result.ok ? null : result.message;
                  }}
                />
              </View>
            ) : null}

            {types.length ? (
              <Button
                variant="secondary"
                fullWidth
                style={styles.add}
                icon={<PlusIcon color={COLORS.brandDark} />}
                label="Upload another document"
                onPress={() => setUploadType('')}
              />
            ) : null}
          </EnterView>
        ) : null}
      </ScrollView>

      <PageTransition
        visible={uploadType !== null}
        from="bottom"
        onBack={() => setUploadType(null)}
      >
        <UploadDocumentScreen
          key={uploadType ?? 'closed'}
          title={uploadTitle}
          eyebrow="My documents"
          types={types}
          initialType={uploadType || undefined}
          onUpload={uploadDocument}
          onClose={() => setUploadType(null)}
        />
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  // The white, dashed "add" button it always was.
  add: { backgroundColor: COLORS.card, borderStyle: 'dashed' },
  root: { flex: 1, backgroundColor: COLORS.page },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  sections: { gap: 22 },
  section: { gap: 10 },
  skeletonShort: { height: 90, borderRadius: 20 },
  skeletonTall: { height: 260, borderRadius: 20 },
});

export default DocumentsScreen;
