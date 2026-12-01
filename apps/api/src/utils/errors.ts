import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
export class ApiError extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (res.headersSent) return;
  if (err instanceof ZodError) { res.status(400).json({ error: { code: 'INVALID_INPUT', message: err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') } }); return; }
  if (err instanceof ApiError) { res.status(err.status).json({ error: { code: err.code, message: err.message } }); return; }
  if (err instanceof SyntaxError) { res.status(400).json({ error: { code: 'INVALID_JSON', message: 'JSON không hợp lệ.' } }); return; }
  const e = err as { code?: string; status?: number };
  if (e.code === 'CALL_EXCEPTION') { res.status(409).json({ error: { code: 'CHAIN_REJECTED', message: 'Blockchain từ chối yêu cầu. Kiểm tra vé, quyền và trạng thái sự kiện.' } }); return; }
  if (e.status === 413) { res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Dữ liệu quá lớn.' } }); return; }
  console.error('API dependency or internal operation failed');
  res.status(503).json({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Dịch vụ tạm thời không sẵn sàng. Kiểm tra API, MongoDB và Blockchain.' } });
};
