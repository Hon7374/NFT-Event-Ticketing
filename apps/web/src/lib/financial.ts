import { Interface, type TransactionReceipt } from 'ethers';
import { ticketAbiV2, type EventFinancials, type EventLifecycle, type GovernanceStatus } from '@nfticket/shared';

const abi = new Interface(ticketAbiV2);
type FinancialLog = 'EventCancelled' | 'EventFinalized' | 'RevenueWithdrawn' | 'TicketRefunded';
export const transactionLabels: Record<string, string> = {
  TicketPurchased: 'Mua vé', RevenueWithdrawn: 'Rút doanh thu', EventCancelled: 'Hủy sự kiện',
  EventFinalized: 'Quyết toán', RevenueReleased: 'Giải ngân doanh thu', TicketRefunded: 'Hoàn tiền',
};
export const lifecycleLabels: Record<EventLifecycle, string> = {
  UPCOMING: 'Sắp mở bán', SALE_OPEN: 'Đang mở bán', SALE_CLOSED: 'Đã đóng bán', SOLD_OUT: 'Hết vé',
  ONGOING: 'Đang diễn ra', COMPLETED: 'Đã kết thúc', CANCELLED: 'Đã hủy',
};

export function financialStage(financials: EventFinancials, governance: GovernanceStatus | null) {
  if (financials.lifecycle === 'CANCELLED') return 'Đã hủy';
  if (financials.finalized) {
    if (BigInt(financials.withdrawn) > 0n && BigInt(financials.withdrawable) === 0n) return 'Đã giải ngân';
    return 'Đã quyết toán';
  }
  if (financials.settlementAvailable || governance?.phase === 'SETTLEMENT_AVAILABLE') return 'Chờ quyết toán';
  if (governance?.phase === 'DISPUTED') return 'Đang phân xử';
  if (governance?.phase === 'DISPUTE_WINDOW') return 'Trong thời hạn khiếu nại';
  if (financials.lifecycle === 'SALE_OPEN') return 'Đang mở bán';
  if (financials.lifecycle === 'UPCOMING') return 'Sắp mở bán';
  return financials.lifecycle === 'COMPLETED' ? 'Đã kết thúc sự kiện' : 'Chờ kết thúc sự kiện';
}

export function verifyFinancialReceipt(address: string, action: FinancialLog, id: string) {
  return (receipt: TransactionReceipt) => {
    const field = action === 'TicketRefunded' ? 'tokenId' : 'eventId';
    const confirmed = receipt.logs.some(log => {
      if (log.address.toLowerCase() !== address.toLowerCase()) return false;
      const decoded = abi.parseLog(log);
      return decoded?.name === action && String(decoded.args[field]) === id;
    });
    if (!confirmed) throw new Error('Receipt chưa xác nhận nghiệp vụ yêu cầu. Hãy làm mới trạng thái trước khi thử lại.');
  };
}
