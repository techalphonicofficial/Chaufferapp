// Camera, photo library and PDF picking for document uploads.
import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import {
  Asset,
  ImagePickerResponse,
  launchCamera,
  launchImageLibrary,
} from 'react-native-image-picker';
import type { PickedFile } from '../store';

export type PickSource = 'camera' | 'library' | 'pdf';

/** Big enough to read a licence, small enough to upload on mobile data. */
const PHOTO_OPTIONS = {
  mediaType: 'photo' as const,
  quality: 0.8 as const,
  maxWidth: 2200,
  maxHeight: 2200,
  // iPhone photos are HEIC: ask for a JPG copy the API accepts.
  assetRepresentationMode: 'compatible' as const,
  selectionLimit: 1,
};

const fromAsset = (asset?: Asset): PickedFile | null =>
  asset?.uri
    ? {
        uri: asset.uri,
        name: asset.fileName ?? 'photo.jpg',
        mime: asset.type ?? 'image/jpeg',
        size: asset.fileSize ?? null,
      }
    : null;

const fromImageResponse = (response: ImagePickerResponse) => {
  if (response.didCancel) {
    return null;
  }
  if (response.errorCode) {
    throw new Error(
      response.errorCode === 'camera_unavailable'
        ? 'The camera is not available on this phone.'
        : response.errorCode === 'permission'
        ? 'Please allow camera and photo access in your phone settings.'
        : response.errorMessage || 'Could not open the picture.',
    );
  }
  return fromAsset(response.assets?.[0]);
};

/** The chosen file, or null when the user cancelled. Throws with a message. */
export const pickFile = async (
  source: PickSource,
): Promise<PickedFile | null> => {
  if (source === 'camera') {
    return fromImageResponse(
      await launchCamera({ ...PHOTO_OPTIONS, saveToPhotos: false }),
    );
  }
  if (source === 'library') {
    return fromImageResponse(await launchImageLibrary(PHOTO_OPTIONS));
  }
  try {
    const [file] = await pick({
      type: [types.pdf],
      allowMultiSelection: false,
    });
    return {
      uri: file.uri,
      name: file.name ?? 'document.pdf',
      mime: file.type ?? 'application/pdf',
      size: file.size ?? null,
    };
  } catch (err: unknown) {
    if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw new Error('Could not open the file. Please try again.');
  }
};
