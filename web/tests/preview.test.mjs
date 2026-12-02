// Aperçu éphémère signé (brief admin du site, PR4) : jeton → cookie → brouillon superposé.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
after(() => vite.close());
const { renderRequest } = await vite.ssrLoadModule('/src/server/render.tsx');
const { publicConfig } = await vite.ssrLoadModule('/src/lib/site.ts');
const template = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const runtime = {
  appEnv: 'production', deploymentEnv: 'production', devSlug: 'alpha', previewHosts: [],
  supabaseUrl: 'https://database.example', anonKey: 'public-test-key',
};
const TOKEN = 'A'.repeat(31) + 'b';
const OTHER = 'B'.repeat(31) + 'c';

function config(name) {
  return {
    brand: { name, city: `${name} Ville`, logo: `https://images.example/${name}.png` },
    home: { hero_title: `Bienvenue chez ${name}`, hero_subtitle: `Pratique du sport avec ${name}` },
    club: { president: { name: `Présidence ${name}`, quote: `Présentation du club ${name}` } },
    infra: { courts: [{ label: `Courts ${name}`, count: '2', image: `https://images.example/${name}-courts.jpg` }] },
    pricing: { season: '2026–2027', lessons: [{ name: `Cours ${name}`, price: 100 }] },
    contact: { address_street: `1 rue ${name}`, address_city: `${name} Ville`, address_postal_code: '12345',
      phone: '01 02 03 04 05', opening_hours: [{ day: 'Lundi', time: 'Sur rendez-vous' }] },
  };
}
function fixture() {
  const rows = ['alpha', 'beta'].map(slug => ({ id: `id-${slug}`, slug, name: slug, sport: 'tennis',
    status: 'active', custom_domain: null, site_published: true, club_settings: { config: config(slug) } }));
  const inFuture = new Date(Date.now() + 20 * 60_000).toISOString();
  // Même contrat que `read_site_preview` : le club de la requête doit être celui du jeton.
  const previews = new Map([
    [TOKEN, { club_id: 'id-alpha', expires_at: inFuture,
      config: { pricing: { ...config('alpha').pricing, season: 'SAISON_BROUILLON', lessons: [{ name: 'Cours brouillon', price: 321 }] },
        brand: { name: 'MARQUE_INTERDITE' } } }],
    [OTHER, { club_id: 'id-beta', expires_at: inFuture, config: { home: { hero_title: 'BROUILLON_BETA', hero_subtitle: 'x' } } }],
  ]);
  const rpcCalls = [];
  const fetcher = async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/rest/v1/rpc/read_site_preview') {
      const body = JSON.parse(options.body); rpcCalls.push(body);
      assert.equal(options.method, 'POST'); assert.equal(options.headers.apikey, runtime.anonKey);
      const row = previews.get(body.p_token);
      const valid = row && row.club_id === body.p_club_id && Date.parse(row.expires_at) > Date.now();
      return Response.json(valid ? { config: row.config, expires_at: row.expires_at } : null);
    }
    if (url.pathname !== '/rest/v1/clubs') return Response.json([]);
    const key = url.searchParams.has('slug') ? 'slug' : 'custom_domain';
    const value = url.searchParams.get(key)?.slice(3);
    return Response.json(rows.filter(row => row[key] === value));
  };
  const request = (url = '/', { host = 'alpha.feelike.pro', cookie, env = runtime } = {}) =>
    renderRequest({ url, host, method: 'GET', cookie }, template, env, fetcher);
  return { rows, previews, rpcCalls, request };
}
const bootstrap = html => JSON.parse(html.match(/<script id="site-data" type="application\/json">(.*?)<\/script>/s)[1]);

test('jeton valide : cookie HttpOnly Lax Secure 30 min au plus, 302 sans le jeton, requête conservée', async () => {
  const { request } = fixture();
  const result = await request(`/tarifs?utm=x&preview=${TOKEN}`);
  assert.equal(result.status, 302);
  assert.equal(result.headers.Location, '/tarifs?utm=x');
  assert.equal(result.body, '');
  const cookie = result.headers['Set-Cookie'];
  assert.match(cookie, new RegExp(`^fk_preview=${TOKEN}; Path=/; Max-Age=(\\d+); HttpOnly; SameSite=Lax; Secure$`));
  const maxAge = Number(cookie.match(/Max-Age=(\d+)/)[1]);
  assert.ok(maxAge > 0 && maxAge <= 1800);
  assert.match(result.headers['Cache-Control'], /private, no-store/);
  assert.match(result.headers['X-Robots-Tag'], /noindex/);
  assert.doesNotMatch(JSON.stringify(result.headers.Location), /preview/);
});

test('local (sans Vercel) : cookie sans Secure', async () => {
  const { request } = fixture();
  const result = await request(`/?preview=${TOKEN}`, { host: 'localhost:5173', env: { ...runtime, appEnv: 'development', deploymentEnv: undefined } });
  assert.equal(result.status, 302);
  assert.doesNotMatch(result.headers['Set-Cookie'], /Secure/);
});

test('cookie valide : brouillon fusionné, bandeau, noindex, no-store, canonique propre ; base intacte', async () => {
  const { request, rows } = fixture();
  const result = await request('/tarifs', { cookie: `autre=1; fk_preview=${TOKEN}` });
  assert.equal(result.status, 200);
  assert.match(result.body, /SAISON_BROUILLON/);
  assert.match(result.body, /Cours brouillon/);
  assert.match(result.body, /APERÇU — non publié/);
  assert.equal(result.headers['X-Robots-Tag'], 'noindex, nofollow');
  assert.match(result.headers['Cache-Control'], /private, no-store/);
  assert.match(result.body, /<meta name="robots" content="noindex, follow">/);
  assert.match(result.body, /<link rel="canonical" href="https:\/\/alpha\.feelike\.pro\/tarifs">/);
  assert.doesNotMatch(result.body, new RegExp(`${TOKEN}|MARQUE_INTERDITE`));
  assert.equal(bootstrap(result.body).preview, true);
  assert.equal(rows[0].club_settings.config.pricing.season, '2026–2027');
  // Sans cookie : le site publié, sans bandeau.
  const normal = await request('/tarifs');
  assert.doesNotMatch(normal.body, /SAISON_BROUILLON|APERÇU/);
  assert.match(normal.body, /<meta name="robots" content="index, follow">/);
  assert.equal(bootstrap(normal.body).preview, undefined);
});

test('le jeton ne choisit jamais le club : jeton de beta sur alpha → site normal, cookie effacé', async () => {
  const { request, rpcCalls } = fixture();
  const redirect = await request(`/?preview=${OTHER}`);
  assert.equal(redirect.status, 302);
  assert.match(redirect.headers['Set-Cookie'], /^fk_preview=; Path=\/; Max-Age=0; HttpOnly; SameSite=Lax/);
  assert.equal(rpcCalls.at(-1).p_club_id, 'id-alpha');
  const page = await request('/', { cookie: `fk_preview=${OTHER}` });
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.body, /BROUILLON_BETA|APERÇU/);
  assert.match(page.body, /Bienvenue chez alpha/);
  assert.match(page.headers['Set-Cookie'], /Max-Age=0/);
});

test('jeton invalide, malformé ou expiré : site normal, aucun appel pour un jeton mal formé', async () => {
  const { request, previews, rpcCalls } = fixture();
  for (const bad of ['0', 'x'.repeat(40), '<script>', '']) {
    const before = rpcCalls.length;
    const redirect = await request(`/?preview=${encodeURIComponent(bad)}`);
    assert.equal(redirect.status, 302); assert.equal(redirect.headers.Location, '/');
    assert.match(redirect.headers['Set-Cookie'], /Max-Age=0/);
    assert.equal(rpcCalls.length, before, bad);
  }
  previews.get(TOKEN).expires_at = new Date(Date.now() - 1000).toISOString();
  const expired = await request('/tarifs', { cookie: `fk_preview=${TOKEN}` });
  assert.equal(expired.status, 200);
  assert.doesNotMatch(expired.body, /SAISON_BROUILLON|APERÇU/);
});

test('échec de lecture de l’aperçu : site normal, jamais de 503', async () => {
  const { request } = fixture();
  const fetcher = async (input, options) => {
    if (new URL(input).pathname.startsWith('/rest/v1/rpc/')) throw new Error('timeout');
    return Response.json([{ id: 'id-alpha', slug: 'alpha', name: 'alpha', sport: 'tennis', status: 'active',
      custom_domain: null, site_published: true, club_settings: { config: config('alpha') } }]);
  };
  const result = await renderRequest({ url: '/', host: 'alpha.feelike.pro', cookie: `fk_preview=${TOKEN}` }, template, runtime, fetcher);
  assert.equal(result.status, 200);
  assert.doesNotMatch(result.body, /APERÇU/);
});

test('robots.txt et sitemap.xml ignorent jeton et cookie', async () => {
  const { request, rpcCalls } = fixture();
  for (const path of ['/robots.txt', '/sitemap.xml']) {
    const withParam = await request(`${path}?preview=${TOKEN}`, { cookie: `fk_preview=${TOKEN}` });
    assert.equal(withParam.status, 200, path);
    assert.equal(withParam.headers['Set-Cookie'], undefined);
    assert.doesNotMatch(withParam.body, /preview|SAISON_BROUILLON/);
  }
  assert.equal(rpcCalls.length, 0);
  assert.match((await request('/sitemap.xml')).body, /<loc>https:\/\/alpha\.feelike\.pro\/tarifs<\/loc>/);
});

test('domaine personnalisé : la 308 canonique passe d’abord, jeton compris, sans cookie', async () => {
  const { request, rows, rpcCalls } = fixture();
  rows[0].custom_domain = 'club-alpha.fr';
  const result = await request(`/tarifs?preview=${TOKEN}`);
  assert.equal(result.status, 308);
  assert.equal(result.headers.Location, `https://club-alpha.fr/tarifs?preview=${TOKEN}`);
  assert.equal(result.headers['Set-Cookie'], undefined);
  assert.equal(rpcCalls.length, 0);
  const onCanonical = await request(`/tarifs?preview=${TOKEN}`, { host: 'club-alpha.fr' });
  assert.equal(onCanonical.status, 302);
  assert.match(onCanonical.headers['Set-Cookie'], new RegExp(`^fk_preview=${TOKEN};`));
});

test('« Fermer l’aperçu » : lien vers ?preview=0, qui efface le cookie', async () => {
  const { request } = fixture();
  const page = await request('/tarifs', { cookie: `fk_preview=${TOKEN}` });
  assert.match(page.body, /href="\/tarifs\?preview=0"/);
  const close = await request('/tarifs?preview=0', { cookie: `fk_preview=${TOKEN}` });
  assert.equal(close.status, 302); assert.equal(close.headers.Location, '/tarifs');
  assert.match(close.headers['Set-Cookie'], /^fk_preview=; .*Max-Age=0/);
});

test('publicConfig est idempotente : superposer le brouillon ne déforme pas le reste', () => {
  const once = publicConfig(config('alpha'));
  assert.deepEqual(publicConfig(structuredClone(once)), once);
});
