import { API_BASE_URL, API_TIMEOUT_MS } from './baseUrl';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type QueryParams = Record<
  string,
  string | number | boolean | null | undefined
>;

export type ApiRequestOptions = {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  params?: QueryParams;
  token?: string | null;
  timeoutMs?: number;
};

export class ApiError extends Error {
  status: number;
  data: unknown;
  code?: string;
  /** `error.details` from the API, e.g. { attemptsLeft: 3 }. */
  details: Record<string, unknown> | null;

  constructor(
    message: string,
    status: number,
    data?: unknown,
    code?: string,
    details?: Record<string, unknown> | null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.code = code;
    this.details = details ?? null;
  }
}

let authToken: string | null = null;
let refreshToken: string | null = null;

export const setAuthToken = (token: string | null) => {
  authToken = token;
};

export const getAuthToken = () => authToken;

export const setRefreshToken = (token: string | null) => {
  refreshToken = token;
};

export const getRefreshToken = () => refreshToken;

type SessionHandlers = {
  /** Gets a new token pair. Resolves to the new access token, or null. */
  refresh: () => Promise<string | null>;
  /** The session is gone (signed out elsewhere, account deleted, wrong app). */
  onSessionEnded: () => void;
  /** The office blocked this account. */
  onBlocked: (message: string) => void;
  /** A step of sign-up was skipped: the API names the screen to show. */
  onAccountNotReady: (nextStep: string) => void;
};

let sessionHandlers: SessionHandlers | null = null;

export const setSessionHandlers = (handlers: SessionHandlers) => {
  sessionHandlers = handlers;
};

export const buildUrl = (endpoint: string, params?: QueryParams): string => {
  const normalizedBase = API_BASE_URL.replace(/\/+$/, '');
  const normalizedEndpoint = endpoint.startsWith('/')
    ? endpoint
    : `/${endpoint}`;

  let url = `${normalizedBase}${normalizedEndpoint}`;

  if (params) {
    const queryPairs: string[] = [];
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        queryPairs.push(
          `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
        );
      }
    });

    if (queryPairs.length > 0) {
      url += `?${queryPairs.join('&')}`;
    }
  }

  return url;
};

/** Files are sent as they are, never as JSON. */
const isRawBody = (body: unknown) =>
  (typeof FormData !== 'undefined' && body instanceof FormData) ||
  (typeof Blob !== 'undefined' && body instanceof Blob) ||
  (typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer);

async function sendRequest<TResponse>(
  endpoint: string,
  options: ApiRequestOptions,
): Promise<TResponse> {
  const {
    method = 'GET',
    body,
    headers = {},
    params,
    token,
    timeoutMs = API_TIMEOUT_MS,
  } = options;

  const url = buildUrl(endpoint, params);
  const activeToken = token !== undefined ? token : authToken;

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
    ...headers,
  };

  const raw = isRawBody(body);

  if (body !== undefined && !raw && !requestHeaders['Content-Type']) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (activeToken && !requestHeaders.Authorization) {
    requestHeaders.Authorization = `Bearer ${activeToken}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body:
        body === undefined
          ? undefined
          : raw
          ? (body as Blob)
          : JSON.stringify(body),
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    const responseData =
      response.status === 204
        ? null
        : contentType.includes('application/json')
        ? await response.json().catch(() => null)
        : await response.text().catch(() => null);

    if (!response.ok) {
      let errorMessage = `Request failed with status ${response.status}`;
      let errorCode: string | undefined;
      let errorDetails: Record<string, unknown> | null = null;

      if (typeof responseData === 'object' && responseData !== null) {
        const record = responseData as {
          message?: unknown;
          code?: unknown;
          error?: { message?: unknown; code?: unknown; details?: unknown };
        };

        if (
          record.error &&
          typeof record.error === 'object' &&
          typeof record.error.message === 'string'
        ) {
          errorMessage = record.error.message;
          if (typeof record.error.code === 'string') {
            errorCode = record.error.code;
          }
          if (
            record.error.details &&
            typeof record.error.details === 'object'
          ) {
            errorDetails = record.error.details as Record<string, unknown>;
          }
        } else if (typeof record.message === 'string') {
          errorMessage = record.message;
          if (typeof record.code === 'string') {
            errorCode = record.code;
          }
        }
      }

      throw new ApiError(
        errorMessage,
        response.status,
        responseData,
        errorCode,
        errorDetails,
      );
    }

    return responseData as TResponse;
  } catch (error: unknown) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('Request timed out. Please try again.', 408);
    }

    throw new ApiError(
      'No internet connection. Please check your network and try again.',
      0,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Tells the app about answers that change which screen must be shown. */
const reportSessionProblem = (error: ApiError) => {
  if (error.code === 'session_ended' || error.code === 'wrong_app') {
    sessionHandlers?.onSessionEnded();
  } else if (error.code === 'account_blocked') {
    sessionHandlers?.onBlocked(error.message);
  } else if (error.code === 'account_not_ready') {
    const nextStep = error.details?.nextStep;
    if (typeof nextStep === 'string') {
      sessionHandlers?.onAccountNotReady(nextStep);
    }
  }
};

export async function apiRequest<TResponse>(
  endpoint: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  const tokenUsed = authToken;
  const usesSession = options.token === undefined && tokenUsed !== null;
  try {
    return await sendRequest<TResponse>(endpoint, options);
  } catch (error: unknown) {
    if (!usesSession || !(error instanceof ApiError)) {
      throw error;
    }
    if (error.code !== 'token_expired') {
      reportSessionProblem(error);
      throw error;
    }
    // Another request may already have refreshed while this one was in flight.
    const freshToken =
      authToken !== tokenUsed ? authToken : await sessionHandlers?.refresh();
    if (!freshToken) {
      throw error;
    }
    try {
      return await sendRequest<TResponse>(endpoint, options);
    } catch (retryError: unknown) {
      if (retryError instanceof ApiError) {
        reportSessionProblem(retryError);
      }
      throw retryError;
    }
  }
}

export const apiClient = {
  get: <TResponse>(
    endpoint: string,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<TResponse>(endpoint, { ...options, method: 'GET' }),

  post: <TResponse>(
    endpoint: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<TResponse>(endpoint, { ...options, method: 'POST', body }),

  put: <TResponse>(
    endpoint: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<TResponse>(endpoint, { ...options, method: 'PUT', body }),

  patch: <TResponse>(
    endpoint: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, 'method' | 'body'>,
  ) => apiRequest<TResponse>(endpoint, { ...options, method: 'PATCH', body }),

  delete: <TResponse>(
    endpoint: string,
    options?: Omit<ApiRequestOptions, 'method'>,
  ) => apiRequest<TResponse>(endpoint, { ...options, method: 'DELETE' }),
};

/** Error text for the screen, from anything a request may throw. */
export const errorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback;
