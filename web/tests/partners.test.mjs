// Brief admin du site, §15 : le site tire l'ordre des partenaires au hasard, à chaque visite.
// Le HTML du serveur et l'hydratation doivent donner le MÊME ordre : la graine voyage avec le
// reste du site dans `#site-data`, et le client recalcule l'ordre à partir d'elle.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

const boSupabasePath = new URL('../../src/lib/supabase.ts', import.meta.url).pathname;
const vite = await createServer({ plugins: [{
  name: 'isolate-bo-config-contract',
  load(id) {
    if (id === boSupabasePath) return 'export const supabase = { from() { throw new Error("Unexpected database access"); } };';
  },
}], server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
after(() => vite.close());
const { renderRequest } = await vite.ssrLoadModule('/src/server/render.tsx');
const { default: App } = await vite.ssrLoadModule('/src/App.tsx');
const { shuffleWithSeed } = await vite.ssrLoadModule('/../shared/posterPartners.ts');
const template = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const runtime = {
  appEnv: 'production', deploymentEnv: 'production', devSlug: 'alpha', previewHosts: [],
  supabaseUrl: 'https://database.example', anonKey: 'public-test-key',
};
const NAMES = ['Boulangerie', 'Garage', 'Pharmacie', 'Banque', 'Fleuriste', 'Opticien', 'Traiteur', 'Assurance'];
const row = {
  id: 'id-alpha', slug: 'alpha', name: 'alpha', sport: 'tennis', status: 'active', custom_domain: null, site_published: true,
  club_settings: { config: {
    brand: { name: 'alpha', city: 'Ville', logo: 'https://images.example/alpha.png' },
    home: { hero_title: 'Bienvenue', hero_subtitle: 'Sport' },
    partners: NAMES.map((name) => ({ name, logo: `https://images.example/${name}.png` })),
  } },
};
const fetcher = async (input) => {
  const url = new URL(input);
  return Response.json(url.pathname === '/rest/v1/clubs' ? [row] : []);
};
const request = () => renderRequest({ url: '/', host: 'alpha.feelike.pro', method: 'GET' }, template, runtime, fetcher);
const bootstrap = (html) => JSON.parse(html.match(/<script id="site-data" type="application\/json">(.*?)<\/script>/s)[1]);
/** Partenaires dans l'ordre du HTML : le texte alternatif de chaque logo de la bande. */
const order = (markup) => {
  const band = markup.split('Ils soutiennent le club')[1];
  return [...band.matchAll(/<img[^>]*alt="([^"]*)"/g)].map((m) => m[1]).filter((alt) => NAMES.includes(alt));
};

test('le HTML suit l’ordre tiré par la graine de la requête, transmise au client', async () => {
  const result = await request();
  assert.equal(result.status, 200);
  const site = bootstrap(result.body);
  assert.equal(typeof site.partnerSeed, 'number');
  const html = order(result.body.split('<div id="root">')[1]);
  assert.deepEqual(html, shuffleWithSeed(NAMES, site.partnerSeed));
  assert.deepEqual([...html].sort(), [...NAMES].sort(), 'every partner, once');
  // Hydratation : le client rend `App` avec le même `site` — même ordre, rien ne « saute ».
  const client = renderToString(React.createElement(StaticRouter, { location: '/' }, React.createElement(App, { site })));
  assert.deepEqual(order(client), html);
});

test('l’ordre change d’une visite à l’autre', async () => {
  const orders = new Set();
  for (let i = 0; i < 12; i++) orders.add(order((await request()).body).join(','));
  assert.ok(orders.size > 1, 'shuffled per request');
});

test('shuffleWithSeed : même graine → même ordre, sans perte ni doublon, sans toucher l’entrée', () => {
  const input = [...NAMES];
  assert.deepEqual(shuffleWithSeed(input, 42), shuffleWithSeed(input, 42));
  assert.notDeepEqual(shuffleWithSeed(input, 42), shuffleWithSeed(input, 43));
  assert.deepEqual([...shuffleWithSeed(input, 7)].sort(), [...NAMES].sort());
  assert.deepEqual(input, NAMES);
  assert.deepEqual(shuffleWithSeed([], 1), []);
});
