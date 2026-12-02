import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App from '../App';
import { loadHomeFeeds } from './feeds';
import { newPartnerSeed } from '../../../shared/posterPartners.ts';
import { isPublished, isReadyForIndexing, pageAt, PAGES } from '../lib/site';
import { escapeHtml, headMarkup, jsonForHtml } from '../lib/seo';
import { brandTokens } from '../lib/tokens';
import { hostname, isProduction, isProductionAlias, loadSite, SiteError, type Runtime } from './tenant';
import { applyPreview, PREVIEW_PARAM, previewCookie, previewCookieOf, readPreview } from './preview';

export type HttpResult = { status: number; headers: Record<string, string>; body: string };
const noCache = {
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store', 'Vercel-CDN-Cache-Control': 'no-store',
};
export const unavailable = (status: number, title: string): HttpResult => ({
  status,
  headers: { ...noCache, 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, follow',
    ...(status === 503 ? { 'Retry-After': '60' } : {}) },
  body: `<!doctype html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><meta name="robots" content="noindex, follow"></head><body style="margin:0;background:#f8fafc;color:#0f172a;font-family:system-ui,sans-serif"><main style="box-sizing:border-box;max-width:32rem;margin:12vh auto;padding:2rem"><p style="font-size:.75rem;letter-spacing:.15em;text-transform:uppercase;color:#64748b">Feelike</p><h1 style="font-size:1.75rem;line-height:1.2">${escapeHtml(title)}</h1><p>${status === 503 ? 'Veuillez réessayer dans quelques instants.' : 'Cette adresse ne correspond à aucune page disponible ou le club est actuellement indisponible. Vérifiez le lien reçu ou contactez votre club.'}</p><p style="margin-top:2rem"><a href="" style="color:inherit">Réessayer</a></p></main></body></html>`,
});

export async function renderRequest(
  request: { url: string; host: string; method?: string; cookie?: string }, template: string, runtime: Runtime,
  fetcher: typeof fetch = fetch,
): Promise<HttpResult> {
  try {
    if (!['GET', 'HEAD'].includes(request.method || 'GET')) {
      const result = unavailable(405, 'Méthode non autorisée');
      result.headers.Allow = 'GET, HEAD'; return result;
    }
    // N'utilise ni forwarded-host, ni un paramètre de requête pour résoudre le club.
    if (!request.url.startsWith('/') || request.url.startsWith('//') || request.url.includes('\\')) {
      return unavailable(404, 'Page introuvable');
    }
    const url = new URL(request.url, 'https://request.invalid');
    const rawPath = url.pathname;
    const path = rawPath === '/' ? '/' : rawPath.replace(/\/+$/, '');
    // L'ancien site WordPress utilisait aussi l'alias www de Castelsarrasin.
    const castelsarrasinDomain = 'tennisclubcastelsarrasin.fr';
    const host = hostname(request.host);
    const castelsarrasinHosts = [castelsarrasinDomain, `www.${castelsarrasinDomain}`];
    // Respecter d'abord le domaine enregistré, qui peut inclure www.
    const site = await loadSite(request.host, runtime, fetcher).catch(error => {
      if (!isProduction(runtime) || !castelsarrasinHosts.includes(host)
          || !(error instanceof SiteError) || error.status !== 404) throw error;
      const alternateHost = host === castelsarrasinDomain ? `www.${castelsarrasinDomain}` : castelsarrasinDomain;
      return loadSite(alternateHost, runtime, fetcher);
    });
    const legacyPaths: Record<string, string> = {
      '/club-tennis-castelsarrasin': '/club',
      '/tarifs-club-license': '/tarifs',
      '/actualites': '/',
    };
    const legacyTarget = castelsarrasinHosts.includes(new URL(site.origin).hostname)
      && Object.prototype.hasOwnProperty.call(legacyPaths, path) ? legacyPaths[path] : undefined;
    const page = pageAt(legacyTarget ?? path);
    // L’alias Vercel sert le site sans indexation ni redirection vers le futur domaine canonique.
    const production = isProduction(runtime) && !isProductionAlias(request.host, runtime);
    // SaaS S2 : un club self-serve reste hors index tant qu'il n'a pas publié son site (S8).
    const ready = isReadyForIndexing(site.config) && site.club.site_published !== false;
    const headers: Record<string, string> = { ...noCache, 'Content-Type': 'text/html; charset=utf-8' };
    if (!production || !ready) headers['X-Robots-Tag'] = 'noindex, follow';
    // Aperçu (brief admin du site, PR4) : jamais pour robots.txt ni sitemap.xml. Le club est
    // déjà résolu par le domaine ; le jeton du cookie n'est lu que pour CE club.
    const feed = ['/robots.txt', '/sitemap.xml'].includes(path);
    const cookieToken = feed || url.searchParams.has(PREVIEW_PARAM) ? null : previewCookieOf(request.cookie);
    if (cookieToken) {
      const preview = await readPreview(cookieToken, site.club.id, runtime, fetcher);
      if (preview) {
        applyPreview(site, preview);
        headers['X-Robots-Tag'] = 'noindex, nofollow';
      } else headers['Set-Cookie'] = previewCookie(cookieToken, null, runtime);
    }
    // Toute URL de page retirée ou vide garde un vrai 404, y compris sur un alias.
    // L'accueil vide reste un écran d'identité utile, explicitement noindex.
    const notFound = (!page && !['/robots.txt', '/sitemap.xml'].includes(path)) ||
      Boolean(page && (!site.config[page.key].published || (page.key !== 'home' && !isPublished(site.config, page))));
    if (legacyTarget !== undefined && page && isPublished(site.config, page)) {
      return { status: 308, headers: { ...headers, Location: `${production ? site.origin : ''}${legacyTarget}${url.search}` }, body: '' };
    }
    if (notFound) headers['X-Robots-Tag'] = 'noindex, follow';
    if (!notFound && ((production && hostname(request.host) !== new URL(site.origin).hostname) || rawPath !== path)) {
      return { status: 308, headers: { ...headers, Location: `${production ? site.origin : ''}${path}${url.search}` }, body: '' };
    }
    // Après les redirections canoniques (qui gardent la requête) : le cookie se pose sur le
    // domaine définitif, puis une 302 retire le jeton de l'adresse. Jeton invalide → cookie effacé.
    if (!feed && url.searchParams.has(PREVIEW_PARAM)) {
      const token = url.searchParams.get(PREVIEW_PARAM) || '';
      const preview = await readPreview(token, site.club.id, runtime, fetcher);
      url.searchParams.delete(PREVIEW_PARAM);
      return { status: 302, body: '', headers: { ...noCache, 'X-Robots-Tag': 'noindex, nofollow',
        'Set-Cookie': previewCookie(token, preview, runtime), Location: `${path}${url.search}` } };
    }
    if (path === '/robots.txt') {
      return { status: 200, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
        body: `User-agent: *\nAllow: /\n${production && ready ? `Sitemap: ${site.origin}/sitemap.xml\n` : ''}` };
    }
    if (path === '/sitemap.xml') {
      const pages = production && ready ? PAGES.filter(p => isPublished(site.config, p)) : [];
      return { status: 200, headers: { ...headers, 'Content-Type': 'application/xml; charset=utf-8' },
        body: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map(p => `<url><loc>${escapeHtml(site.origin + p.path)}</loc></url>`).join('')}</urlset>` };
    }
    if (!notFound && path === '/') site.feeds = await loadHomeFeeds(site, runtime, fetcher);
    // Un ordre des partenaires par visite (brief admin du site, §15) : l'ordre saisi au BO
    // n'a plus d'effet, et aucun partenaire ne garde la première place.
    site.partnerSeed = newPartnerSeed();
    const markup = renderToString(<StaticRouter location={path}><App site={site} /></StaticRouter>);
    const css = Object.entries(brandTokens(site.config.brand.color)).map(([key, value]) => `${key}:${value}`).join(';');
    const body = template
      .replace('<!--site-head-->', () => notFound
        ? `<title>Page introuvable — ${escapeHtml(site.clubName)}</title><meta name="robots" content="noindex, follow">`
        : headMarkup(site, page!, production && ready && !site.preview && isPublished(site.config, page!)))
      // Plus spécifique que les valeurs :root de repli, quel que soit l’ordre des CSS du build.
      .replace('<!--site-style-->', () => `<style>html:root{${css}}</style>`)
      .replace('<!--site-app-->', () => markup)
      .replace('<!--site-data-->', () => `<script id="site-data" type="application/json">${jsonForHtml(site)}</script>`);
    return { status: notFound ? 404 : 200, headers, body };
  } catch (error) {
    return unavailable(error instanceof SiteError ? error.status : 503,
      error instanceof SiteError ? error.message : 'Site temporairement indisponible');
  }
}
