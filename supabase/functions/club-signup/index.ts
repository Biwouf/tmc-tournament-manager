// Supabase Edge Function — club-signup (SaaS S2).
// Un inconnu crée son club en essai : spec docs/specs/SAAS_ONBOARDING.md.
//
// Publique, sans session : Turnstile → limite de débit → validation → compte → fichiers →
// création SQL atomique (`club_self_serve_create`) → lien magique. Le club reste `pending`
// jusqu'au premier passage par ce lien (`club_self_serve_activate`, appelé par le BO).
//
// Onboarding Ten'Up d'abord (brief SAAS_11 §4.5), champs facultatifs : `short_name` (nom court,
// 12 caractères au plus → `brand.short_name`) et `lookup_token` (jeton de `tenup-lookup`, HMAC,
// 2 h) : l'identifiant Ten'Up est alors enregistré (`clubs.tenup_club_id`) et le logo et le
// bandeau lus sont COPIÉS du cache `_lookup/<id>/` vers `<club>/config/` (sauf fichier envoyé).
// Club Ten'Up déjà rattaché → 409 `already_on_feelike`. Sans ces champs : comportement S2.
//
// W3 (brief SAAS_11 §13.4) : `logo_variant` (`clean` par défaut, ou `original`). Quand `tenup-lookup`
// a retouché le logo, ses 7 variantes sont copiées dans `<club>/config/logo/` ; `brand.logo` = le
// choix, `brand.logo_original` = l'original Ten'Up, `brand.logo_variants` = les variantes ; un
// logo trop petit (`monogram`) n'est pas posé (initiales) mais reste restaurable. Événement
// `logo_choice`. Copie incomplète → l'original, comme avant.
//
// P2 (retours PR #277, B1) : la création renvoie un `resume_token` signé (2 h, lié au club et au slug).
// `{ resume_token, email, turnstile_token }` corrige l'adresse tant que le club est `pending` : l'admin
// est remplacé (`club_self_serve_change_email`), l'ancien compte supprimé s'il est né ici, et le code
// part à la nouvelle adresse. Sans jeton, rien ne change : connaître le slug ne suffit jamais.
//
// Images par défaut (brief ONBOARDING_IMAGES_DEFAUT, 07/12/2026) : `photo_illustration` (photo de la
// galerie, ignorée si `photo` est là) → `<ts>-hero-illustration.<ext>`, et `logo_generated` (PNG du
// logo dessiné, ignoré si `logo` est là) → `<ts>-logo-generated.png`, posé seulement si le club n'a
// aucun autre logo, sinon supprimé. Ces noms portent la mention « Photo d'illustration » et la tâche
// « Votre logo » du BO (`shared/defaultImages.mjs`). Aucun changement SQL.
//
// La réponse ne dit jamais si l'adresse avait déjà un compte : même statut, même corps.
// Rien n'est journalisé de l'adresse, de l'IP, du jeton ni des fichiers.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { signupSlugProblem } from '../../../shared/clubSlug.mjs';
import { validLookupSecret, verifyLookupToken } from '../_shared/lookup-token.ts';
import { signResumeToken, verifyResumeToken } from '../_shared/resume-token.ts';
import { clientIp } from '../_shared/client-ip.ts';
import { LOGO_VARIANTS } from '../../../shared/tenupLogo.mjs';
import { GENERATED_LOGO_FIELD, ILLUSTRATION_PHOTO_FIELD } from '../../../shared/defaultImages.mjs';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json', 'Cache-Control': 'no-store',
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

const BUCKET = 'content-images';
const MAX_FILE = 5 * 1024 * 1024;
// Deux images de 5 Mo et les champs texte, encodage multipart compris.
const MAX_BODY = 2 * MAX_FILE + 64 * 1024;

// Le type déclaré par le navigateur ne fait pas foi : on lit la signature du fichier.
// Pas de SVG : il porterait du script sur un bucket public.
function imageType(bytes: Uint8Array): { type: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { type: 'image/png', ext: 'png' };
  if (starts(0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' };
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const turnstileSecret = Deno.env.get('TURNSTILE_SECRET_KEY');
  const redirect = Deno.env.get('CLUB_SIGNUP_REDIRECT_URL') || 'https://admin.feelike.pro/';
  if (!url || !serviceKey || !anonKey || !turnstileSecret) return json(503, { error: 'Inscription momentanément indisponible.' });

  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return json(413, { error: 'Fichiers trop volumineux (5 Mo maximum chacun).' });
  let form: FormData;
  try { form = await req.formData(); } catch { return json(400, { error: 'Requête invalide.' }); }

  // 1. Turnstile, avant toute écriture.
  const ip = clientIp(req); // `cf-connecting-ip` d'abord : réécrit par Cloudflare, non falsifiable
  const token = text(form, 'turnstile_token');
  if (!token || token.length > 2048) return json(403, { error: 'Vérification anti-robot requise.' });
  try {
    const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({ secret: turnstileSecret, response: token, ...(ip === 'unknown' ? {} : { remoteip: ip }) }),
    });
    const outcome = await check.json();
    if (!check.ok || outcome?.success !== true) return json(403, { error: 'Vérification anti-robot échouée. Réessayez.' });
  } catch { return json(503, { error: 'Vérification anti-robot indisponible. Réessayez.' }); }

  // 2. Limite de débit, par IP et par adresse (empreintes seulement). Sans IP lisible
  // (appel hors proxy), tous ces appels partagent un seul compteur : on crée des comptes,
  // la limite reste donc fermée plutôt que levée.
  const email = text(form, 'email').toLowerCase();
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: allowed, error: throttleError } = await admin.rpc('club_self_serve_throttle',
    { p_ip: await sha256(ip), p_email: await sha256(email) });
  if (throttleError) return json(500, { error: 'Inscription momentanément indisponible.' });
  if (allowed !== true) return json(429, { error: 'Trop de tentatives. Réessayez plus tard.' });

  const hmacSecret = Deno.env.get('LOOKUP_HMAC_SECRET');
  // Lien magique et code, envoyés par le hook `send-auth-email` (gabarit « Gardez votre club »).
  const sendCode = async (to: string, clubSlug: string) => {
    const target = new URL(redirect);
    target.searchParams.set('inscription', clubSlug);
    const publicClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await publicClient.auth.signInWithOtp({
      email: to, options: { shouldCreateUser: false, emailRedirectTo: target.href },
    });
    return !error;
  };
  const NOT_SENT = { error: 'L’e-mail n’a pas pu être envoyé. Réessayez dans une minute.' };
  // Compte créé s'il n'existe pas, sinon réutilisé. Marqué pour que la purge ne supprime jamais
  // qu'un compte né de cette inscription.
  const ensureAccount = async (): Promise<{ created: string | null } | null> => {
    const { data, error } = await admin.auth.admin.createUser({
      email, email_confirm: true, app_metadata: { created_via: 'club_signup' },
    });
    if (data?.user) return { created: data.user.id };
    return error?.code === 'email_exists' || error?.status === 422 ? { created: null } : null;
  };

  // P2 : e-mail corrigé avant l'activation, sur présentation du jeton remis à la création.
  const resumeToken = text(form, 'resume_token');
  if (resumeToken) {
    const proof = validLookupSecret(hmacSecret) ? await verifyResumeToken(hmacSecret, resumeToken) : null;
    if (!proof) return json(400, { error: 'Le délai pour changer d’adresse est passé.', reason: 'resume_expired' });
    if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(400, { error: 'Informations incomplètes ou invalides.' });
    const account = await ensureAccount();
    if (!account) return json(500, { error: 'Inscription momentanément indisponible.' });
    const { data: orphans, error: changeError } = await admin.rpc('club_self_serve_change_email',
      { p_club: proof.club, p_slug: proof.slug, p_email: email });
    if (changeError) {
      if (account.created) await admin.auth.admin.deleteUser(account.created).catch(() => undefined);
      if (changeError.code === 'PT409') return json(409, { error: 'Ce club n’attend plus d’activation.', reason: 'not_pending' });
      return json(500, { error: 'Inscription momentanément indisponible.' });
    }
    for (const orphan of (orphans ?? []) as string[]) await admin.auth.admin.deleteUser(orphan).catch(() => undefined);
    // L'adresse est changée même si l'e-mail ne part pas : un nouvel essai rejoue sans dommage.
    if (!await sendCode(email, proof.slug)) return json(502, NOT_SENT);
    return json(200, { ok: true, resume_token: await signResumeToken(hmacSecret!, proof.club, proof.slug) });
  }

  // 3. Validation (la base revalide tout).
  const name = text(form, 'name'), city = text(form, 'city'), slug = text(form, 'slug');
  const sport = text(form, 'sport') || 'tennis', color = text(form, 'color');
  if (name.length < 2 || name.length > 80 || !city || city.length > 80 || sport !== 'tennis' ||
      !/^#[0-9a-fA-F]{6}$/.test(color) || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json(400, { error: 'Informations incomplètes ou invalides.' });
  }
  const problem = signupSlugProblem(slug);
  if (problem) return json(400, { error: 'Cette adresse n’est pas disponible.', reason: problem });
  const shortName = text(form, 'short_name');
  if ([...shortName].length > 12) return json(400, { error: 'Le nom court fait 12 caractères au plus.' });
  // Jeton de `tenup-lookup` : invalide ou expiré → le tunnel relance la recherche du club.
  const lookupToken = text(form, 'lookup_token');
  let lookup: { tenup_club_id: string } | null = null;
  if (lookupToken) {
    lookup = validLookupSecret(hmacSecret) ? await verifyLookupToken(hmacSecret, lookupToken) : null;
    if (!lookup) return json(400, { error: 'La lecture de votre club sur Ten’Up a expiré. Retrouvez votre club à nouveau.', reason: 'lookup_expired' });
  }
  const logoVariant = text(form, 'logo_variant');
  if (logoVariant && logoVariant !== 'clean' && logoVariant !== 'original') return json(400, { error: 'Informations incomplètes ou invalides.' });
  // `name` : suffixe du fichier. Photo de la galerie et logo dessiné (brief ONBOARDING_IMAGES_DEFAUT) :
  // rangés sous un nom reconnaissable (`isIllustrationPhoto`, `isGeneratedLogo`) ; la photo de la
  // galerie compte comme une photo envoyée, le logo dessiné ne sert que si le club n'en a pas d'autre.
  const files: { field: string; name: string; data: Uint8Array; type: string; ext: string }[] = [];
  const hasFile = (key: string) => { const value = form.get(key); return value !== null && value !== ''; };
  for (const [key, field, name] of [
    ['logo', 'logo', 'logo'], ['photo', 'hero-image', 'hero-image'],
    ['photo_illustration', 'hero-image', ILLUSTRATION_PHOTO_FIELD], ['logo_generated', GENERATED_LOGO_FIELD, GENERATED_LOGO_FIELD],
  ]) {
    if (key === 'photo_illustration' && hasFile('photo')) continue;
    if (key === 'logo_generated' && hasFile('logo')) continue;
    const value = form.get(key);
    if (value === null || value === '') continue;
    if (typeof value === 'string') return json(400, { error: 'Fichier invalide.' });
    if (value.size > MAX_FILE) return json(413, { error: 'Fichiers trop volumineux (5 Mo maximum chacun).' });
    const data = new Uint8Array(await value.arrayBuffer());
    const kind = imageType(data);
    if (!kind || (field === GENERATED_LOGO_FIELD && kind.ext !== 'png')) return json(400, { error: 'Image attendue : PNG, JPEG ou WebP.' });
    files.push({ field, name, data, ...kind });
  }

  // 4. Compte.
  const account = await ensureAccount();
  if (!account) return json(500, { error: 'Inscription momentanément indisponible.' });
  const createdAccount = account.created;

  // 5. Fichiers, même bucket et même convention que la configuration du site.
  const clubId = crypto.randomUUID();
  const stamp = Date.now();
  const uploaded: Record<string, string> = {};
  const rollback = async () => {
    const paths = Object.values(uploaded);
    if (paths.length) await admin.storage.from(BUCKET).remove(paths).catch(() => undefined);
    if (createdAccount) await admin.auth.admin.deleteUser(createdAccount).catch(() => undefined);
  };
  for (const file of files) {
    const path = `${clubId}/config/${stamp}-${file.name}.${file.ext}`;
    const { error } = await admin.storage.from(BUCKET).upload(path, file.data, { contentType: file.type, cacheControl: '3600' });
    if (error) { await rollback(); return json(500, { error: 'Envoi des images impossible. Réessayez.' }); }
    uploaded[file.field] = path;
  }
  // Logo et bandeau lus par `tenup-lookup` : copiés depuis le cache (jamais re-téléchargés), sauf
  // si le formulaire envoie son propre fichier. Une copie impossible laisse le champ vide.
  let logoExtra: { p_logo_original?: string; p_logo_variants?: Record<string, string>; p_logo_choice?: { verdict: string; choice: string } } = {};
  let logoOverride: string | null | undefined; // undefined : `brand.logo` = le logo copié, comme avant
  if (lookup) {
    const ownLogo = Boolean(uploaded.logo);
    const { data: cached } = await admin.from('tenup_lookup_cache').select('payload').eq('tenup_club_id', lookup.tenup_club_id).maybeSingle();
    const prefix = `_lookup/${lookup.tenup_club_id}/`;
    for (const [field, key] of [['logo', 'logo_path'], ['hero-image', 'banner_path']]) {
      const source = cached?.payload?.[key];
      if (uploaded[field] || typeof source !== 'string' || !source.startsWith(prefix) || source.includes('..')) continue;
      const ext = /\.(png|jpg|webp)$/.exec(source)?.[1];
      if (!ext) continue;
      const path = `${clubId}/config/${stamp}-${field}.${ext}`;
      const { error } = await admin.storage.from(BUCKET).copy(source, path);
      if (!error) uploaded[field] = path;
    }
    // W3 : logo retouché. Rien si le club envoie son propre logo ou si l'original n'est pas copié.
    const verdict = cached?.payload?.logo_verdict;
    const variants = cached?.payload?.logo_variants;
    if (!ownLogo && uploaded.logo && (verdict === 'cleaned' || verdict === 'monogram' || verdict === 'unchanged')) {
      const urlOf = (path: string) => admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const original = urlOf(uploaded.logo);
      let copied: Record<string, string> | null = null;
      if (verdict === 'cleaned' && variants && LOGO_VARIANTS.every((name) => typeof variants[name] === 'string'
          && variants[name].startsWith(prefix) && !variants[name].includes('..'))) {
        copied = {};
        for (const name of LOGO_VARIANTS) {
          const path = `${clubId}/config/logo/${stamp}-${name}.png`;
          const { error } = await admin.storage.from(BUCKET).copy(variants[name], path);
          if (error) { copied = null; break; }
          copied[name] = path;
          uploaded[`logo-${name}`] = path;
        }
        if (!copied) {
          const partial = Object.keys(uploaded).filter((k) => k.startsWith('logo-'));
          await admin.storage.from(BUCKET).remove(partial.map((k) => uploaded[k])).catch(() => undefined);
          for (const k of partial) delete uploaded[k];
        }
      }
      if (copied) {
        const urls = Object.fromEntries(LOGO_VARIANTS.map((name) => [name, urlOf(copied![name])]));
        const choice = logoVariant === 'original' ? 'original' : 'clean';
        if (choice === 'clean') logoOverride = urls['clean-1024'];
        logoExtra = { p_logo_original: original, p_logo_variants: urls, p_logo_choice: { verdict, choice } };
      } else if (verdict === 'monogram') {
        // Logo trop petit : initiales partout ; l'original reste dans Configuration › Identité.
        logoOverride = null;
        logoExtra = { p_logo_original: original, p_logo_choice: { verdict, choice: 'monogram' } };
      } else if (verdict === 'unchanged') {
        logoExtra = { p_logo_choice: { verdict, choice: 'original' } };
      }
    }
  }
  const publicUrl = (field: string) => uploaded[field] ? admin.storage.from(BUCKET).getPublicUrl(uploaded[field]).data.publicUrl : null;
  // Logo dessiné : seulement à défaut de tout autre logo (Ten'Up copié, retouché ou trop petit compris).
  let logo = logoOverride === undefined ? publicUrl('logo') : logoOverride;
  if (uploaded[GENERATED_LOGO_FIELD]) {
    if (!logo) logo = publicUrl(GENERATED_LOGO_FIELD);
    else {
      await admin.storage.from(BUCKET).remove([uploaded[GENERATED_LOGO_FIELD]]).catch(() => undefined);
      delete uploaded[GENERATED_LOGO_FIELD];
    }
  }

  // 6. Club, réglages et appartenance en une transaction.
  const { data: result, error: createError } = await admin.rpc('club_self_serve_create', {
    p_club: clubId, p_email: email, p_name: name, p_city: city, p_sport: sport, p_slug: slug,
    p_color: color, p_logo: logo, p_hero_image: publicUrl('hero-image'),
    // Seulement s'ils sont fournis : le parcours manuel garde l'appel S2 tel quel.
    ...(lookup ? { p_tenup_club_id: lookup.tenup_club_id } : {}),
    ...(shortName ? { p_short_name: shortName } : {}),
    ...logoExtra,
  });
  if (createError) {
    await rollback();
    // Club Ten'Up déjà rattaché (actif ou en attente) : rien sur le club existant.
    if (createError.code === 'PT410') return json(409, { error: 'Ce club a déjà son espace feelike.', reason: 'already_on_feelike' });
    if (createError.code === 'PT409') return json(409, { error: 'Cette adresse est déjà prise.', reason: 'taken' });
    if (createError.code === 'PT400') return json(400, { error: 'Informations incomplètes ou invalides.' });
    return json(500, { error: 'Inscription momentanément indisponible.' });
  }
  // Rejeu sur un club déjà en attente : les nouveaux fichiers ne servent pas.
  if (result?.created === false && Object.keys(uploaded).length) {
    await admin.storage.from(BUCKET).remove(Object.values(uploaded)).catch(() => undefined);
  }

  // 7. Code et lien magique. Jeton de reprise à la création seulement (jamais au rejeu).
  const resume = result?.created === true && validLookupSecret(hmacSecret) ? { resume_token: await signResumeToken(hmacSecret, result.club_id, slug) } : {};
  if (!await sendCode(email, slug)) return json(502, { ...NOT_SENT, ...resume });
  return json(200, { ok: true, ...resume });
});
