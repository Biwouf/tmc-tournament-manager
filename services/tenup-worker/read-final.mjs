import { extractTenupFinalPage } from './parse-final.mjs';

/** Wait until the page's payload holds what the parser needs, then return its reading. */
async function readPage(page, ids) {
  const result = await page.waitForFunction(
    // Boxed: a `null` reading (another pool phase) is an answer, not a page still loading.
    `(() => { try { return { value: (${extractTenupFinalPage.toString()})(document, ${JSON.stringify(ids)}) }; } catch { return false; } })()`,
    null,
    { timeout: 12_000 }
  );
  try {
    return (await result.jsonValue()).value;
  } finally {
    await result.dispose();
  }
}

/** Phase finale of a pool's division (« Tableau final »): the phases listed after the pool's own
 * one, each opened on its own page; only knockout tables are kept. A pool URL in, no team filter:
 * the trusted SQL side finds the club's team. At most 3 later phases are read (deadline). */
export async function readTenupFinal(page, poolUrl) {
  const url = new URL(poolUrl);
  const championnat = url.pathname.split('/')[2];
  const division = url.searchParams.get('division');
  const current = url.searchParams.get('phase');
  const { phases } = await readPage(page, { championnat, division });
  const index = phases.findIndex((p) => p.id === current);
  if (index < 0) throw new Error('Pool phase not listed');
  const tables = [];
  for (const phase of phases.slice(index + 1, index + 4)) {
    const target = `https://tenup.fft.fr/championnat/${championnat}?division=${division}&phase=${phase.id}`;
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15_000 });
    if (page.url() !== target) throw new Error('Unexpected destination');
    const table = await readPage(page, { championnat, division, phase: phase.id });
    if (table) tables.push(table);
  }
  return { phases: tables };
}
