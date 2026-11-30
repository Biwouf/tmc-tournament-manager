/** Ten'Up championship page (`/championnat/<id>?division=<d>&phase=<p>[&poule=<n>]`): reads the
 * Next.js payload, where the division and the phase are JSON objects that start with
 * `{"id":<id>,"nom":`. With a `phase` id, returns that phase when it is a knockout table
 * (« Tableau final », seen November 2026: `nombreTours`, `rencontres`, no `poules`), else null.
 * Without it, returns the division's phases in page order. Self-contained: it runs in Chromium
 * (worker) and in JSDOM (tests). */
export function extractTenupFinalPage(document, { championnat, division: divisionId, phase: phaseId }) {
  const raw = [...document.scripts]
    .map((s) => s.textContent.match(/^self\.__next_f\.push\(\[1,(".*")\]\)$/s)?.[1])
    .filter(Boolean)
    .map((x) => JSON.parse(x))
    .join('');
  // Every complete object whose head is `{"id":<id>,"nom":`, by balanced braces outside strings.
  const objects = (id) => {
    const out = [];
    const head = `{"id":${id},"nom":`;
    for (let i = raw.indexOf(head); i >= 0; i = raw.indexOf(head, i + 1)) {
      let depth = 0, string = false, escaped = false, j = i;
      for (; j < raw.length; j++) {
        const c = raw[j];
        if (string) {
          if (escaped) escaped = false;
          else if (c === '\\') escaped = true;
          else if (c === '"') string = false;
        } else if (c === '"') string = true;
        else if (c === '{' || c === '[') depth++;
        else if ((c === '}' || c === ']') && --depth === 0) break;
      }
      try { out.push(JSON.parse(raw.slice(i, j + 1))); } catch { /* truncated chunk */ }
    }
    return out;
  };
  const division = objects(divisionId).find((o) => Array.isArray(o.phases));
  if (!division) throw new Error('Division not found');
  const phases = division.phases.map((p) => ({ id: String(p.id), nom: String(p.nom ?? '').trim() }));
  if (phaseId === undefined) return { phases };
  // The phase list holds bare `{id, nom}` entries; the selected phase carries its details.
  const phase = objects(phaseId).find((o) => Object.keys(o).length > 2);
  if (!phase) throw new Error('Phase not found');
  if (!Number.isInteger(phase.nombreTours) || !Array.isArray(phase.rencontres) || phase.poules?.length) return null;
  const team = (id, name) => (id == null ? null : { id: String(id), name: String(name ?? '').trim() });
  return {
    id: String(phase.id),
    nom: String(phase.nom ?? '').trim(),
    tours: phase.nombreTours,
    rencontres: phase.rencontres.map((r) => {
      const equipe1 = team(r.idEquipe1, r.nomEquipe1);
      const equipe2 = team(r.idEquipe2, r.nomEquipe2);
      // The real home side; before the draw is complete, the expected one (`numeroEquipeRecevante`).
      const home = r.idEquipeDomicileReelle ?? (r.numeroEquipeRecevante === 1 ? r.idEquipe1 : r.numeroEquipeRecevante === 2 ? r.idEquipe2 : null);
      return {
        url: `https://tenup.fft.fr/championnat/${championnat}/division/${divisionId}/phase/${phase.id}/rencontre/${r.id}`,
        tour: r.position,
        date: r.dateReelle ?? r.dateTheorique ?? null,
        equipe1,
        equipe2,
        home_id: home == null ? null : String(home),
        winner_id: r.idEquipeGagnante == null ? null : String(r.idEquipeGagnante),
      };
    }),
  };
}
