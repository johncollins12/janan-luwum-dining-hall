/**
 * Visual identity per bank for the payment cards (feedback item 1, decision A-26).
 * Matched on the bank name entered in the portal (case-insensitive). Colours are
 * PROVISIONAL distinct, accessible colours until the official bank colours and logos are
 * supplied; then set `color` to the brand colour and `logo` to /banks/<file>.
 * Every colour must keep white text at WCAG AA contrast (checked by the axe tests).
 */
export interface BankStyle {
  color: string;
  initials: string;
  logo?: { src: string; width: number; height: number };
}

const STYLES: Record<string, BankStyle> = {
  'centenary bank': { color: '#1d4f91', initials: 'CB' },
  'equity bank': { color: '#8a1c2b', initials: 'EB' },
  'bank of africa': { color: '#116149', initials: 'BOA' },
  'stanbic bank': { color: '#0b3a6e', initials: 'SB' },
};

const FALLBACK: BankStyle = { color: '#24406b', initials: '' };

export function bankStyle(bankName: string | null | undefined): BankStyle {
  const key = (bankName ?? '').trim().toLowerCase();
  const style = STYLES[key];
  if (style) return style;
  const initials = key
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join('')
    .slice(0, 3);
  return { ...FALLBACK, initials };
}
