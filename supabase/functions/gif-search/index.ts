import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { toGifs } from './gifs.ts';

// Recherche de GIF pour le fil du live (docs/pwa-live-activity.md, « GIF »). Intermédiaire vers
// l'API KLIPY : la clé (secret KLIPY_API_KEY) ne quitte pas le serveur, seuls les membres d'un
// club peuvent chercher (live_can_animate), le filtre de contenu est au plus strict (`high`) et
// les publicités (éléments sans `file`) sont écartées. Requête vide : GIF tendance.
// Les logs ne contiennent ni la recherche ni l'utilisateur.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json', 'Cache-Control': 'no-store',
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify({ success: status === 200, ...body }), { status, headers });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PER_PAGE = 24;
async function customerId(user: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`feelike-gif:${user}`));
  return [...new Uint8Array(digest)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  const started = Date.now();
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'Connexion requise.' });
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return json(401, { error: 'Session expirée. Reconnectez-vous.' });
    const raw = await req.text();
    if (raw.length > 2_000) return json(413, { error: 'Requête trop volumineuse.' });
    let body: { club_id?: unknown; q?: unknown; page?: unknown };
    try { body = JSON.parse(raw); } catch { return json(400, { error: 'Requête invalide.' }); }
    if (typeof body?.club_id !== 'string' || !uuid.test(body.club_id)) return json(400, { error: 'Requête invalide.' });
    const q = typeof body.q === 'string' ? body.q.trim().slice(0, 80) : '';
    const page = Number.isInteger(body.page) && (body.page as number) >= 1 && (body.page as number) <= 20 ? body.page as number : 1;
    const { data: member, error: memberError } = await client.rpc('live_can_animate', { p_club: body.club_id });
    if (memberError || member !== true) return json(403, { error: 'Réservé aux membres du club.' });
    const key = Deno.env.get('KLIPY_API_KEY');
    if (!key) {
      console.log(JSON.stringify({ fn: 'gif-search', status: 'unconfigured' }));
      return json(503, { error: 'Les GIF ne sont pas encore disponibles.' });
    }
    const params = new URLSearchParams({
      page: String(page), per_page: String(PER_PAGE), customer_id: await customerId(user.id),
      locale: 'fr', content_filter: 'high', format_filter: 'gif,webp',
    });
    if (q) params.set('q', q);
    const response = await fetch(
      `https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${q ? 'search' : 'trending'}?${params}`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (!response.ok) {
      console.log(JSON.stringify({ fn: 'gif-search', status: 'upstream', http: response.status, latency_ms: Date.now() - started }));
      return json(502, { error: response.status === 429 ? 'Trop de recherches, réessayez dans un moment.' : 'Recherche de GIF indisponible.' });
    }
    const payload = await response.json();
    const gifs = toGifs(payload?.data?.data);
    console.log(JSON.stringify({ fn: 'gif-search', status: 'ok', mode: q ? 'search' : 'trending', count: gifs.length, latency_ms: Date.now() - started }));
    return json(200, { gifs, has_next: payload?.data?.has_next === true, page });
  } catch (error) {
    console.log(JSON.stringify({ fn: 'gif-search', status: 'error', message: String(error).slice(0, 200), latency_ms: Date.now() - started }));
    return json(500, { error: 'Recherche de GIF indisponible.' });
  }
});
