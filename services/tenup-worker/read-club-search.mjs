/** Clubs Ten'Up autour d'une ville (onboarding : retrouver son club sans coller de lien, 07/12/2026).
 * Page `/recherche/clubs/resultats?lat&lng&distance=15&pratique=TENNIS`, rendue serveur : 24 cartes
 * `#card-recherche-clubs-<id>` par page (lien `/club/<id>`, nom, badge « 2.2 km », ville), pages
 * suivantes en `&page=N`. Les comités et ligues (`60L00310`) ne sont pas des clubs : ignorés.
 * S'exécute dans la page (Chromium, sérialisée avec `toString()`) et dans les tests : autonome,
 * `fetchText(path)` renvoie le HTML d'une page Ten'Up de même origine ou `''`. */
export async function extractTenupClubSearch(document, url, fetchText, maxPages = 4) {
  const cardsOf = (doc) => [...doc.querySelectorAll('[id^="card-recherche-clubs-"]')].map((card) => {
    const id = card.id.slice('card-recherche-clubs-'.length);
    const link = card.querySelector(`a[href="/club/${id}"]`);
    const distance = [...card.querySelectorAll('span')].map((s) => s.textContent.trim()).find((t) => /^\d+(?:[.,]\d+)?\s*km$/.test(t));
    const city = card.querySelector('p')?.textContent.trim() ?? '';
    return {
      tenup_club_id: id,
      name: (link?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      city: city.replace(/\s+/g, ' '),
      distance_km: distance ? Number(distance.replace(',', '.').replace(/\s*km$/, '')) : null,
    };
  }).filter((club) => /^\d{1,12}$/.test(club.tenup_club_id) && club.name);
  const pages = [...document.querySelectorAll('a[href*="page="]')]
    .map((a) => Number(new URL(a.getAttribute('href'), url).searchParams.get('page')))
    .filter((n) => Number.isInteger(n) && n > 1);
  const last = Math.min(maxPages, Math.max(1, ...pages));
  const others = await Promise.all(Array.from({ length: last - 1 }, async (_, i) => {
    try {
      const html = await fetchText(`${new URL(url).pathname}${new URL(url).search}&page=${i + 2}`);
      return html ? cardsOf(new document.defaultView.DOMParser().parseFromString(html, 'text/html')) : [];
    } catch { return []; }
  }));
  const seen = new Set();
  const clubs = [cardsOf(document), ...others].flat().filter((club) => !seen.has(club.tenup_club_id) && seen.add(club.tenup_club_id));
  return { clubs, truncated: Math.max(1, ...pages) > maxPages };
}
