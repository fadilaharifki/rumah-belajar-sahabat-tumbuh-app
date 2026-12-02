const errorStatuses = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  DATABASE_UNAVAILABLE: 503,
} as const;

type ApiErrorCode = keyof typeof errorStatuses;
type ApiMeta = Record<string, unknown>;

export type ApiResponse<T, Meta extends ApiMeta = ApiMeta> =
  | { success: true; data: T; meta?: Meta }
  | { success: false; error: { code: ApiErrorCode; message: string } };

export function apiSuccess<T>(data: T, { status = 200, meta }: { status?: number; meta?: ApiMeta } = {}) {
  return Response.json({ success: true, data, meta } satisfies ApiResponse<T>, { status });
}

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export function readPagination(params: URLSearchParams) {
  const page = Number(params.get('page') ?? '1');
  const pageSize = Number(params.get('pageSize') ?? '10');
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) ||
      pageSize < 1 || pageSize > 100 || !Number.isSafeInteger(offset)) {
    return null;
  }
  return { page, pageSize, offset };
}

export function apiPaginated<T>(
  data: T[],
  { page, pageSize, total }: Pick<Pagination, 'page' | 'pageSize' | 'total'>,
  meta?: ApiMeta
) {
  const totalPages = Math.ceil(total / pageSize);
  const pagination: Pagination = {
    page, pageSize, total, totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: totalPages > 0 && page > 1,
  };
  return apiSuccess(data, { meta: { ...meta, pagination } });
}

export function apiError(code: ApiErrorCode, message: string, headers?: HeadersInit) {
  return Response.json(
    { success: false, error: { code, message } } satisfies ApiResponse<never>,
    { status: errorStatuses[code], headers }
  );
}

const connectionErrorCodes = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN',
  'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE', 'CONNECT_TIMEOUT', 'CONNECTION_CLOSED',
  '08000', '08001', '08003', '08006', '57P01', '57P02', '57P03', '53300',
]);

export function handleApiError(error: unknown, {
  context,
  message = 'Terjadi kesalahan pada server.',
  database = false,
  databaseMessage = 'Database sedang tidak tersedia. Coba lagi sebentar.',
  conflictMessage,
}: {
  context: string;
  message?: string;
  database?: boolean;
  databaseMessage?: string;
  conflictMessage?: string;
}) {
  const codes: string[] = [];
  const seen = new Set<object>();

  while (error && typeof error === 'object' && !seen.has(error)) {
    seen.add(error);
    if ('code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code)) {
      codes.push(error.code);
    }
    error = 'cause' in error ? error.cause : undefined;
  }

  console.error(context, { codes });

  if (database && codes.some((code) => connectionErrorCodes.has(code))) {
    return apiError('DATABASE_UNAVAILABLE', databaseMessage);
  }
  if (conflictMessage && codes.some((code) => code === '23505' || code === '23503')) {
    return apiError('CONFLICT', conflictMessage);
  }
  return apiError('INTERNAL_ERROR', message);
}
