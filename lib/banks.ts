/**
 * Visual identity per bank for the payment cards (feedback item 1, decisions A-26/A-27).
 * Matched on the bank name entered in the portal (case-insensitive). Logos supplied by the
 * Project Owner (3 Nov 2026); colours measured from each logo. Every colour keeps white text
 * at WCAG AA contrast: Bank of Africa's logo green (#149356, 3.93:1) is deepened to #12824c
 * (4.85:1). Checked again by the axe tests.
 */
export interface BankStyle {
  color: string;
  initials: string;
  logo?: { src: string; width: number; height: number };
}

const STYLES: Record<string, BankStyle> = {
  'centenary bank': {
    color: '#236cb5',
    initials: 'CB',
    logo: { src: '/banks/centenary.webp', width: 227, height: 96 },
  },
  'equity bank': { color: '#a32a29', initials: 'EB', logo: { src: '/banks/equity.webp', width: 147, height: 96 } },
  'bank of africa': {
    color: '#12824c',
    initials: 'BOA',
    logo: { src: '/banks/bank-of-africa.webp', width: 161, height: 96 },
  },
  'stanbic bank': { color: '#05239f', initials: 'SB', logo: { src: '/banks/stanbic.webp', width: 347, height: 96 } },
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
