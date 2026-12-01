export const API_URL = import.meta.env.VITE_API_URL ?? '';
export class HttpError extends Error { constructor(public code: string, message: string, public status: number) { super(message); } }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(12000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api${path}`, { ...options, signal, credentials: 'include', headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
  } catch (error) {
    if (timeout.aborted && !options.signal?.aborted) throw new HttpError('REQUEST_TIMEOUT', 'Dịch vụ phản hồi quá chậm. Kiểm tra kết nối rồi thử lại.', 504);
    if (error instanceof TypeError && !options.signal?.aborted) throw new HttpError('NETWORK_UNAVAILABLE', 'Không kết nối được dịch vụ. Kiểm tra API và mạng rồi thử lại.', 503);
    throw error;
  }
  if (response.status === 204) return undefined as T;
  let data: { error?: { code: string; message: string } } | null;
  try { data = await response.json() as typeof data; }
  catch {
    if (timeout.aborted && !options.signal?.aborted) throw new HttpError('REQUEST_TIMEOUT', 'Dịch vụ phản hồi quá chậm. Kiểm tra kết nối rồi thử lại.', 504);
    if (response.ok) throw new HttpError('INVALID_RESPONSE', 'Dịch vụ trả dữ liệu không hợp lệ. Vui lòng thử lại.', 502);
    data = null;
  }
  if (!response.ok) throw new HttpError(data?.error?.code ?? 'API_ERROR', data?.error?.message ?? 'Không kết nối được API.', response.status);
  return data as T;
}
export function post<T>(path: string, body?: unknown) { return api<T>(path, { method: 'POST', ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }); }
