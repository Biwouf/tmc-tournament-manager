/** Logos des clubs adverses d'une poule (modèles vidéo « Prochaines rencontres », 02/12/2026).
 * Ten'Up ne donne dans la poule que des identifiants d'équipe : la page équipe
 * `/championnat/<c>/equipe/<id>` porte `codeClub` (= id de `/club/<id>`), dont le JSON-LD
 * `SportsActivityLocation` porte `logo` (absent pour un club sans logo : Castelsarrasin 60820056 ;
 * aucun visuel générique commun relevé sur la poule 513510).
 * S'exécute dans la page de la poule (Chromium, sérialisée avec `toString()`) et dans les tests :
 * autonome, `fetchText(path)` renvoie le HTML d'une page Ten'Up de même origine ou `''`.
 * Une équipe illisible donne `club_id: null` : jamais d'échec global pour une équipe. */
export async function extractTenupOpponentClubs(document, url, fetchText) {
  const championnat = new URL(url).pathname.match(/^\/championnat\/(\d+)$/)?.[1];
  const raw = [...document.scripts]
    .map((s) => s.textContent.match(/^self\.__next_f\.push\(\[1,(".*")\]\)$/s)?.[1])
    .filter(Boolean)
    .map((x) => JSON.parse(x))
    .join('');
  // Même relevé que `parse-pool.mjs` : un niveau d'imbrication (`jugeArbitre`).
  const rencontres = (raw.match(/\{"id":\d+,(?:[^{}]|\{[^{}]*\})*\}/g) ?? [])
    .map((x) => JSON.parse(x))
    .filter((r) => 'idEquipe1' in r && 'idEquipe2' in r)
    .map((r) => ({ id: String(r.id), home_id: String(r.idEquipe1), away_id: String(r.idEquipe2) }));
  if (!championnat || !rencontres.length) throw new Error('Incomplete pool');
  const ids = [...new Set(rencontres.flatMap((r) => [r.home_id, r.away_id]))];
  const logoOf = (html) => {
    for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        const data = JSON.parse(m[1]);
        if (data && data['@type'] === 'SportsActivityLocation') return typeof data.logo === 'string' ? data.logo.trim() : '';
      } catch { /* autre script */ }
    }
    return '';
  };
  const teams = await Promise.all(ids.map(async (id) => {
    try {
      const team = await fetchText(`/championnat/${championnat}/equipe/${id}`);
      const club = team.match(/\\*"codeClub\\*":\\*"(\d{1,12})\\*"/)?.[1] ?? null;
      if (!club) return { id, club_id: null, logo: '' };
      return { id, club_id: club, logo: logoOf(await fetchText(`/club/${club}`)) };
    } catch {
      return { id, club_id: null, logo: '' };
    }
  }));
  return { rencontres, teams };
}
