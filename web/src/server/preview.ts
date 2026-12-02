// Aperçu éphémère signé (brief admin du site, PR4, §8 option B).
//
// `?preview=JETON` arrive depuis le bouton « Aperçu » du BO. Le jeton est vérifié auprès de
// `read_site_preview`, pour le club DÉJÀ résolu par le domaine (le jeton ne choisit jamais le
// club), puis rangé dans un cookie HttpOnly ; une 302 retire le jeton de l'adresse, de
// l'historique et du Referer. Les requêtes suivantes superposent le brouillon à la config.
import { publicConfig, type Site } from '../lib/site';
import type { Runtime } from './tenant';

export const PREVIEW_PARAM = 'preview';
export const PREVIEW_COOKIE = 'fk_preview';
/** Durée maximale de l'aperçu (la fonction SQL en fixe l'échéance réelle). */
const MAX_AGE_S = 30 * 60;
/** 192 bits en base64url, tel que `create_site_preview` les produit. */
const TOKEN = /^[A-Za-z0-9_-]{32}$/;

export type Preview = { config: Record<string, unknown>; expiresAt: string };

export function previewCookieOf(cookieHeader: string | undefined): string | null {
  for (const part of (cookieHeader || '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === PREVIEW_COOKIE) return rest.join('=') || null;
  }
  return null;
}

/** Brouillon valable pour CE club, ou `null` : un échec de lecture rend le site normal. */
export async function readPreview(
  token: string | null, clubId: string, runtime: Runtime, fetcher: typeof fetch,
): Promise<Preview | null> {
  if (!token || !TOKEN.test(token)) return null;
  try {
    const response = await fetcher(new URL('/rest/v1/rpc/read_site_preview', runtime.supabaseUrl), {
      method: 'POST',
      headers: { apikey: runtime.anonKey, Authorization: `Bearer ${runtime.anonKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_club_id: clubId }),
      cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data = await response.json() as { config?: unknown; expires_at?: unknown } | null;
    const config = data?.config;
    if (!config || typeof config !== 'object' || Array.isArray(config) || typeof data.expires_at !== 'string') return null;
    if (!(Date.parse(data.expires_at) > Date.now())) return null;
    return { config: config as Record<string, unknown>, expiresAt: data.expires_at };
  } catch { return null; }
}

/** Superpose le brouillon (clés racines entières) puis repasse par `publicConfig()`. */
export function applyPreview(site: Site, preview: Preview): void {
  const draft: Record<string, unknown> = {};
  for (const key of ['home', 'pricing', 'partners'] as const) {
    if (Object.prototype.hasOwnProperty.call(preview.config, key)) draft[key] = preview.config[key];
  }
  site.config = publicConfig({ ...site.config, ...draft });
  site.preview = true;
}

/** `Secure` dès qu'on est servi par Vercel (toujours en HTTPS) ; pas en local (http://127.0.0.1). */
export function previewCookie(token: string, preview: Preview | null, runtime: Runtime): string {
  const secure = runtime.deploymentEnv ? '; Secure' : '';
  const maxAge = preview
    ? Math.max(0, Math.min(MAX_AGE_S, Math.floor((Date.parse(preview.expiresAt) - Date.now()) / 1000)))
    : 0;
  return `${PREVIEW_COOKIE}=${preview ? token : ''}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}
