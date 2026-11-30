import { normalizeTenupPoolUrl } from './tenupPool.mjs';

/** Phase finale (« Tableau final ») read by the worker from a pool link: rejects anything but
 * the expected shape before it reaches SQL. Rounds not drawn yet have no team (`null`). */
export function validateTenupFinal(payload, poolUrl) {
  const url = new URL(normalizeTenupPoolUrl(poolUrl));
  const prefix = `${url.origin}${url.pathname}/division/${url.searchParams.get('division')}/phase/`;
  const label = (x) => typeof x === 'string' && x.trim() !== '' && x.length <= 160;
  const digits = (x) => typeof x === 'string' && /^\d{1,12}$/.test(x);
  const fail = () => { throw new Error('Phase finale Ten’Up illisible.'); };
  if (!payload || !Array.isArray(payload.phases) || payload.phases.length > 3) fail();
  const urls = new Set();
  for (const phase of payload.phases) {
    if (!phase || !digits(phase.id) || phase.id === url.searchParams.get('phase') || !label(phase.nom) ||
        !Number.isInteger(phase.tours) || phase.tours < 1 || phase.tours > 5 ||
        !Array.isArray(phase.rencontres) || !phase.rencontres.length || phase.rencontres.length >= 2 ** phase.tours) fail();
    for (const r of phase.rencontres) {
      const team = (t) => t === null || (t && digits(t.id) && label(t.name));
      if (!r || typeof r.url !== 'string' || !r.url.startsWith(`${prefix}${phase.id}/rencontre/`) ||
          !/^\d{1,12}$/.test(r.url.slice(`${prefix}${phase.id}/rencontre/`.length)) || urls.has(r.url) ||
          !Number.isInteger(r.tour) || r.tour < 1 || r.tour > phase.tours ||
          !team(r.equipe1) || !team(r.equipe2) ||
          (r.equipe1 && r.equipe2 && r.equipe1.id === r.equipe2.id) ||
          !(r.date === null || (typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
            new Date(r.date).toISOString().slice(0, 10) === r.date))) fail();
      // Home side and winner, when known, are one of the two teams.
      const ids = [r.equipe1?.id, r.equipe2?.id].filter(Boolean);
      if (r.home_id !== null && !ids.includes(r.home_id)) fail();
      if (r.winner_id !== null && (ids.length !== 2 || !ids.includes(r.winner_id))) fail();
      urls.add(r.url);
    }
  }
  return payload;
}
