import { normalizeTenupPoolUrl, validateTenupPool } from '../../../shared/tenupPool.mjs';
import { normalizeTenupCompetitionUrl } from '../../../shared/tenupCompetitionUrl.mjs';
import { normalizeTenupClubUrl, validateTenupClub } from '../../../shared/tenupClub.mjs';
import { validateTenupFinal } from '../../../shared/tenupFinal.mjs';
import { opponentLinks, refreshClubLogos, validateTenupOpponentClubs } from '../../../shared/tenupOpponentLogos.mjs';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json', 'Cache-Control': 'no-store',
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  // Lecture comptée par le contrôle SQL (`team_tenup_read_begin`). Si le worker ou l'Edge échoue
  // ensuite, elle est marquée en échec : elle ne compte plus dans le quota ni le plafond d'essai,
  // seulement dans le garde-fou des échecs. Sans ce marquage, elle reste comptée.
  let read: { actor: string; club: string; clubImport: boolean } | null = null;
  const failed = async (status: number, error: string) => {
    const counted = read;
    read = null;
    if (counted) {
      try {
        const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
        await admin.rpc('team_tenup_read_failed', { p_actor: counted.actor, p_club: counted.club, p_club_import: counted.clubImport });
      } catch { /* la lecture reste comptée */ }
    }
    return json(status, { error });
  };
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'Connexion requise.' });
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return json(401, { error: 'Session expirée. Reconnectez-vous.' });
    // The worker address is deployment configuration, never client-controlled.
    const worker = Deno.env.get('TENUP_WORKER_URL');
    const token = Deno.env.get('TENUP_WORKER_TOKEN');
    if (!worker || !token) return json(503, { error: 'La synchronisation Ten’Up n’est pas encore disponible. La saisie manuelle reste possible.' });
    // A bare origin uses the standalone route. Vercel can use its direct function
    // endpoint, avoiding dependency on a deployment's rewrite configuration.
    const workerEndpoint = new URL(worker);
    if (workerEndpoint.pathname === '/') workerEndpoint.pathname = '/extract';
    const workerHeaders: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const bypass = Deno.env.get('TENUP_WORKER_BYPASS_TOKEN');
    if (bypass) workerHeaders['x-vercel-protection-bypass'] = bypass;
    const raw = await req.text();
    if (raw.length > 2048) return json(413, { error: 'Requête trop volumineuse.' });
    let body;
    try { body = JSON.parse(raw); } catch { return json(400, { error: 'Requête invalide.' }); }
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!body || typeof body !== 'object') return json(400, { error: 'Requête invalide.' });
    if (body.kind === 'pool') {
      if (!uuid.test(body.club_id) || !uuid.test(body.competition_id)) return json(400, { error: 'Requête invalide.' });
      let url: string;
      try { url = normalizeTenupPoolUrl(body.url); } catch { return json(400, { error: 'Copiez le lien Ten’Up complet de la poule.' }); }
      const { data: id, error } = await client.rpc('team_tenup_pool_begin', { p_club: body.club_id, p_competition: body.competition_id, p_url: url });
      if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
      read = { actor: user.id, club: body.club_id, clubImport: false };
      const response = await fetch(workerEndpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000), headers: workerHeaders,
        body: JSON.stringify({ kind: 'pool', url }),
      });
      if (!response.ok) return failed(502, 'Le calendrier Ten’Up est indisponible. Réessayez ou créez l’équipe manuellement.');
      const raw = await response.text();
      if (raw.length > 200_000) return failed(502, 'Calendrier Ten’Up trop volumineux.');
      let payload;
      try { payload = validateTenupPool(JSON.parse(raw), url); }
      catch { return failed(502, 'Calendrier Ten’Up incomplet ou illisible. Aucune équipe créée.'); }
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { error: saveError } = await admin.from('team_tenup_pool_previews').update({ payload }).eq('id', id).eq('actor_id', user.id);
      if (saveError) return failed(500, 'Impossible de préparer le calendrier.');
      return json(200, { id, url, ...payload });
    }
    if (body.kind === 'final') {
      // Phase finale (tableau) d'une équipe importée : lecture depuis le lien de sa poule, puis
      // application immédiate par SQL avec la session du membre (rien ne vient du navigateur).
      if (!uuid.test(body.club_id) || !uuid.test(body.equipe_id)) return json(400, { error: 'Requête invalide.' });
      const { data: begun, error } = await client.rpc('team_tenup_final_begin', { p_club: body.club_id, p_equipe: body.equipe_id });
      if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
      read = { actor: user.id, club: body.club_id, clubImport: false };
      const url = begun.url as string;
      const response = await fetch(workerEndpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000), headers: workerHeaders,
        body: JSON.stringify({ kind: 'final', url }),
      });
      if (!response.ok) return failed(502, 'La phase finale Ten’Up est indisponible. Réessayez plus tard.');
      const raw = await response.text();
      if (raw.length > 100_000) return failed(502, 'Phase finale Ten’Up trop volumineuse.');
      let payload;
      try { payload = validateTenupFinal(JSON.parse(raw), url); }
      catch { return failed(502, 'Phase finale Ten’Up illisible. Aucune rencontre modifiée.'); }
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { error: saveError } = await admin.from('team_tenup_final_previews').update({ payload }).eq('id', begun.id).eq('actor_id', user.id);
      if (saveError) return failed(500, 'Impossible de préparer la phase finale.');
      // Lecture réussie : elle reste comptée, même si l'application est refusée.
      read = null;
      const { data: result, error: applyError } = await client.rpc('team_tenup_final_apply', { p_preview: begun.id });
      if (applyError) return json(applyError.code === '42501' ? 403 : 400, { error: applyError.message });
      return json(200, result);
    }
    if (body.kind === 'opponent-logos') {
      // Logos des clubs adverses d'une équipe importée (modèles vidéo), appelé en arrière-plan par le
      // BO après un import : hors quota Ten'Up, au plus toutes les 6 h et seulement s'il manque un
      // club adverse ou qu'un logo a plus de 30 jours (SQL). Rien ne bloque l'import : une erreur ici
      // n'est qu'un logo absent (repli typographique), le BO ne l'affiche pas.
      if (!uuid.test(body.club_id) || !uuid.test(body.equipe_id)) return json(400, { error: 'Requête invalide.' });
      const { data: begun, error } = await client.rpc('team_tenup_opponent_logos_begin', { p_club: body.club_id, p_equipe: body.equipe_id });
      if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
      if (!begun?.needed) return json(200, { status: 'fresh' });
      // Worker occupé par une autre lecture (import, profil du club) : on lui laisse la place et on
      // réessaie toutes les 4 s, 8 fois au plus (~30 s), jamais au-delà.
      let response: Response;
      for (let attempt = 0; ; attempt++) {
        response = await fetch(workerEndpoint, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000), headers: workerHeaders,
          body: JSON.stringify({ kind: 'opponent-logos', url: begun.url }),
        });
        if (response.status !== 429 || attempt >= 7) break;
        await new Promise((resolve) => setTimeout(resolve, 4_000));
      }
      if (!response.ok) { console.warn('[tenup-sync] opponent logos unavailable', { status: response.status }); return json(502, { error: 'Logos des clubs adverses indisponibles.' }); }
      const raw = await response.text();
      let payload;
      try { if (raw.length > 200_000) throw new Error('too large'); payload = validateTenupOpponentClubs(JSON.parse(raw)); }
      catch { console.warn('[tenup-sync] opponent logos unreadable'); return json(502, { error: 'Logos des clubs adverses illisibles.' }); }
      const links = opponentLinks(payload, begun.team_id);
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data: linked, error: linkError } = await admin.rpc('team_tenup_opponent_links_apply', { p_equipe: body.equipe_id, p_links: links });
      if (linkError) return json(500, { error: 'Clubs adverses non enregistrés.' });
      const clubIds = new Set(links.map((l: { club: string }) => l.club));
      const { data: rows } = clubIds.size
        ? await admin.from('tenup_clubs').select('tenup_club_id,logo_path,logo_fetched_at').in('tenup_club_id', [...clubIds])
        : { data: [] };
      const logos = await refreshClubLogos({
        clubs: payload.teams.filter((t: { club_id: string | null }) => t.club_id && clubIds.has(t.club_id)),
        current: new Map((rows ?? []).map((r: { tenup_club_id: string }) => [r.tenup_club_id, r])),
        upload: async (path: string, bytes: Uint8Array, contentType: string) => {
          const { error: uploadError } = await admin.storage.from('content-images').upload(path, bytes, { contentType, cacheControl: '3600', upsert: true });
          if (uploadError) throw new Error(uploadError.message);
        },
        save: async (id: string, values: Record<string, unknown>) => {
          const { error: saveError } = await admin.from('tenup_clubs').update(values).eq('tenup_club_id', id);
          if (saveError) throw new Error(saveError.message);
        },
      });
      return json(200, { status: 'ok', linked, logos });
    }
    if (body.kind === 'club') {
      // Page « Matchs par équipe » du club : la liste de ses équipes (aucune écriture ici).
      if (!uuid.test(body.club_id)) return json(400, { error: 'Requête invalide.' });
      let url: string;
      try { url = normalizeTenupClubUrl(body.url); } catch (err) { return json(400, { error: (err as Error).message }); }
      const { error } = await client.rpc('team_tenup_club_begin', { p_club: body.club_id, p_url: url });
      if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
      read = { actor: user.id, club: body.club_id, clubImport: true };
      const response = await fetch(workerEndpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000), headers: workerHeaders,
        body: JSON.stringify({ kind: 'club', url }),
      });
      if (!response.ok) return failed(502, 'La page du club Ten’Up est indisponible. Réessayez plus tard ou ajoutez vos équipes avec le lien de leur poule.');
      const raw = await response.text();
      if (raw.length > 200_000) return failed(502, 'Page du club Ten’Up trop volumineuse.');
      let page;
      try { page = validateTenupClub(JSON.parse(raw)); }
      catch { return failed(502, 'Page du club Ten’Up illisible. Ajoutez vos équipes avec le lien de leur poule.'); }
      // S8b : l'identifiant Ten'Up du club est gardé dès l'import des équipes, pour la lecture du profil
      // qui préremplira son site et pour ne plus redemander le lien (« Synchroniser Ten'Up », 25/11/2026 :
      // clubs `internal` compris). Un échec n'empêche pas l'import.
      // Identifiant unique (2026111520) : s'il appartient déjà à un autre club, il n'est pas écrit,
      // l'import continue et la réponse porte `tenup_id_conflict: true` (rien d'affiché, décision 8).
      let conflict = false;
      try {
        const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
        const { error: idError } = await admin.from('clubs').update({ tenup_club_id: /\/club\/(\d+)\//.exec(url)![1] }).eq('id', body.club_id);
        conflict = idError?.code === '23505';
      } catch { /* l'admin pourra coller le lien dans `/admin/site` */ }
      return json(200, conflict ? { ...page, tenup_id_conflict: true } : page);
    }
    if (body.kind === 'competition') {
      if (!uuid.test(body.club_id) || !uuid.test(body.saison_id)) return json(400, { error: 'Requête invalide.' });
      let url: string;
      try { url = normalizeTenupCompetitionUrl(body.url); }
      catch { return json(400, { error: 'Lien de championnat Ten’Up invalide.' }); }
      const { error } = await client.rpc('team_tenup_competition_begin', { p_club: body.club_id, p_saison: body.saison_id, p_url: url });
      if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
      read = { actor: user.id, club: body.club_id, clubImport: false };
      // Name and rules live on the championship sheet. The pool filters can be
      // stale (Ten'Up returns 500); they are preserved as the administrator's link.
      const response = await fetch(workerEndpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000),
        headers: workerHeaders,
        body: JSON.stringify({ kind: 'competition', url: url.split('?')[0] }),
      });
      if (!response.ok) return failed(502, 'La fiche du championnat Ten’Up est indisponible. Réessayez plus tard ou saisissez la compétition manuellement.');
      const raw = await response.text();
      if (raw.length > 10_000) return failed(502, 'Fiche du championnat Ten’Up illisible.');
      const payload = JSON.parse(raw);
      // Jeux par set (3, 4 ou 6 ; null = à renseigner). Un worker antérieur aux sets courts
      // ne les envoie pas : il ne reconnaît que des sets à 6 jeux.
      if (payload && typeof payload === 'object') {
        payload.singles_set_games ??= 6;
        payload.doubles_set_games ??= 6;
      }
      if (!payload || typeof payload.nom !== 'string' || !payload.nom.trim() || payload.nom.length > 160 ||
          ![null, '2S1D', '2S1D2', '3S1D', '3S1D2', '4S1D2', '4S2D'].includes(payload.format) ||
          ![null, 'normal', 'super_tiebreak'].includes(payload.singles_set3_format) ||
          ![null, 3, 4, 6].includes(payload.singles_set_games) || ![null, 3, 4, 6].includes(payload.doubles_set_games) ||
          !Array.isArray(payload.warnings) || payload.warnings.length > 10 ||
          payload.warnings.some((warning: unknown) => typeof warning !== 'string' || warning.length > 500)) {
        return failed(502, 'Fiche du championnat Ten’Up illisible.');
      }
      // Editable draft only: no privileged write, no teams/calendar/results created.
      return json(200, { url, nom: payload.nom.trim(), format: payload.format, singles_set3_format: payload.singles_set3_format,
        singles_set_games: payload.singles_set_games, doubles_set_games: payload.doubles_set_games, warnings: payload.warnings });
    }
    if (body.kind !== undefined && body.kind !== 'rencontre') return json(400, { error: 'Requête invalide.' });
    if (!uuid.test(body.club_id) || !uuid.test(body.rencontre_id) || typeof body.url !== 'string') return json(400, { error: 'Requête invalide.' });
    const url = body.url.trim().replace(/\/$/, '');
    // SQL checks membership, club status, rate limit, URL and existing binding.
    const { data: preview, error } = await client.rpc('team_tenup_begin', { p_club: body.club_id, p_rencontre: body.rencontre_id, p_url: url });
    if (error) return json(error.code === '42501' ? 403 : 400, { error: error.message });
    const response = await fetch(workerEndpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(50_000),
      headers: workerHeaders, body: JSON.stringify({ url }),
    });
    if (!response.ok) return json(502, { error: 'Ten’Up est indisponible ou la feuille n’est pas complète. Réessayez plus tard ou saisissez les résultats manuellement.' });
    const data = await response.text();
    if (data.length > 50_000) return json(502, { error: 'Feuille Ten’Up illisible.' });
    const payload = JSON.parse(data);
    if (!Array.isArray(payload.lines) || payload.lines.length > 6 || !Array.isArray(payload.teams) || payload.teams.length !== 2) return json(502, { error: 'Feuille Ten’Up illisible.' });
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { error: saveError } = await admin.from('team_tenup_previews').update({ payload }).eq('id', preview.id).eq('actor_id', user.id);
    if (saveError) return json(500, { error: 'Impossible de préparer l’aperçu.' });
    return json(200, { id: preview.id, url, ...payload });
  } catch {
    return failed(502, 'Synchronisation indisponible. Réessayez plus tard ; aucun résultat n’a été modifié.');
  }
});
