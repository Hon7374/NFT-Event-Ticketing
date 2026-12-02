import type { EventView } from '@nfticket/shared';
import { dateTime } from '../components/UI';

export function checkinUnavailable(event: EventView, wallTime = Date.now()) {
  const now = Math.max(event.chainTimestamp ?? 0, Math.floor(wallTime / 1000));
  if (event.lifecycle === 'CANCELLED') return 'Sự kiện đã hủy.';
  if (event.lifecycle === 'COMPLETED' || now > event.eventEnd) return 'Đã hết thời gian check-in.';
  const opensAt = event.eventStart - 3600;
  if (now < opensAt) return `Check-in mở lúc ${dateTime(opensAt)}.`;
  return null;
}
