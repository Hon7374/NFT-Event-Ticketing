import { Interface } from 'ethers';
import { ticketAbiV3 } from '@nfticket/shared';
const errors = new Interface(ticketAbiV3);
const messages: Record<string, string> = {
  SaleClosed: 'Sự kiện hiện không mở bán.', SoldOut: 'Số vé còn lại không đủ.', IncorrectPayment: 'Số ETH thanh toán không chính xác.',
  InvalidQuantity: 'Mỗi giao dịch được mua từ 1 đến 10 vé.', UnauthorizedStaff: 'Ví không có quyền check-in sự kiện này.',
  WalletPurchaseLimitExceeded: 'Ví đã vượt giới hạn số vé được mua cho sự kiện.',
  TicketAlreadyUsed: 'Vé đã được sử dụng.', ProofExpired: 'QR đã hết hạn. Hãy tạo mã mới.', InvalidNonce: 'QR đã bị thu hồi hoặc vé đã chuyển chủ.',
  InvalidSignature: 'Chữ ký không hợp lệ.', WrongEvent: 'Vé không thuộc sự kiện này.', OutsideCheckinWindow: 'Chưa đến giờ check-in hoặc sự kiện đã kết thúc.',
  NotEventOrganizer: 'Chỉ người tổ chức sự kiện này được thực hiện.', AccessControlUnauthorizedAccount: 'Ví chưa được cấp quyền thực hiện thao tác này.',
  NothingToWithdraw: 'Không có doanh thu có thể rút.', InvalidSchedule: 'Thời gian sự kiện hoặc mở bán không hợp lệ.', UsedTicketLocked: 'Vé đã check-in không thể chuyển nhượng.',
  EventIsCancelled: 'Sự kiện đã hủy.', EventNotCancelled: 'Sự kiện chưa hủy.', CancellationWindowClosed: 'Cửa sổ hủy đã đóng.',
  EventAlreadyFinalized: 'Sự kiện đã được quyết toán.', EventNotFinalized: 'Doanh thu đang được giữ đến khi quyết toán.',
  SettlementUnavailable: 'Chỉ quyết toán sau khi cửa sổ check-in kết thúc.', TicketAlreadyRefunded: 'Vé đã được hoàn tiền.',
  NotTicketOwner: 'Chỉ chủ sở hữu vé được yêu cầu hoàn tiền.', RefundTransferFailed: 'Ví nhận không nhận được ETH. Hãy kiểm tra địa chỉ nhận.',
};
export function humanError(error: unknown): string {
  if (error instanceof SyntaxError) return 'Dữ liệu QR không phải JSON hợp lệ.';
  if (typeof error === 'string') return error;
  if (!error) return 'Thao tác thất bại. Vui lòng thử lại.';
  if ((error as { name?: string }).name === 'ZodError') {
    const issues = (error as { issues?: Array<{ path?: unknown[]; message?: string }> }).issues ?? [];
    const qrFields = ['version', 'chainId', 'contract', 'tokenId', 'eventId', 'nonce', 'deadline', 'signature'];
    if (issues.some(issue => qrFields.includes(String(issue.path?.[0])))) return 'Dữ liệu QR không đúng cấu trúc. Cần đầy đủ tokenId, eventId, nonce, deadline, mạng, hợp đồng và chữ ký.';
    return `Dữ liệu không hợp lệ: ${issues.map(issue => `${issue.path?.join('.') ?? ''}: ${issue.message ?? ''}`).join('; ')}`;
  }
  const e = error as { code?: string | number; data?: string; info?: { error?: { data?: string } }; shortMessage?: string; message?: string; reason?: string };
  if (e.code === 4001 || e.code === 'ACTION_REJECTED') return 'Bạn đã từ chối yêu cầu trong ví.';
  if (e.code === 'INSUFFICIENT_FUNDS') return 'Ví không đủ ETH để thanh toán và trả phí gas.';
  try { const decoded = errors.parseError(e.data ?? e.info?.error?.data ?? '0x'); if (decoded) return messages[decoded.name] ?? `Hợp đồng từ chối: ${decoded.name}`; } catch { /* no decodable contract error */ }
  if (e.code === 'NETWORK_ERROR') return 'Mạng đã thay đổi. Vui lòng kết nối lại ví.';
  return e.reason ?? e.shortMessage ?? e.message ?? 'Thao tác thất bại. Vui lòng thử lại.';
}
