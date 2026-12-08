// Visuel de fin de rencontre (fil 1080×1350 ou Story 1080×1920) — rendu canvas partagé par le BO et la PWA.
import { FINALE_GOLD, fitPosterHeading, orderedResultLines, photoCrop, posterPlayerLabel, type PosterLine } from './resultPoster.ts';
import { clubPalette } from './clubPalette.ts';

export interface ResultPosterInput {
  rencontre: { date_heure: string; domicile: boolean; club_adverse: string; wo: boolean };
  lines: PosterLine[];
  /** Marque du club : `logo`, `color` et la secondaire (`color_secondary`, à défaut `color_accent`). */
  config: { brand: { logo?: string; color?: string; color_secondary?: string; color_accent?: string } };
  /** Partenaires à poser en pied, déjà tirés (`drawPosterPartners`) : 10 au plus. */
  partners: { logo?: string; name?: string }[];
  clubName: string;
  heading: string;
  stage: string;
  /** Stade de phase finale (`resultPosterTitles`), en pastille dorée au-dessus du score ; absent en poule. */
  phase?: string | null;
  /** Verdict d'une victoire en phase finale (« QUALIFIÉS POUR LA DEMI-FINALE », « CHAMPIONS »). */
  winVerdict?: string | null;
  result: { club: number; adverse: number };
  model: 'photo' | 'details';
  photo: string;
  crop: { x: number; y: number; zoom: number };
  /** `feed` : 1080×1350 (fil, 4:5, défaut) ; `story` : 1080×1920 (Story, 9:16, zones sûres en haut et en bas). */
  format?: 'feed' | 'story';
}

/** Dimensions du PNG selon le format. */
export function resultPosterSize(format: ResultPosterInput['format'] = 'feed') {
  return { width: 1080, height: format === 'story' ? 1920 : 1350 };
}
/** Zones laissées libres pour l'interface d'Instagram / Facebook en Story. */
const STORY_SAFE = { top: 230, bottom: 320 };

function imageUrl(value: string) {
  if (/^(https?:|data:|blob:)/.test(value)) return value;
  return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/content-images/${value.split('/').map(encodeURIComponent).join('/')}`;
}

export function loadPosterImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => { image.src = ''; reject(new Error('Chargement de l’image trop long. Réessayez.')); }, 15000);
    image.onload = () => { clearTimeout(timeout); resolve(image); };
    image.onerror = () => { clearTimeout(timeout); reject(new Error('Une photo ou un logo ne peut pas être chargé. Vérifiez l’image et son accès public.')); };
    image.src = imageUrl(src);
  });
}

/** Logos par rangée : une seule rangée jusqu'à 5, sinon 2 rangées équilibrées (10 → 5 + 5, 7 → 4 + 3). */
export const MAX_POSTER_PARTNERS = 10;

function partnersPerRow(partnerCount: number): number {
  return partnerCount <= 5 ? partnerCount : Math.ceil(partnerCount / 2);
}

/** Hauteur du pied : partenaires sur 2 rangées au plus, sans titre. */
export function resultPosterFooterHeight(count: number): number {
  const partnerCount = Math.min(count, MAX_POSTER_PARTNERS);
  if (!partnerCount) return 190;
  return 36 + Math.ceil(partnerCount / partnersPerRow(partnerCount)) * 92;
}

export async function renderResultPoster(input: ResultPosterInput): Promise<string> {
  const { rencontre, config, result, model, crop } = input;
  // 10 partenaires au plus (deux rangées), comme les vidéos.
  const partners = input.partners.slice(0, MAX_POSTER_PARTNERS);
  const sources = [...partners.map(p => p.logo || ''), config.brand.logo || '', model === 'photo' ? input.photo : ''];
  const images = await Promise.all(sources.map(src => src ? loadPosterImage(src) : null));
  const canvas = document.createElement('canvas');
  const story = input.format === 'story';
  const H = resultPosterSize(input.format).height;
  // Haut du bandeau ; en Story, le contenu commence et finit dans la zone sûre.
  const top = story ? STORY_SAFE.top : 0;
  canvas.width = 1080;
  canvas.height = H;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Votre navigateur ne permet pas de générer cette image.');
  const ctx = context;
  const brand = /^#[\da-f]{6}$/i.test(config.brand.color || '') ? config.brand.color! : '#e51828';
  // Palette dérivée des couleurs du back-office : texte sur la principale clair ou foncé selon la
  // luminance (≥ 4,5:1), principale assombrie pour le texte sur fond clair, filet en secondaire.
  const pal = clubPalette({ primary: brand, secondary: config.brand.color_secondary || config.brand.color_accent });
  const ink = '#191919';
  const ivory = '#faf7f1';
  const footerHeight = resultPosterFooterHeight(partners.length);
  const footerY = H - (story ? STORY_SAFE.bottom : 0) - footerHeight;
  ctx.fillStyle = ivory;
  ctx.fillRect(0, 0, 1080, H);
  function text(value: string, x: number, y: number, size: number, color = ink, maxWidth = 980, align: CanvasTextAlign = 'left', weight = 700) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    let fitted = size;
    do { ctx.font = `${weight} ${fitted}px Arial, sans-serif`; if (ctx.measureText(value).width <= maxWidth) break; fitted--; } while (fitted > 20);
    if (ctx.measureText(value).width > maxWidth) {
      while (value.length && ctx.measureText(value + '…').width > maxWidth) value = value.slice(0, -1);
      value += '…';
    }
    ctx.fillText(value, x, y);
  }
  function contain(image: HTMLImageElement, x: number, y: number, w: number, h: number) {
    const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const iw = image.naturalWidth * scale, ih = image.naturalHeight * scale;
    ctx.drawImage(image, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  }
  /** Pastille dorée du stade de phase finale, centrée en `cx`. */
  function stagePill(label: string, cx: number, y: number, size: number, height: number) {
    const value = label.toUpperCase();
    ctx.font = `800 ${size}px Arial, sans-serif`;
    const width = ctx.measureText(value).width + height;
    ctx.beginPath(); ctx.roundRect(cx - width / 2, y, width, height, height / 2);
    ctx.fillStyle = FINALE_GOLD; ctx.fill();
    centeredText(value, cx, y + height / 2 + 1, size, ink, width, 'center', 800);
  }
  function rule(y: number) { ctx.fillStyle = '#dedbd5'; ctx.fillRect(50, y, 980, 2); }
  function centeredText(value: string, x: number, y: number, size: number, color = ink, maxWidth = 980, align: CanvasTextAlign = 'left', weight = 700) {
    ctx.save();
    ctx.textBaseline = 'middle';
    text(value, x, y, size, color, maxWidth, align, weight);
    ctx.restore();
  }
  function clubLabel(value: string, x: number, y: number) {
    const words = value.toUpperCase().split(/\s+/);
    const rows: string[] = [];
    ctx.font = '700 29px Arial, sans-serif';
    let row = '';
    for (const word of words) {
      const next = row ? `${row} ${word}` : word;
      if (row && ctx.measureText(next).width > 300) { rows.push(row); row = word; }
      else row = next;
    }
    if (row) rows.push(row);
    const visible = rows.slice(0, 3);
    if (rows.length > 3) visible[2] += '…';
    visible.forEach((label, index) => centeredText(label, x, y + (index - (visible.length - 1) / 2) * 36, 29, ink, 300, 'center'));
    ctx.fillStyle = pal.accentInk;
    ctx.fillRect(x - 48, y + 64, 96, 3);
  }
  // Same header for both models: competition (never truncated), then team · round · date · venue, club emblem.
  function band() {
    ctx.fillStyle = brand;
    ctx.fillRect(0, top, 1080, 150);
    const headingWidth = 840;
    const fit = fitPosterHeading((value, size) => { ctx.font = `700 ${size}px Arial, sans-serif`; return ctx.measureText(value).width; }, input.heading.toUpperCase(), headingWidth);
    const lineHeight = fit.size * 1.2;
    const headingTop = top + (fit.lines.length === 1 ? 52 : 40);
    fit.lines.forEach((line, index) => centeredText(line, 50, headingTop + index * lineHeight, fit.size, pal.onPrimary, headingWidth));
    const date = new Date(rencontre.date_heure).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
    const details = [input.stage, date, rencontre.domicile ? 'À domicile' : 'À l’extérieur'].join(' · ').toUpperCase();
    centeredText(details, 50, top + (fit.lines.length === 1 ? 104 : 114), 21, pal.onPrimary, headingWidth, 'left', 400);
    const logo = images[partners.length];
    if (logo) {
      ctx.save();
      ctx.beginPath(); ctx.arc(978, top + 75, 44, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.clip();
      contain(logo, 937, top + 34, 82, 82);
      ctx.restore();
    }
  }
  const verdict = rencontre.wo ? 'FORFAIT (WO)' : result.club > result.adverse ? input.winVerdict || 'VICTOIRE' : result.club === result.adverse ? 'MATCH NUL' : 'DÉFAITE';
  const score = `${result.club} – ${result.adverse}`;
  if (model === 'photo') {
    const photo = images[partners.length + 1];
    if (!photo) throw new Error('Choisissez une photo pour ce modèle.');
    // En Story, la photo passe aussi derrière la zone sûre du haut.
    const photoTop = story ? 0 : 150;
    const height = footerY - photoTop;
    const { sx, sy, sw, sh } = photoCrop(photo.naturalWidth, photo.naturalHeight, 1080, height, crop.x, crop.y, crop.zoom);
    ctx.drawImage(photo, sx, sy, sw, sh, 0, photoTop, 1080, height);
    const gradient = ctx.createLinearGradient(0, footerY - 510, 0, footerY);
    gradient.addColorStop(0, 'rgba(0,0,0,0)'); gradient.addColorStop(0.5, 'rgba(0,0,0,0.65)'); gradient.addColorStop(1, 'rgba(0,0,0,0.9)');
    ctx.fillStyle = gradient; ctx.fillRect(0, footerY - 510, 1080, 510);
    if (input.phase) stagePill(input.phase, 540, footerY - 430, 34, 64);
    text(score, 540, footerY - 205, 180, '#ffffff', 900, 'center');
    text(input.clubName.toUpperCase(), 280, footerY - 137, 34, '#ffffff', 445, 'center');
    text(rencontre.club_adverse.toUpperCase(), 800, footerY - 137, 34, '#ffffff', 445, 'center');
    // Le bandeau s'élargit pour un verdict long (« QUALIFIÉS POUR LA DEMI-FINALE »), en or s'il est
    // celui d'une victoire en phase finale.
    const qualified = Boolean(input.winVerdict) && verdict === input.winVerdict;
    ctx.font = '700 29px Arial, sans-serif';
    const verdictWidth = Math.min(900, Math.max(370, ctx.measureText(verdict).width + 50));
    ctx.fillStyle = qualified ? FINALE_GOLD : brand; ctx.fillRect(540 - verdictWidth / 2, footerY - 95, verdictWidth, 58);
    text(verdict, 540, footerY - 54, 29, qualified ? ink : pal.onPrimary, verdictWidth - 25, 'center');
  } else {
    const lines = orderedResultLines(input.lines);
    const hasGroups = lines.some(line => line.match_type === 'simple') && lines.some(line => line.match_type === 'double');
    const groupGap = hasGroups ? 26 : 0;
    const units = lines.reduce((sum, line) => sum + (line.match_type === 'double' ? 1.35 : 1), 0);
    const unitHeight = Math.min(140, (footerY - 55 - (top + 475) - groupGap) / Math.max(units, 1));
    // En Story, score et matchs sont centrés dans la hauteur libre (sinon un grand vide sous la liste).
    const used = lines.length && !rencontre.wo ? units * unitHeight + groupGap : 300;
    const shift = story ? Math.max(0, (footerY - 55 - (top + 475) - used) / 2) : 0;
    const block = top + shift;
    clubLabel(input.clubName, 215, block + 290);
    clubLabel(rencontre.club_adverse, 865, block + 290);
    if (input.phase) stagePill(input.phase, 540, block + 168, 24, 46);
    centeredText(score, 540, block + 295, 146, pal.primaryInk, 330, 'center');
    centeredText(verdict, 540, block + 388, 22, ink, 900, 'center', input.winVerdict && verdict === input.winVerdict ? 800 : 400);
    const listTop = block + 475;
    centeredText('CLUB', 240, block + 440, 19, '#555555', 325, 'left', 400);
    centeredText('ADVERSAIRES', 595, block + 440, 19, '#555555', 325, 'left', 400);
    const counts = { simple: 0, double: 0 };
    let y = listTop;
    rule(y);
    if (!lines.length || rencontre.wo) centeredText(rencontre.wo ? 'Rencontre décidée par forfait' : 'Détail des matchs non disponible', 540, listTop + used / 2, 32, ink, 950, 'center', 400);
    else lines.forEach((line, index) => {
      if (index > 0 && line.match_type === 'double' && lines[index - 1].match_type === 'simple') { y += groupGap; rule(y); }
      const rowHeight = unitHeight * (line.match_type === 'double' ? 1.35 : 1);
      const center = y + rowHeight / 2;
      const number = ++counts[line.match_type];
      centeredText(`${line.match_type === 'simple' ? 'SIMPLE' : 'DOUBLE'} ${number}`, 50, center, 22, ink, 155);
      ctx.fillStyle = '#dedbd5'; ctx.fillRect(206, center - 20, 1, 40);
      // Nom manquant ou masqué par Ten'Up : un tiret neutre, jamais « Joueur ANONYME ».
      const labels = [line.joueurs_club, line.joueurs_adverse].map(players => {
        const named = players.map(posterPlayerLabel).filter(Boolean);
        return named.length ? named : ['—'];
      });
      const playerCount = Math.max(labels[0].length, labels[1].length);
      const spacing = Math.min(30, rowHeight / (playerCount + 1));
      const startY = center - playerCount * spacing / 2;
      labels.forEach((names, side) => names.forEach((name, playerIndex) =>
        centeredText(name, side ? 595 : 240, startY + playerIndex * spacing, 24, ink, 325, 'left', 400)));
      if (line.score) centeredText(line.score, 540, startY + playerCount * spacing, 23, ink, 690, 'center', 700);
      ctx.beginPath(); ctx.arc(993, center, 23, 0, Math.PI * 2);
      ctx.fillStyle = line.gagnant === 'club' ? brand : ink; ctx.fill();
      // Draw the status marks directly: no dependency on a platform's symbol font.
      ctx.save(); ctx.strokeStyle = line.gagnant === 'club' ? pal.onPrimary : '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      if (line.gagnant === 'club') {
        ctx.moveTo(983, center); ctx.lineTo(990, center + 7); ctx.lineTo(1003, center - 7);
      } else {
        ctx.moveTo(987, center - 6); ctx.lineTo(999, center + 6);
        ctx.moveTo(999, center - 6); ctx.lineTo(987, center + 6);
      }
      ctx.stroke(); ctx.restore();
      y += rowHeight;
      rule(y);
    });
  }

  band();
  // Export always includes configured partners, independently of the website visibility flag.
  // En Story, le blanc du pied descend jusqu'en bas (zone sûre).
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, footerY, 1080, H - footerY);
  rule(footerY);
  if (!partners.length) text(input.clubName.toUpperCase(), 540, footerY + 48, 22, ink, 950, 'center');
  const perRow = partnersPerRow(partners.length);
  partners.forEach((partner, index) => {
    const row = Math.floor(index / perRow);
    const count = Math.min(perRow, partners.length - row * perRow);
    const width = 980 / count;
    const x = 50 + (index % perRow) * width;
    const y = footerY + 30 + row * 92;
    const image = images[index];
    if (image) contain(image, x + 20, y, width - 40, 66);
    else text(partner.name || '', x + width / 2, y + 43, 26, ink, width - 40, 'center');
  });
  return canvas.toDataURL('image/png');
}
