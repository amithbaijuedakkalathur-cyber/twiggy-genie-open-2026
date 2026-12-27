/** Presentation-only helpers; the server remains authoritative for commerce rules. */
export const orderSteps = [
  { key: 'PLACED', label: 'Placed' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PREPARING', label: 'Preparing' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
] as const;

export function dishDietLabel(type: string): string {
  return type === 'veg' ? 'Veg' : type === 'egg' ? 'Egg' : type === 'nonveg' ? 'Non-veg' : 'Diet not listed';
}
export function remainingConfirmationSeconds(expiresAt: string, now = Date.now()): number | null {
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now) / 1000)) : null;
}
export function formatCountdown(seconds: number): string {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function orderStatusLabel(status: string): string {
  return orderSteps.find(s => s.key === status)?.label ?? (status === 'CANCELLED' ? 'Cancelled' : status.replaceAll('_', ' '));
}
export function orderDate(value?: string | number): string {
  if (value == null) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Kolkata'}).format(date);
}
export function recommendationCopy(text: string): {intro: string; end: string} {
  // Structured cards already render numbered catalogue entries. Preserve all
  // other lines, including safety notices and clarifying questions.
  const lines = text.split('\n');
  const catalogueLine = (line: string) => /^\s*\d+\.\s.+—.+₹[\d,.]+.+\bmin\b/.test(line);
  const first = lines.findIndex(catalogueLine);
  if (first < 0) return {intro:text,end:''};
  let last = first;
  while (last + 1 < lines.length && catalogueLine(lines[last+1])) last++;
  return {intro:lines.slice(0,first).join('\n').trim(),end:lines.slice(last+1).join('\n').trim()};
}
