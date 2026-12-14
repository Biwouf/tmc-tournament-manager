import type { TeamMatch } from '../types';
import { posterCompetitionLabel } from './teamMatches/teamMatchLabels';
import { FINALE_GOLD } from '../../shared/resultPoster.ts';
import { clubTint, hexToHsl } from '../lib/theme';
import { clubPalette } from '../../shared/clubPalette.ts';
import PosterPartnersBand from './PosterPartnersBand';

const POSTER_W = 1414;
const POSTER_H = 2000;
const CONTENT_TOP = 245;
// Le bandeau partenaires (ajouté par l'app, cf. PARTNERS_*) occupe le bas à partir de 1760 px.
// Garder 40 px de marge, dont les 10 px de l’ombre des cartes.
const CONTENT_BOTTOM = 1720;
const CONTENT_PAD_X = 60;
// Bandeau partenaires (`PosterPartnersBand`) : mêmes proportions que sur l'affiche de
// programmation (794 px de large), mises à l'échelle ×1,78. Deux rangées tiennent dans
// y ≈ 1800 → 1975, sous la limite de 1760 laissée libre par les cartes.
const PARTNERS_BOTTOM = 25;
const PARTNER_ROW_H = 78;
const PARTNER_ROW_GAP = 18;
const PARTNER_PAD_X = 21;

const JOURS = ['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
const MOIS  = ['janvier','février','mars','avril','mai','juin',
               'juillet','août','septembre','octobre','novembre','décembre'];

function formatMatchDate(iso: string): { day: string; num: string; month: string } {
  if (!iso) return { day: '', num: '—', month: '' };
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return { day: JOURS[dt.getDay()], num: String(d), month: MOIS[m - 1] };
}

function formatMatchTime(t: string): string {
  if (!t) return '';
  const [h, m] = t.split(':');
  return m === '00' ? `${parseInt(h, 10)}h` : `${parseInt(h, 10)}h${m}`;
}

// Couleurs de l'affiche, dérivées de `brand.color` (repli `#c8102e`, le rouge historique de
// l'affiche, si la couleur est vide ou illisible) avec la dérivation de `lib/theme.ts`, comme
// l'affiche de `/medias`. Avec `#c8102e`, fond de date et pointillés redonnent
// à un point près `#fff5f6` et `#f5c8cf`. Posées en variables CSS sur la racine : la feuille
// `POSTER_STYLES` reste statique. Contraste automatique (`shared/clubPalette.ts`) : `--poster-ink`
// est la couleur du club assombrie jusqu'à 4,5:1 pour le texte sur blanc, `--poster-on-brand` le
// texte (blanc ou encre) posé sur un aplat de la couleur du club.
const POSTER_FALLBACK_COLOR = '#c8102e';

// Case « Déplacement » : la secondaire du club si elle est lisible et distincte de la principale
// (`clubPalette.hasSecondary`), texte blanc ou encre selon le contraste ; sinon le noir d'origine.
const POSTER_AWAY = '#1a1416';

function posterColorVars(color: string, secondary: string): React.CSSProperties {
  const brand = hexToHsl(color) ? color : POSTER_FALLBACK_COLOR;
  const pal = clubPalette({ primary: brand, secondary });
  return {
    '--poster-brand': brand,
    '--poster-ink': pal.primaryInk,
    '--poster-on-brand': pal.onPrimary,
    '--poster-away': pal.hasSecondary ? pal.accent : POSTER_AWAY,
    '--poster-on-away': pal.hasSecondary ? pal.onAccent : '#ffffff',
    '--poster-soft': clubTint(brand, 100, 98)!,
    '--poster-dash': clubTint(brand, 69, 87)!,
  } as React.CSSProperties;
}

type SizeClass = 'hero' | 'normal' | 'compact';

function sizeClassFor(count: number): SizeClass {
  if (count === 1) return 'hero';
  if (count >= 5) return 'compact';
  return 'normal';
}

const POSTER_STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Anton&family=Prompt:wght@400;700;800&display=swap');

.tmc-poster .va-cell {
  background: #fff;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 10px 0 rgba(0,0,0,0.08);
  display: grid;
  grid-template-columns: 240px 1fr 300px;
  align-items: stretch;
  font-family: 'Prompt', sans-serif;
}

/* Date */
.tmc-poster .va-date {
  background: var(--poster-soft);
  border-right: 2px dashed var(--poster-dash);
  display: flex; flex-direction: column;
  align-items: center; justify-content: center;
  padding: 28px 22px;
  text-align: center;
  gap: 8px;
}
.tmc-poster .va-date .day   { font-size: 38px; font-weight: 800; color: var(--poster-ink); line-height: 1;
                  letter-spacing: -0.5px; text-transform: uppercase; }
.tmc-poster .va-date .num   { font-family: 'Anton', 'Arial Black', sans-serif;
                  font-size: 86px; line-height: 0.95; color: #1a1416; letter-spacing: -1px; }
.tmc-poster .va-date .month { font-size: 26px; font-weight: 700; color: #1a1416;
                  text-transform: uppercase; letter-spacing: 1px; line-height: 1; }
.tmc-poster .va-date .time  { margin-top: 10px; font-size: 24px; font-weight: 700; color: var(--poster-ink);
                  background: #fff; border: 2px solid var(--poster-ink);
                  padding: 4px 14px; border-radius: 999px; letter-spacing: 0.5px; }

/* Corps */
.tmc-poster .va-body {
  padding: 28px 36px;
  display: flex; flex-direction: column; justify-content: center;
  gap: 10px; min-width: 0;
}
.tmc-poster .va-body .category {
  font-size: 38px; font-weight: 800; color: #1a1416;
  letter-spacing: -0.4px; line-height: 1.15; overflow-wrap: anywhere;
}
.tmc-poster .va-body .team-no {
  display: inline-flex; align-items: center; gap: 10px;
  font-size: 18px; font-weight: 700; color: var(--poster-ink);
  letter-spacing: 2.5px; text-transform: uppercase;
}
.tmc-poster .va-body .team-no::before {
  content: ''; width: 28px; height: 3px;
  background: var(--poster-brand); border-radius: 2px;
}
.tmc-poster .va-body .vs-line {
  display: flex; align-items: baseline; gap: 20px;
  min-width: 0; margin-top: 6px;
}
.tmc-poster .va-body .vs-line .vs {
  font-family: 'Anton', 'Arial Black', sans-serif; font-style: italic;
  font-size: 50px; color: #1a1416; opacity: 0.18;
  letter-spacing: -1px; line-height: 1;
}
.tmc-poster .va-body .vs-line .opp {
  font-size: 42px; font-weight: 700; color: #1a1416;
  letter-spacing: -0.5px; line-height: 1.05; flex: 1; min-width: 0;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* Phase finale : carte cerclée d'or, pastille dorée du stade sur la ligne de l'équipe */
.tmc-poster .va-cell.stage { box-shadow: 0 0 0 7px ${FINALE_GOLD}, 0 10px 0 7px rgba(0,0,0,0.08); }
.tmc-poster .va-body .team-row { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.tmc-poster .va-stage {
  display: inline-flex; align-items: center; gap: 8px;
  background: ${FINALE_GOLD}; color: #1a1416;
  font-size: 32px; font-weight: 800; letter-spacing: 1.5px; text-transform: uppercase;
  padding: 5px 16px 5px 12px; border-radius: 999px; line-height: 1.2; white-space: nowrap;
}
.tmc-poster .va-cell.hero .va-stage { font-size: 40px; padding: 7px 22px 7px 16px; }
.tmc-poster .va-cell.compact .va-stage { font-size: 22px; padding: 3px 12px 3px 9px; letter-spacing: 1px; }

/* Lieu */
.tmc-poster .va-loc {
  display: flex; flex-direction: column;
  align-items: center; justify-content: center;
  padding: 18px; color: #fff; text-align: center; gap: 14px;
}
.tmc-poster .va-loc.home { background: var(--poster-brand); color: var(--poster-on-brand); }
.tmc-poster .va-loc.away { background: var(--poster-away); color: var(--poster-on-away); }
.tmc-poster .va-loc .icon  { font-size: 90px; line-height: 1; }
/* Keep the longest label (DÉPLACEMENT) inside each fixed-width location column. */
.tmc-poster .va-loc .label { font-size: 26px; font-weight: 800;
                 text-transform: uppercase; letter-spacing: 1px; line-height: 1; white-space: nowrap; }

/* Mode hero */
.tmc-poster .va-cell.hero {
  grid-template-columns: 280px 1fr 340px;
  min-height: 520px;
  align-self: center;
  width: 100%;
}
.tmc-poster .va-cell.hero .va-date  { padding: 36px 22px; gap: 12px; }
.tmc-poster .va-cell.hero .va-date .num   { font-size: 120px; }
.tmc-poster .va-cell.hero .va-date .day   { font-size: 44px; }
.tmc-poster .va-cell.hero .va-date .month { font-size: 32px; }
.tmc-poster .va-cell.hero .va-date .time  { font-size: 32px; padding: 6px 22px; margin-top: 14px; }

.tmc-poster .va-cell.hero .va-body { padding: 40px 48px; gap: 16px; justify-content: center; }
.tmc-poster .va-cell.hero .va-body .category { font-size: 52px; }
.tmc-poster .va-cell.hero .va-body .team-no  { font-size: 24px; letter-spacing: 3px; }
.tmc-poster .va-cell.hero .va-body .team-no::before { width: 40px; height: 4px; }
.tmc-poster .va-cell.hero .va-body .vs-line { margin-top: 14px; align-items: baseline; }
.tmc-poster .va-cell.hero .va-body .vs-line .vs  { font-size: 80px; line-height: 0.9; }
.tmc-poster .va-cell.hero .va-body .vs-line .opp {
  font-size: 60px; white-space: normal; line-height: 1; text-wrap: balance;
}

.tmc-poster .va-cell.hero .va-loc        { padding: 28px 18px; gap: 20px; }
.tmc-poster .va-cell.hero .va-loc .icon  { font-size: 130px; }
.tmc-poster .va-cell.hero .va-loc .label { font-size: 30px; letter-spacing: 1px; }

/* Mode compact */
.tmc-poster .va-cell.compact { grid-template-columns: 200px 1fr 240px; }
.tmc-poster .va-cell.compact .va-date { padding: 6px 16px; gap: 4px; }
.tmc-poster .va-cell.compact .va-date .day   { font-size: 28px; }
.tmc-poster .va-cell.compact .va-date .month { font-size: 20px; }
.tmc-poster .va-cell.compact .va-date .num   { font-size: 60px; line-height: 0.9; }
.tmc-poster .va-cell.compact .va-date .time  { font-size: 18px; padding: 2px 12px; margin-top: 4px; }

.tmc-poster .va-cell.compact .va-body { padding: 16px 24px; gap: 6px; }
.tmc-poster .va-cell.compact .va-body .category { font-size: 28px; }
.tmc-poster .va-cell.compact .va-body .team-no  { font-size: 14px; letter-spacing: 2px; }
.tmc-poster .va-cell.compact .va-body .team-no::before { width: 20px; height: 2px; }
.tmc-poster .va-cell.compact .va-body .vs-line  { gap: 12px; margin-top: 2px; }
.tmc-poster .va-cell.compact .va-body .vs-line .vs  { font-size: 36px; }
.tmc-poster .va-cell.compact .va-body .vs-line .opp { font-size: 30px; }

.tmc-poster .va-cell.compact .va-loc       { gap: 8px; }
.tmc-poster .va-cell.compact .va-loc .icon  { font-size: 56px; }
.tmc-poster .va-cell.compact .va-loc .label { font-size: 22px; letter-spacing: 1px; }

/* Placeholder */
.tmc-poster .va-empty {
  display: flex; align-items: center; justify-content: center;
  height: 100%; text-align: center;
  font-family: 'Prompt', sans-serif;
  font-size: 40px; font-weight: 700; color: var(--poster-on-brand);
}
`;

function MatchCell({ match, size }: { match: TeamMatch; size: SizeClass }) {
  const isHome = match.location === 'home';
  const { day, num, month } = formatMatchDate(match.date);
  const stage = match.stage;
  return (
    <div className={`va-cell ${size === 'normal' ? '' : size}${stage ? ' stage' : ''}`}
         style={size !== 'hero' ? { flex: 1 } : undefined}>
      <div className="va-date">
        <div className="day">{day}</div>
        <div className="num">{num}</div>
        <div className="month">{month}</div>
        <div className="time">{formatMatchTime(match.time)}</div>
      </div>
      <div className="va-body">
        <div className="category">{posterCompetitionLabel(match.competitionName, match.gender, match.ageCategory)}</div>
        <div className="team-row">
          <div className="team-no">Équipe {match.teamNumber}</div>
          {stage && <span className="va-stage">🏆 {stage}</span>}
        </div>
        <div className="vs-line">
          <span className="vs">vs</span>
          <span className="opp">{match.opponent || '—'}</span>
        </div>
      </div>
      <div className={`va-loc ${isHome ? 'home' : 'away'}`}>
        <div className="icon">{isHome ? '🏠' : '✈️'}</div>
        <div className="label">{isHome ? 'Au club' : 'Déplacement'}</div>
      </div>
    </div>
  );
}

interface TeamMatchImagePreviewProps {
  matches: TeamMatch[];
  /** Fond de l'affiche — `config.posters.team_match_background` du club (PR7). Le composant
   *  reste de PRÉSENTATION : c'est `PosterPanel` qui lit la config, parce qu'il monte ce
   *  composant DEUX fois sur le même écran (aperçu + nœud d'export). Absent = aucun fond,
   *  l'aplat uni suffit et l'affiche se génère. */
  background?: string;
  /** `config.brand.color` du club, lu par `PosterPanel` pour la même raison que le fond. */
  color?: string;
  /** Secondaire du club (`brand.color_secondary`, à défaut `brand.color_accent`) : case « Déplacement ». */
  secondary?: string;
  /** Logos déjà tirés (`drawPosterPartners`), lus par `PosterPanel`. Vide = pas de bandeau. */
  partnerLogos?: string[];
}

export default function TeamMatchImagePreview({ matches, background, color = '', secondary = '', partnerLogos = [] }: TeamMatchImagePreviewProps) {
  const size = sizeClassFor(matches.length);
  const gap = size === 'hero' ? 0 : size === 'compact' ? 22 : 32;
  const justify =
    size === 'hero' ? 'center'
    : size === 'compact' ? 'space-between' : 'space-around';

  return (
    <div className="tmc-poster" style={{
      position: 'relative',
      width: POSTER_W, height: POSTER_H,
      ...posterColorVars(color, secondary),
      background: 'var(--poster-brand)', overflow: 'hidden',
      fontFamily: "'Prompt', sans-serif",
    }}>
      <style>{POSTER_STYLES}</style>
      {/* `crossOrigin` est indispensable depuis que le fond vient du Storage (autre origine) :
          `html-to-image` inline les images avant de rendre le canvas, et sans lui l'aperçu
          resterait parfait pendant que le JPEG EXPORTÉ sortirait sans fond. */}
      {background && (
        <img src={background} alt="" crossOrigin="anonymous"
             style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
      )}
      <div style={{
        position: 'absolute',
        // Sans partenaires, les cartes descendent jusqu'à 60 px du bas (plus de grand vide, S7b).
        top: CONTENT_TOP, bottom: partnerLogos.length > 0 ? POSTER_H - CONTENT_BOTTOM : CONTENT_PAD_X,
        left: CONTENT_PAD_X, right: CONTENT_PAD_X,
        display: 'flex', flexDirection: 'column',
        justifyContent: justify, gap, zIndex: 2,
      }}>
        {matches.length === 0
          ? <div className="va-empty">Ajoutez une rencontre…</div>
          : matches.map(m => <MatchCell key={m.id} match={m} size={size} />)}
      </div>
      {partnerLogos.length > 0 && (
        <PosterPartnersBand logos={partnerLogos} left={CONTENT_PAD_X} right={CONTENT_PAD_X} bottom={PARTNERS_BOTTOM}
                            rowHeight={PARTNER_ROW_H} rowGap={PARTNER_ROW_GAP} padX={PARTNER_PAD_X} />
      )}
    </div>
  );
}
