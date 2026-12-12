// Visuel de fin de rencontre — helpers purs partagés par le BO et la PWA (aucun DOM).
// Le rendu canvas vit dans `renderResultPoster.ts`.

export interface PosterPlayer { prenom: string; nom: string | null; classement: string }
export interface PosterLine {
  match_type: 'simple' | 'double';
  gagnant: 'club' | 'adverse' | null;
  /** BO : `slot` + `ordre` ; PWA : `slot` seul. */
  slot?: number | null;
  ordre?: number;
  score: string | null;
  joueurs_club: PosterPlayer[];
  joueurs_adverse: PosterPlayer[];
}
export interface PosterFormatSpec { simples: number; doubles: number; doublePoints: number }

/**
 * Score final partageable, `null` tant qu'un résultat reste provisoire. Tous les simples sont
 * requis ; un double peut manquer s'il était sans enjeu (non joué, ex. 3-0 en 3S1D), même
 * règle que `team_rencontre_complete` en base.
 */
export function finalResult(
  rencontre: { score_club: number | null; score_adverse: number | null; wo: boolean },
  lines: Pick<PosterLine, 'match_type' | 'gagnant'>[],
  spec: PosterFormatSpec,
) {
  const saved = rencontre.score_club !== null && rencontre.score_adverse !== null;
  if (rencontre.wo || lines.length === 0) {
    return saved ? { club: rencontre.score_club!, adverse: rencontre.score_adverse! } : null;
  }
  const simples = lines.filter(line => line.match_type === 'simple').length;
  const doubles = lines.length - simples;
  if (simples !== spec.simples || doubles > spec.doubles || lines.some(line => !line.gagnant)) return null;
  let club = 0;
  let adverse = 0;
  for (const line of lines) {
    const points = line.match_type === 'double' ? spec.doublePoints : 1;
    if (line.gagnant === 'club') club += points;
    else adverse += points;
  }
  if (doubles < spec.doubles && Math.abs(club - adverse) <= (spec.doubles - doubles) * spec.doublePoints) return null;
  return { club, adverse };
}

/** A cover crop that never exposes blank edges, including when zoomed. */
export function photoCrop(iw: number, ih: number, width: number, height: number, x: number, y: number, zoom: number) {
  const scale = Math.max(width / iw, height / ih) * zoom;
  const sw = width / scale;
  const sh = height / scale;
  return { sx: Math.max(0, Math.min(iw - sw, iw * x / 100 - sw / 2)), sy: Math.max(0, Math.min(ih - sh, ih * y / 100 - sh / 2)), sw, sh };
}

/** Social posters list singles first, regardless of the order of match entry. */
export function orderedResultLines<T extends Pick<PosterLine, 'match_type' | 'slot' | 'ordre'>>(lines: T[]): T[] {
  return [...lines].sort((a, b) =>
    Number(a.match_type === 'double') - Number(b.match_type === 'double') ||
    (a.slot ?? a.ordre ?? 0) - (b.slot ?? b.ordre ?? 0) || (a.ordre ?? 0) - (b.ordre ?? 0)
  );
}

/** Libellé d'un joueur sur le visuel ; vide si le nom manque ou est masqué par Ten'Up (« Joueur ANONYME »). */
export function posterPlayerLabel(player: PosterPlayer) {
  const name = [player.prenom, player.nom].filter(Boolean).join(' ').trim();
  if (!name || /\banonyme\b/i.test(name)) return '';
  // Unknown rankings (e.g. Ten'Up doubles) are left out rather than spelled out.
  const classement = player.classement?.trim();
  return classement && classement !== 'Non renseigné' ? `${name} (${classement})` : name;
}

// ── Bandeau du visuel (BO et PWA) ─────────────────────────────────────────────────────────
const GENRES: Record<string, string> = { hommes: 'Hommes', femmes: 'Femmes', mixte: 'Mixte', garcons: 'Garçons', filles: 'Filles' };
const CATEGORIES: Record<string, string> = {
  seniors: 'Seniors', '35_ans': '+35 ans', '60_ans': '+60 ans',
  '17_18': '17/18 ans', '15_16': '15/16 ans', '13_14': '13/14 ans', '11_12': '11/12 ans',
};
const STADES: Record<string, string> = { '1/16': '1/16 de finale', '1/8': '1/8 de finale', '1/4': '1/4 de finale', '1/2': 'Demi-finale', finale: 'Finale' };
/** Tour suivant, pour le verdict d'une victoire en phase finale. */
const NEXT_STAGE: Record<string, string> = { '1/16': 'LES 1/8 DE FINALE', '1/8': 'LES 1/4 DE FINALE', '1/4': 'LA DEMI-FINALE', '1/2': 'LA FINALE' };

/** Or de la phase finale (pastilles de l'affiche, de la story et du visuel de résultat), lu avec un texte encre. */
export const FINALE_GOLD = '#e0b83a';

/**
 * Stade d'une rencontre de phase finale (« 1/4 de finale », « Demi-finale », « Finale », « Phase
 * finale » sans stade connu), mis en avant sur tous les visuels ; `null` en poule.
 */
export function finalStageLabel(etape: { phase: 'poule' | 'finale'; stade_finale: string | null }): string | null {
  if (etape.phase !== 'finale') return null;
  return etape.stade_finale ? STADES[etape.stade_finale] ?? 'Phase finale' : 'Phase finale';
}
// Même règle que l'affiche des rencontres du BO (`posterCompetitionLabel`) : Dames = Femmes, Messieurs = Hommes.
const GENRE_WORDS: Record<string, string[]> = {
  hommes: ['messieurs', 'hommes', 'masculin', 'masculins'],
  femmes: ['dames', 'femmes', 'feminin', 'feminine', 'feminins', 'feminines'],
  mixte: ['mixte', 'mixtes'], garcons: ['garcons'], filles: ['filles'],
};
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const stems = (text: string) => new Set((fold(text).match(/[a-z]+/g) ?? []).map(w => w.replace(/s$/, '')));
const nameSaysGenre = (nom: string, genre: string) => (GENRE_WORDS[genre] ?? []).some(w => stems(nom).has(w.replace(/s$/, '')));
function nameSaysCategorie(nom: string, label: string) {
  const name = fold(nom);
  const youth = /^(\d+)\/(\d+) ans$/.exec(label);
  if (youth) return new RegExp(`(^|[^0-9])${youth[1]}\\s*[/-]\\s*${youth[2]}(?![0-9])`).test(name);
  const veteran = /^\+(\d+) ans$/.exec(label);
  if (veteran) return new RegExp(`(^|[^0-9])\\+?\\s?${veteran[1]}(?![0-9])`).test(name);
  const words = stems(name);
  const wanted = [...stems(label)];
  return wanted.length > 0 && wanted.every(w => words.has(w));
}

/**
 * « Interclubs — Hommes Seniors » et « Équipe 1 · J3 » ; en phase finale, « Équipe 1 », le stade en
 * `phase` (pastille) et, pour une victoire, `winVerdict` (« QUALIFIÉS POUR LA DEMI-FINALE »,
 * « CHAMPIONS », accordé au féminin pour les dames et les filles). Genre et catégorie ne sont ajoutés que si
 * le nom ne les dit pas déjà (« Challenge d'hiver - Seniors Dames » reste tel quel).
 */
export function resultPosterTitles(
  competition: { nom: string; genre: string; categorie: string },
  equipeNumero: number,
  etape: { phase: 'poule' | 'finale'; numero_journee: number | null; stade_finale: string | null },
) {
  const phase = finalStageLabel(etape);
  const feminine = competition.genre === 'femmes' || competition.genre === 'filles';
  const next = etape.stade_finale ? NEXT_STAGE[etape.stade_finale] : undefined;
  const winVerdict = !phase || !etape.stade_finale ? null
    : etape.stade_finale === 'finale' ? (feminine ? 'CHAMPIONNES' : 'CHAMPIONS')
    : next ? `${feminine ? 'QUALIFIÉES' : 'QUALIFIÉS'} POUR ${next}` : null;
  const categorie = (CATEGORIES[competition.categorie] ?? competition.categorie ?? '').trim();
  const extra = [
    nameSaysGenre(competition.nom, competition.genre) ? '' : GENRES[competition.genre] ?? '',
    !categorie || nameSaysCategorie(competition.nom, categorie) ? '' : categorie,
  ].filter(Boolean).join(' ');
  return {
    heading: extra ? `${competition.nom} — ${extra}` : competition.nom,
    // En phase finale, le stade quitte le bandeau pour la pastille dorée.
    stage: phase ? `Équipe ${equipeNumero}` : `Équipe ${equipeNumero} · J${etape.numero_journee}`,
    phase,
    winVerdict,
  };
}

/**
 * Intitulé de l'épreuve dans le bandeau, jamais tronqué : une ligne de 30 à 22 px, sinon deux
 * lignes équilibrées de 26 à 16 px. `measure` donne la largeur d'un texte à une taille.
 */
export function fitPosterHeading(measure: (text: string, size: number) => number, heading: string, maxWidth: number): { size: number; lines: string[] } {
  for (let size = 30; size >= 22; size--) if (measure(heading, size) <= maxWidth) return { size, lines: [heading] };
  const words = heading.split(/\s+/);
  let best: { width: number; lines: string[] } = { width: Infinity, lines: [heading] };
  for (let size = 26; size >= 16; size--) {
    best = { width: Infinity, lines: [heading] };
    for (let i = 1; i < words.length; i++) {
      const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const width = Math.max(...lines.map(line => measure(line, size)));
      if (width < best.width) best = { width, lines };
    }
    if (best.width <= maxWidth) return { size, lines: best.lines };
  }
  return { size: 16, lines: best.lines };
}
