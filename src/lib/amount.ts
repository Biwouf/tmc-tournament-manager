// Saisie d'un montant de tarif (brief admin du site, D3) — `EditableTable`, écran Tarifs.

/**
 * « 250 », « 250 € », « 250,00 », « 1 200 » → « 250 » / « 1200 », en quittant la cellule.
 * Un montant à décimales réelles les garde (« 295,50 » → « 295.5 », que le site affiche
 * « 295,50 € ») : arrondir un tarif en silence serait pire. Ce qui n'est pas un montant reste
 * tel quel — la validation le signale.
 */
export function normalizeAmount(raw: string): string {
  // `\s` couvre aussi les espaces insécables (fines ou non) d'un montant collé.
  const compact = raw.replace(/\s/g, '').replace(/€$/, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(compact)) return raw.trim();
  return String(Number(compact));
}
