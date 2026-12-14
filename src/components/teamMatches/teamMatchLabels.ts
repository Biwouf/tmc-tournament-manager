import type {
  TeamCategorie,
  TeamCompetition,
  TeamEtape,
  TeamFormat,
  TeamGenre,
  TeamMatchLine,
  SetGames,
  TeamStadeFinale,
  TeamType,
} from '../../types';

// --- Listes de référence ---

export const STADES_FINALE: TeamStadeFinale[] = ['1/16', '1/8', '1/4', '1/2', 'finale'];

// --- Libellés d'affichage ---

export const TYPE_LABELS: Record<TeamType, string> = {
  adultes: 'Adultes',
  jeunes: 'Jeunes',
};

export const GENRE_LABELS: Record<TeamGenre, string> = {
  hommes: 'Hommes',
  femmes: 'Femmes',
  mixte: 'Mixte',
  garcons: 'Garçons',
  filles: 'Filles',
};

// Codes historiques (avant la catégorie libre) ; toute autre valeur est déjà un libellé.
const CATEGORIE_LABELS: Record<string, string> = {
  seniors: 'Seniors',
  '35_ans': '+35 ans',
  '60_ans': '+60 ans',
  '17_18': '17/18 ans',
  '15_16': '15/16 ans',
  '13_14': '13/14 ans',
  '11_12': '11/12 ans',
};

export function formatCategorie(c: TeamCategorie): string {
  return CATEGORIE_LABELS[c] ?? c;
}

export const FORMAT_LABELS: Record<TeamFormat, string> = {
  '2S1D': '2 simples et 1 double',
  '2S1D2': '2 simples et 1 double (double = 2 pts)',
  '3S1D': '3 simples et 1 double',
  '3S1D2': '3 simples et 1 double (double = 2 pts)',
  '4S1D2': '4 simples et 1 double (double = 2 pts)',
  '4S2D': '4 simples et 2 doubles',
};

// Jeux par set : 6, ou sets courts des championnats jeunes (jeu décisif à N-1/N-1).
export const SET_GAMES_LABELS: Record<SetGames, string> = {
  6: 'Sets à 6 jeux',
  4: 'Sets courts à 4 jeux (jeu décisif à 3/3)',
  3: 'Sets courts à 3 jeux (jeu décisif à 2/2)',
};
export const SET_GAMES: SetGames[] = [6, 4, 3];

export const STADE_LABELS: Record<TeamStadeFinale, string> = {
  '1/16': '1/16 de finale',
  '1/8': '1/8 de finale',
  '1/4': '1/4 de finale',
  '1/2': 'Demi-finale',
  finale: 'Finale',
};

// --- Contraintes genre/catégorie selon le type ---

export const GENRES_BY_TYPE: Record<TeamType, TeamGenre[]> = {
  adultes: ['hommes', 'femmes', 'mixte'],
  jeunes: ['garcons', 'filles'],
};

// Suggestions du champ catégorie (saisie libre possible).
export const CATEGORIES_BY_TYPE: Record<TeamType, string[]> = {
  adultes: ['Seniors', '+35 ans', '+45 ans', '+55 ans', '+60 ans', '+65 ans', '+70 ans', '+75 ans'],
  jeunes: ['17/18 ans', '15/16 ans', '13/14 ans', '11/12 ans'],
};

/** Tranche d'âge jeunes suivie de « ans » (« 8/10 ans », « 7-10 ans ») : de 5 à 18 ans, 3 ans d'écart au plus. */
function youthRange(text: string): string | null {
  const m = /(?:^|[^0-9])(\d{1,2})\s*[/-]\s*(\d{1,2})\s*ans\b/i.exec(text);
  if (!m) return null;
  const [from, to] = [Number(m[1]), Number(m[2])];
  return from >= 5 && to <= 18 && to > from && to - from <= 3 ? `${from}/${to} ans` : null;
}

/** Catégorie déduite du nom Ten'Up (ex. "GAN 70 MESSIEURS" → "+70 ans") ; null si rien de sûr. */
export function inferCategorie(nom: string): string | null {
  const jeunes = /\b(11|13|15|17)\s*[/-]\s*(12|14|16|18)\b/.exec(nom);
  if (jeunes && Number(jeunes[2]) === Number(jeunes[1]) + 1) return `${jeunes[1]}/${jeunes[2]} ans`;
  // Tranches des plus jeunes, sur plusieurs années (« 8/10 ans Orange », badge « 7/10 ans »).
  const tranche = youthRange(nom);
  if (tranche) return tranche;
  const veterans = /(?:^|[^0-9])\+?\s?(35|45|55|60|65|70|75|80|85)(?![0-9])/.exec(nom);
  if (veterans) return `+${veterans[1]} ans`;
  if (/\bseniors?\b/i.test(nom)) return 'Seniors';
  return null;
}

/** Saison sportive d'une date : septembre → août, ex. "2026/2027" au 7 novembre 2026. */
export function seasonLabel(date: Date): string {
  const start = date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
  return `${start}/${start + 1}`;
}

/** Type déduit d'une catégorie : `jeunes` pour les tranches d'âge jeunes, sinon `adultes`. */
export function inferType(categorie: string): TeamType {
  return CATEGORIES_BY_TYPE.jeunes.includes(categorie) || youthRange(categorie) === categorie ? 'jeunes' : 'adultes';
}

// Mots du nom Ten'Up (sans accents, minuscules) → genre, par type. Un mot d'un genre que le type
// n'admet pas (« Messieurs » en jeunes) ne déduit rien.
const GENRE_WORDS: Record<TeamGenre, string[]> = {
  hommes: ['messieurs', 'hommes', 'masculin', 'masculins'],
  femmes: ['dames', 'femmes', 'feminin', 'feminine', 'feminins', 'feminines'],
  mixte: ['mixte', 'mixtes'],
  garcons: ['garcons'],
  filles: ['filles'],
};

/** Genre déduit du nom de la compétition (ex. "Championnat Seniors Dames" → "femmes") ; null si
 *  aucun mot sûr, ou si plusieurs genres sont cités. Ne devine jamais. */
export function inferGenre(nom: string, type: TeamType): TeamGenre | null {
  const words = new Set(nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z]+/g) ?? []);
  const found = (Object.keys(GENRE_WORDS) as TeamGenre[]).filter((g) => GENRE_WORDS[g].some((w) => words.has(w)));
  if (found.length !== 1) return null;
  return GENRES_BY_TYPE[type].includes(found[0]) ? found[0] : null;
}

// Affiche des rencontres (S7b) : le nom Ten'Up dit souvent déjà le genre et la catégorie
// (« GAN 45 DAMES », « … 17/18 ans Filles ») ; l'affiche ne les répète pas.
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const stems = (text: string) => new Set((fold(text).match(/[a-z]+/g) ?? []).map((w) => w.replace(/s$/, '')));

function nameSaysGenre(nom: string, genre: TeamGenre): boolean {
  const words = stems(nom);
  return (GENRE_WORDS[genre] ?? []).some((w) => words.has(w.replace(/s$/, '')));
}

function nameSaysCategorie(nom: string, label: string): boolean {
  const name = fold(nom);
  const youth = /^(\d+)\/(\d+) ans$/.exec(label);
  if (youth) return new RegExp(`(^|[^0-9])${youth[1]}\\s*[/-]\\s*${youth[2]}(?![0-9])`).test(name);
  const veteran = /^\+(\d+) ans$/.exec(label);
  if (veteran) return new RegExp(`(^|[^0-9])\\+?\\s?${veteran[1]}(?![0-9])`).test(name);
  const words = stems(name);
  const wanted = [...stems(label)];
  return wanted.length > 0 && wanted.every((w) => words.has(w));
}

/** Libellé de compétition d'une carte d'affiche : « nom - genre - catégorie », sans répéter ce que
 *  le nom dit déjà (casse, accents, pluriel et synonymes ignorés : Dames = Femmes, Messieurs =
 *  Hommes, Féminin…). Ex. « GAN 45 DAMES (MPY) », « Pyrénées Interclubs - Hommes - Seniors ». */
export function posterCompetitionLabel(nom: string, genre: TeamGenre, categorie: TeamCategorie): string {
  const cat = formatCategorie(categorie ?? '').trim();
  return [
    nom,
    nameSaysGenre(nom, genre) ? '' : GENRE_LABELS[genre] ?? '',
    !cat || nameSaysCategorie(nom, cat) ? '' : cat,
  ].filter(Boolean).join(' - ');
}

// --- Spécification d'un format (nb de matches, points du double) ---

export interface FormatSpec {
  simples: number;
  doubles: number;
  doublePoints: number; // points rapportés par un double gagné
}

export const FORMAT_SPECS: Record<TeamFormat, FormatSpec> = {
  '2S1D': { simples: 2, doubles: 1, doublePoints: 1 },
  '2S1D2': { simples: 2, doubles: 1, doublePoints: 2 },
  '3S1D': { simples: 3, doubles: 1, doublePoints: 1 },
  '3S1D2': { simples: 3, doubles: 1, doublePoints: 2 },
  '4S1D2': { simples: 4, doubles: 1, doublePoints: 2 },
  '4S2D': { simples: 4, doubles: 2, doublePoints: 1 },
};

/** Nombre total de matches individuels attendus pour un format. */
export function expectedMatchCount(format: TeamFormat): number {
  const spec = FORMAT_SPECS[format];
  return spec.simples + spec.doubles;
}

/** Total de points en jeu sur une rencontre (sert au score d'un WO). */
export function totalPointsFormat(format: TeamFormat): number {
  const spec = FORMAT_SPECS[format];
  return spec.simples + spec.doubles * spec.doublePoints;
}

// --- Helpers d'affichage composés ---

/** ex. "Pyrénées Interclubs — Hommes Seniors" */
export function competitionLabel(c: Pick<TeamCompetition, 'nom' | 'genre' | 'categorie'>): string {
  return `${c.nom} — ${GENRE_LABELS[c.genre]} ${formatCategorie(c.categorie)}`;
}

/** ex. "J3" ou "1/4 de finale" */
export function etapeLabel(e: Pick<TeamEtape, 'phase' | 'numero_journee' | 'stade_finale'>): string {
  if (e.phase === 'poule') return `J${e.numero_journee}`;
  return e.stade_finale ? STADE_LABELS[e.stade_finale] : 'Phase finale';
}

/** ex. "J3" ou "1/4" — version courte pour le contexte Live Score */
export function etapeLabelCourt(e: Pick<TeamEtape, 'phase' | 'numero_journee' | 'stade_finale'>): string {
  if (e.phase === 'poule') return `J${e.numero_journee}`;
  return e.stade_finale ?? 'Finale';
}

/** Liste des stades depuis le stade de départ jusqu'à la finale incluse. */
export function stadesFromDepart(depart: TeamStadeFinale): TeamStadeFinale[] {
  const idx = STADES_FINALE.indexOf(depart);
  return idx === -1 ? [] : STADES_FINALE.slice(idx);
}

/** Points club / adverse calculés à partir des gagnants des matches d'une rencontre. */
export function computeScore(
  lines: Pick<TeamMatchLine, 'match_type' | 'gagnant'>[],
  format: TeamFormat
): { club: number; adverse: number } {
  const doublePoints = FORMAT_SPECS[format].doublePoints;
  let club = 0;
  let adverse = 0;
  for (const l of lines) {
    if (!l.gagnant) continue;
    const pts = l.match_type === 'double' ? doublePoints : 1;
    if (l.gagnant === 'club') club += pts;
    else adverse += pts;
  }
  return { club, adverse };
}

/** Niveau « Saisons et équipes » des fils d'Ariane des pages Rencontres (fiche équipe, rencontre). */
export const SEASONS_CRUMB = { label: 'Saisons et équipes', to: '/team-matches/admin' } as const;
