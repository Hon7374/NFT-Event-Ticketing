export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const message = typeof error === 'string' ? error : error instanceof Error ? `${error.name}: ${error.message}` : '';
  if (name === 'NotAllowedError' || /NotAllowed|PermissionDenied|permission denied/i.test(message)) return 'Không mở được camera: bạn đã từ chối quyền truy cập. Cho phép camera trong trình duyệt hoặc nhập JSON thủ công.';
  if (name === 'NotFoundError' || /NotFound|DevicesNotFound|no camera|device not found/i.test(message)) return 'Không mở được camera: không tìm thấy thiết bị camera. Bạn có thể nhập JSON thủ công.';
  if (name === 'NotReadableError' || /NotReadable|TrackStartError/i.test(message)) return 'Không mở được camera: camera đang được ứng dụng khác sử dụng hoặc không đọc được. Đóng ứng dụng đó hoặc nhập JSON thủ công.';
  return 'Không mở được camera: kiểm tra quyền, thiết bị và HTTPS/localhost. Bạn có thể nhập JSON thủ công.';
}
