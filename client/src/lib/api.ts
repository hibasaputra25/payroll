export class ApiClientError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

type Options = {
  method?: string;
  body?: unknown;
  formData?: FormData;
  query?: Record<string, string | number | undefined | null>;
};

function buildUrl(path: string, query?: Options['query']): string {
  const url = new URL(path.startsWith('http') ? path : `/api${path}`, window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const { method = 'GET', body, formData, query } = opts;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      credentials: 'same-origin',
      body: formData ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiClientError(0, 'Tidak dapat terhubung ke server. Pastikan server berjalan.');
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const errData = data as { message?: string; details?: unknown } | null;
    let message = errData?.message || `Terjadi kesalahan (${res.status})`;
    if (Array.isArray(errData?.details) && errData.details.length > 0) {
      const first = errData.details[0] as { message?: string };
      if (first?.message) message = first.message;
    }
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new ApiClientError(res.status, message, errData?.details);
  }
  return data as T;
}

/** Trigger download file (PDF/XLSX/CSV) dengan cookie sesi */
export function downloadUrl(path: string, query?: Record<string, string | number | undefined | null>): string {
  return buildUrl(path, query);
}

export async function downloadFile(path: string, query?: Record<string, string | number | undefined | null>): Promise<void> {
  const url = buildUrl(path, query);
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
