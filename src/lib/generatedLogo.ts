// Logo de repli aux couleurs du club (brief ONBOARDING_IMAGES_DEFAUT, 07/12/2026) : un club sans
// logo (Ten'Up absent, illisible ou trop petit, rien de déposé) reçoit un disque de sa couleur avec
// ses initiales. Dessiné dans le navigateur, envoyé à `club-signup` qui le range dans
// `<club>/config/<ts>-logo-generated.png` (`isGeneratedLogo`), puis remplaçable dans le BO.
//
// Couleurs : `--brand-fill` et `--brand-foreground` de `brandTokens`, la règle de la vitrine — le
// texte atteint 4,5:1 sur le disque, même sur une couleur claire (`#e8c547`).
import { brandTokens } from '../../shared/brandTokens.mjs';

export const GENERATED_LOGO_SIZE = 512;

/** Ce que le dessin attend d'un contexte 2D : rien de plus, pour être testable sans navigateur. */
export type LogoContext = Pick<CanvasRenderingContext2D,
  'fillStyle' | 'font' | 'textAlign' | 'textBaseline' | 'beginPath' | 'arc' | 'fill' | 'fillText' | 'measureText' | 'clearRect'>;

/** Fond du disque et couleur des initiales pour `color`. */
export function generatedLogoColors(color: string): { fill: string; ink: string } {
  const tokens = brandTokens(color);
  return { fill: tokens['--brand-fill'], ink: tokens['--brand-foreground'] };
}

/** Disque plein, initiales centrées ; la taille du texte se réduit pour tenir dans le disque. */
export function drawGeneratedLogo(ctx: LogoContext, size: number, initials: string, color: string): void {
  const { fill, ink } = generatedLogoColors(color);
  const half = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();
  let fontSize = size * (initials.length > 2 ? 0.34 : 0.42);
  const font = (px: number) => `800 ${Math.round(px)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.font = font(fontSize);
  const maxWidth = size * 0.7;
  const width = ctx.measureText(initials).width;
  if (width > maxWidth) { fontSize *= maxWidth / width; ctx.font = font(fontSize); }
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, half, half + fontSize * 0.04);
}

/** PNG du logo dessiné (data URL), ou `null` si le canvas est indisponible. */
export function generatedLogoDataUrl(initials: string, color: string): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GENERATED_LOGO_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawGeneratedLogo(ctx, GENERATED_LOGO_SIZE, initials, color);
  try { return canvas.toDataURL('image/png'); } catch { return null; }
}
