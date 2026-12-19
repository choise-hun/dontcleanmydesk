import { formatMemoDate } from '@/data/notes';

export function relative(time: number, now: number) {
  const minutes = Math.floor((now-time)/60000);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}m`;
  return minutes < 1440 ? `${Math.floor(minutes/60)}h` : formatMemoDate(time,now);
}
