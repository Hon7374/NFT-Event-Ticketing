export type VerifiedBackup = { id: string; createdAt: string; keyId: string };

function weekStart(date: Date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  return start.getTime();
}

export function selectRetainedBackups(rows: readonly VerifiedBackup[], now: Date) {
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  const kept = new Set(sorted.length ? [sorted[0]!.id] : []);
  const daily = new Set<string>(), weekly = new Set<number>(), monthly = new Set<number>();
  const dayMs = 86400_000;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const currentMonth = now.getUTCFullYear() * 12 + now.getUTCMonth();
  for (const row of sorted) {
    const date = new Date(row.createdAt);
    if (!Number.isFinite(date.getTime()) || date > now) continue;
    const isNewBucket = <T>(set: Set<T>, key: T) => {
      if (set.has(key)) return false;
      set.add(key);
      return true;
    };
    const day = row.createdAt.slice(0, 10), week = weekStart(date), month = date.getUTCFullYear() * 12 + date.getUTCMonth();
    const retainDaily = date.getTime() >= today - 6 * dayMs && isNewBucket(daily, day);
    const retainWeekly = week >= weekStart(now) - 3 * 7 * dayMs && isNewBucket(weekly, week);
    const retainMonthly = month >= currentMonth - 2 && isNewBucket(monthly, month);
    if (retainDaily || retainWeekly || retainMonthly) kept.add(row.id);
  }
  return { kept: sorted.filter(row => kept.has(row.id)), expired: sorted.filter(row => !kept.has(row.id)) };
}
