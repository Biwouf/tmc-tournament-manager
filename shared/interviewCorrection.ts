// Correction orthographique des réponses d'interview (brief interviews v4, D1, §4.5).
// - acceptCorrection : garde-fous de generate-interview, appliqués AVANT de montrer quoi que ce soit
//   au joueur. Une correction qui reformule est rejetée : le joueur garde son texte.
// - correctionDiff : mots modifiés soulignés dans l'étape « Relis avant de publier » (PWA).

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const TOKEN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]|\s+/gu;

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/’/g, "'");
const words = (s: string) => s.match(WORD) ?? [];

/** Distance de Levenshtein entre deux suites de mots. */
function distance(a: string[], b: string[]) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

/** Noms propres (mot capitalisé hors début de phrase) et nombres (scores) du texte d'origine. */
function anchors(text: string) {
  const found: string[] = [];
  for (const m of text.matchAll(/\d+(?:[-–/]\d+)*/g)) found.push(m[0]);
  for (const m of text.matchAll(WORD)) {
    const before = text.slice(0, m.index).trimEnd();
    const sentenceStart = before === '' || /[.!?…:«"]$/.test(before);
    if (!sentenceStart && /^\p{Lu}/u.test(m[0])) found.push(m[0]);
  }
  return found;
}

/**
 * Correction acceptable : différente de l'original, au plus 15 % de mots changés (1 au moins pour
 * une réponse courte), longueur à ±20 %, noms propres et scores conservés (casse et accents
 * ignorés pour les noms).
 */
export function acceptCorrection(original: string, corrected: unknown): string | null {
  if (typeof corrected !== 'string') return null;
  const o = original.trim(), c = corrected.replace(/\s+/g, ' ').trim();
  if (!o || !c || c === o) return null;
  if (Math.abs(c.length - o.length) > 0.2 * o.length) return null;
  const ow = words(fold(o)), cw = words(fold(c));
  if (distance(ow, cw) > Math.max(1, 0.15 * ow.length)) return null;
  const kept = new Set(words(fold(c)));
  const digits = c.replace(/–/g, '-');
  for (const a of anchors(o)) {
    if (/^\d/.test(a) ? !digits.includes(a.replace(/–/g, '-')) : !kept.has(fold(a))) return null;
  }
  return c;
}

export type DiffPart = { text: string; ins: boolean };

const PUNCTUATION: Record<string, string> = {
  ',': 'virgule ajoutée', '.': 'point ajouté', '!': 'point d’exclamation ajouté', '?': 'point d’interrogation ajouté',
  ':': 'deux-points ajoutés', ';': 'point-virgule ajouté', '…': 'points de suspension ajoutés',
  "'": 'apostrophe ajoutée', '’': 'apostrophe ajoutée', '-': 'tiret ajouté',
};

/**
 * Texte corrigé découpé en parties, les ajouts et remplacements marqués `ins`. `changes` compte les
 * endroits modifiés (suppressions seules comprises) ; `summary` les décrit pour un lecteur d'écran.
 */
export function correctionDiff(original: string, corrected: string) {
  const o = (original.match(TOKEN) ?? []).filter((t) => !/^\s+$/.test(t));
  const all = corrected.match(TOKEN) ?? [];
  const c = all.filter((t) => !/^\s+$/.test(t));
  // Plus longue sous-suite commune, sur les mots et la ponctuation.
  const lcs = Array.from({ length: o.length + 1 }, () => new Array<number>(c.length + 1).fill(0));
  for (let i = o.length - 1; i >= 0; i--)
    for (let j = c.length - 1; j >= 0; j--)
      lcs[i][j] = o[i] === c[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  // Blocs de modifications entre deux jetons communs : texte ajouté et texte retiré.
  const kept = new Array<boolean>(c.length).fill(false);
  const hunks: { added: string[]; removed: string[] }[] = [];
  let hunk: { added: string[]; removed: string[] } | null = null;
  const open = () => (hunk ??= (hunks.push({ added: [], removed: [] }), hunks[hunks.length - 1]));
  let i = 0, j = 0;
  while (i < o.length || j < c.length) {
    if (i < o.length && j < c.length && o[i] === c[j]) {
      kept[j] = true; hunk = null; i++; j++;
    } else if (j >= c.length || (i < o.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      open().removed.push(o[i++]);
    } else {
      open().added.push(c[j++]);
    }
  }

  const parts: DiffPart[] = [];
  let k = 0;
  for (const token of all) {
    if (/^\s+$/.test(token)) {
      // Espace entre deux ajouts : dans l'ajout ; sinon texte simple.
      push(parts, token, k > 0 && !kept[k - 1] && k < c.length && !kept[k]);
      continue;
    }
    push(parts, token, !kept[k++]);
  }
  const summary = hunks.map((h) => {
    if (!h.added.length) return `« ${h.removed.join(' ')} » retiré`;
    const text = h.added.join(' ').replace(/ ([,.!?…:;])/g, '$1');
    return PUNCTUATION[text] ?? text;
  });
  return { parts, changes: hunks.length, summary };
}

function push(parts: DiffPart[], text: string, ins: boolean) {
  const last = parts[parts.length - 1];
  if (last && last.ins === ins) last.text += text;
  else parts.push({ text, ins });
}
