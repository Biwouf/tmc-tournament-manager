// Rendered championship DOM observed on Ten'Up in October 2026 (redesign). A championship
// exposes name and scoring rules publicly; genre/category still require review.

// The worker runs this function inside the Ten'Up page (`page.evaluate(fn.toString())`): it must
// stay self-contained, with no reference to anything else in this module.
export function extractTenupCompetition(document) {
  // Short sets of youth championships (FFT n°5 and n°6, e.g. 8/10 ans Orange, December 2026):
  // "6 - 2 sets à 4 jeux ; pt décisif ; JD à 3/3 ; 3ème set = SJD à 10 pts". Games per set, or null.
  const shortSetGames = rule => {
    const m = /^\d+ - 2 sets à ([34]) jeux ; pt décisif ; JD à ([23])\/\2 ; 3ème set = SJD à 10 (?:pts|points)$/.exec(rule);
    return m && Number(m[2]) === Number(m[1]) - 1 ? Number(m[1]) : null;
  };
  const text = el => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const main = document.querySelector('main');
  const nom = text(main?.querySelector('h1'));
  const paragraphs = [...(main?.querySelectorAll('p') ?? [])].map(text);
  const value = label => paragraphs.find(p => p.startsWith(`${label} : `))?.slice(label.length + 3) ?? '';
  const composition = /^([0-9]+) simples? \/ ([0-9]+) doubles?$/.exec(value('Rencontres'));
  const singlePoints = /^1 point$/.test(value('Nombre de points pour un simple'));
  const doublePoints = /^([12]) points?$/.exec(value('Nombre de points pour un double'));
  const headings = [...(main?.querySelectorAll('h2') ?? [])].map(text);
  if (!nom || nom.length > 160 || !headings.includes('Format') || !headings.includes('Points par match')) {
    throw new Error('Fiche de championnat Ten’Up incomplète ou non reconnue.');
  }
  const warnings = [];
  const singles = Number(composition?.[1]), doubles = Number(composition?.[2]), points = Number(doublePoints?.[1]);
  const formats = [[2,1,1,'2S1D'],[2,1,2,'2S1D2'],[3,1,1,'3S1D'],[3,1,2,'3S1D2'],[4,1,2,'4S1D2'],[4,2,1,'4S2D']];
  let format = formats.find(([s,d,p]) => s === singles && d === doubles && p === points)?.[3] ?? null;
  const extraDouble = value("Double supplémentaire en cas d'égalité") || value('Double supplémentaire en cas d’égalité');
  if (!singlePoints || extraDouble !== 'Non' || value('Point de bonus pour les deux doubles gagnés') !== 'Non') format = null;
  if (!format) warnings.push('Le nombre de matchs ou les points Ten’Up ne correspondent pas à un format disponible. Choisissez le format adapté avant de créer.');
  const simple = value('Simple');
  let singles_set3_format = null, singles_set_games = null;
  if (/^1 - 3 sets à 6 jeux$/.test(simple)) [singles_set3_format, singles_set_games] = ['normal', 6];
  else if (/2 sets à 6 jeux.*3(?:ème|e) set = SJD à 10 (?:pts|points)/.test(simple)) [singles_set3_format, singles_set_games] = ['super_tiebreak', 6];
  else if (shortSetGames(simple)) [singles_set3_format, singles_set_games] = ['super_tiebreak', shortSetGames(simple)];
  if (!singles_set3_format) warnings.push('La règle du troisième set des simples doit être renseignée manuellement.');
  // FFT n°4 (point décisif) or n°2 (advantages, GAN seniors+ November 2026): the app scores
  // neither deciding points nor advantages, only the super tie-break third set matters.
  const double = value('Double');
  const doubles_set_games = /^(?:4 - 2 sets à 6 jeux ; pt décisif|2 - 2 sets à 6 jeux) ; 3ème set = SJD à 10 (?:pts|points)$/.test(double) ? 6 : shortSetGames(double);
  if (!doubles_set_games) {
    warnings.push('La règle des doubles Ten’Up diffère de celle de l’application (super tie-break). Vérifiez la compatibilité avant de créer.');
    format = null;
  }
  return { nom, format, singles_set3_format, singles_set_games, doubles_set_games, warnings };
}
