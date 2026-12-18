import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS, resolveMediaUrl } from '../api';
import type {
  ActionResult,
  CarInput,
  CarWithDocuments,
  Compliance,
  DocumentType,
  DriverDocument,
  UploadInput,
} from './types';

export type VehicleType = {
  id: string;
  name: string;
  category: 'sedan' | 'suv' | 'van' | 'luxury';
  photoUrl: string | null;
  passengers: number;
  suitcases: number;
};

const UPLOAD_TIMEOUT_MS = 90000;

/** Text for an upload, car or document error, from its API code. */
export const describeFileError = (err: unknown, fallback: string): string => {
  if (!(err instanceof ApiError)) {
    return err instanceof Error && err.message ? err.message : fallback;
  }
  switch (err.code) {
    case 'file_too_big': {
      const limit = Number(err.details?.limitMb);
      return Number.isFinite(limit)
        ? `This file is too big. The limit is ${limit} MB.`
        : 'This file is too big. Please choose a smaller one.';
    }
    case 'file_type_not_allowed':
      return 'Please choose a photo (JPG, PNG, WebP) or a PDF.';
    case 'expiry_required':
      return 'Please choose the expiry date.';
    case 'already_expired':
      return 'This document has already expired. Please upload a valid one.';
    case 'image_damaged':
      return 'This picture could not be read. Please take it again.';
    case 'upload_interrupted':
      return 'The upload was interrupted. Please try again.';
    case 'plate_taken':
      return 'A car with this plate is already registered.';
    case 'vehicle_type_invalid':
      return 'Please choose a vehicle type.';
    case 'document_approved':
      return 'An approved document cannot be removed.';
    case 'vehicle_approved':
      return 'An approved car cannot be removed. Please call the office.';
    default:
      return err.message || fallback;
  }
};

const failure = (err: unknown, fallback: string): ActionResult => ({
  ok: false,
  code: err instanceof ApiError ? err.code ?? null : null,
  message: describeFileError(err, fallback),
  details: err instanceof ApiError ? err.details : null,
});

/** The picked file's bytes, sent as the request body. */
export const uploadFile = async (endpoint: string, input: UploadInput) => {
  const fileResponse = await fetch(input.file.uri);
  const blob = await fileResponse.blob();
  return apiClient.post<{ data: DriverDocument }>(endpoint, blob, {
    params: {
      type: input.type,
      number: input.number?.trim() || undefined,
      expiresOn: input.expiresOn || undefined,
    },
    headers: { 'Content-Type': 'application/octet-stream' },
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
};

type DocumentsStoreState = {
  documents: DriverDocument[];
  compliance: Compliance | null;
  documentTypes: DocumentType[];
  isLoadingDocuments: boolean;
  documentsError: string | null;

  cars: CarWithDocuments[];
  defaultCarId: string | null;
  /** false = a team member: only the car their Lead gave them, read only. */
  canAddCars: boolean;
  carDocumentTypes: DocumentType[];
  isLoadingCars: boolean;
  carsLoaded: boolean;
  carsError: string | null;

  vehicleTypes: VehicleType[];

  fetchDocuments: () => Promise<void>;
  uploadDocument: (input: UploadInput) => Promise<ActionResult>;
  removeDocument: (id: string) => Promise<ActionResult>;

  fetchCars: () => Promise<void>;
  addCar: (input: CarInput) => Promise<ActionResult>;
  editCar: (id: string, input: Partial<CarInput>) => Promise<ActionResult>;
  removeCar: (id: string) => Promise<ActionResult>;
  setDefaultCar: (id: string | null) => Promise<ActionResult>;
  uploadCarDocument: (
    carId: string,
    input: UploadInput,
  ) => Promise<ActionResult>;
  fetchVehicleTypes: () => Promise<void>;
  reset: () => void;
};

export const useDocumentsStore = create<DocumentsStoreState>((set, get) => ({
  documents: [],
  compliance: null,
  documentTypes: [],
  isLoadingDocuments: false,
  documentsError: null,

  cars: [],
  defaultCarId: null,
  canAddCars: true,
  carDocumentTypes: [],
  isLoadingCars: false,
  carsLoaded: false,
  carsError: null,

  vehicleTypes: [],

  fetchDocuments: async () => {
    set({ isLoadingDocuments: true, documentsError: null });
    try {
      const response = await apiClient.get<{
        data: DriverDocument[];
        compliance: Compliance;
        types: DocumentType[];
      }>(ENDPOINTS.ME.DOCUMENTS);
      set({
        documents: response.data,
        compliance: response.compliance,
        documentTypes: response.types,
        isLoadingDocuments: false,
      });
    } catch (err: unknown) {
      set({
        isLoadingDocuments: false,
        documentsError: describeFileError(
          err,
          'Could not load your documents.',
        ),
      });
    }
  },

  uploadDocument: async input => {
    try {
      await uploadFile(ENDPOINTS.ME.DOCUMENTS, input);
      await get().fetchDocuments();
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not upload the document.');
    }
  },

  removeDocument: async id => {
    try {
      await apiClient.delete<void>(ENDPOINTS.ME.document(id));
      await Promise.all([get().fetchDocuments(), get().fetchCars()]);
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not remove the document.');
    }
  },

  fetchCars: async () => {
    set({ isLoadingCars: true, carsError: null });
    try {
      const response = await apiClient.get<{
        data: CarWithDocuments[];
        defaultCarId: string | null;
        canAddCars?: boolean;
        types: DocumentType[];
      }>(ENDPOINTS.ME.CARS);
      set({
        cars: response.data,
        defaultCarId: response.defaultCarId,
        canAddCars: response.canAddCars ?? true,
        carDocumentTypes: response.types,
        isLoadingCars: false,
        carsLoaded: true,
      });
    } catch (err: unknown) {
      set({
        isLoadingCars: false,
        carsLoaded: true,
        carsError: describeFileError(err, 'Could not load your cars.'),
      });
    }
  },

  addCar: async input => {
    try {
      await apiClient.post(ENDPOINTS.ME.CARS, input);
      await get().fetchCars();
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not add the car.');
    }
  },

  editCar: async (id, input) => {
    try {
      await apiClient.patch(ENDPOINTS.ME.car(id), input);
      await get().fetchCars();
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not save the car.');
    }
  },

  removeCar: async id => {
    try {
      await apiClient.delete<void>(ENDPOINTS.ME.car(id));
      await get().fetchCars();
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not remove the car.');
    }
  },

  setDefaultCar: async id => {
    const before = get().defaultCarId;
    set({ defaultCarId: id });
    try {
      await apiClient.put<void>(ENDPOINTS.ME.DEFAULT_CAR, { carId: id });
      return { ok: true };
    } catch (err: unknown) {
      set({ defaultCarId: before });
      return failure(err, 'Could not change your default car.');
    }
  },

  uploadCarDocument: async (carId, input) => {
    try {
      await uploadFile(ENDPOINTS.ME.carDocuments(carId), input);
      await get().fetchCars();
      return { ok: true };
    } catch (err: unknown) {
      return failure(err, 'Could not upload the document.');
    }
  },

  fetchVehicleTypes: async () => {
    if (get().vehicleTypes.length) {
      return;
    }
    try {
      const response = await apiClient.get<{ data: VehicleType[] }>(
        ENDPOINTS.PUBLIC.VEHICLES,
        { token: null },
      );
      set({
        vehicleTypes: response.data.map(vehicle => ({
          ...vehicle,
          photoUrl: resolveMediaUrl(vehicle.photoUrl),
        })),
      });
    } catch {
      // The car form shows a retry.
    }
  },

  reset: () =>
    set({
      documents: [],
      compliance: null,
      documentTypes: [],
      cars: [],
      defaultCarId: null,
      canAddCars: true,
      carDocumentTypes: [],
      carsLoaded: false,
    }),
}));
