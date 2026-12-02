// Logos adverses (2026120230_tenup_opponent_logos) : cache par club, lecture demandée seulement s'il
// manque un club adverse ou qu'un logo a plus de 30 jours, au plus toutes les 6 h, liens réservés à l'Edge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { coursesFixtureSQL, id } from './helpers/courses-fixture.mjs';

const POOL = 'https://tenup.fft.fr/championnat/82678463?division=144145&phase=233671&poule=513510';
const RENCONTRE = (n) => `https://tenup.fft.fr/championnat/82678463/division/144145/phase/233671/poule/513510/rencontre/${n}`;

test('opponent logos: begin gates the read, links apply per club, the cache lasts 30 days', async () => {
  const db = new PGlite();
  try {
    await db.exec(coursesFixtureSQL);
    await db.exec(`CREATE ROLE service_role;
      CREATE FUNCTION can_manage_club_content(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM club_members WHERE club_id=cid AND user_id=auth.uid() AND role IN ('admin','manager')) $$;
      CREATE TABLE team_equipes(id uuid PRIMARY KEY, club_id uuid NOT NULL, tenup_team_id text, tenup_source_url text);
      CREATE TABLE team_etapes(id uuid PRIMARY KEY, club_id uuid NOT NULL, equipe_id uuid NOT NULL);
      CREATE TABLE team_rencontres(id uuid PRIMARY KEY, club_id uuid NOT NULL, etape_id uuid NOT NULL, club_adverse text, tenup_url text);
      GRANT SELECT ON team_rencontres TO authenticated;
      INSERT INTO team_equipes VALUES('${id(12)}','${id(1)}','2474060','${POOL}'),('${id(22)}','${id(1)}',NULL,NULL);
      INSERT INTO team_etapes VALUES('${id(13)}','${id(1)}','${id(12)}'),('${id(14)}','${id(1)}','${id(12)}'),('${id(15)}','${id(1)}','${id(12)}');
      INSERT INTO team_rencontres VALUES
        ('${id(31)}','${id(1)}','${id(13)}','LABASTIDE TENNIS CLUB 2','${RENCONTRE(9885987)}'),
        ('${id(32)}','${id(1)}','${id(14)}','TC MOISSAC 1','${RENCONTRE(9885990)}'),
        ('${id(33)}','${id(1)}','${id(15)}','Phase finale','https://tenup.fft.fr/championnat/82678463/division/144145/phase/999/rencontre/9999');`);
    const sql = await readFile(new URL('../supabase/migrations/2026120230_tenup_opponent_logos.sql', import.meta.url), 'utf8');
    await db.exec(sql);

    async function as(role, user, text, args = []) {
      await db.exec(`BEGIN; SET LOCAL ROLE ${role}; SELECT set_config('request.jwt.claim.sub','${user ? id(user) : ''}',true);`);
      try { const result = await db.query(text, args); await db.exec('COMMIT'); return result.rows; }
      catch (err) { await db.exec('ROLLBACK'); throw err; }
    }
    const user = 101; // admin du club 1 (fixture)
    const begin = async (equipe = id(12), who = user) => (await as('authenticated', who, 'SELECT team_tenup_opponent_logos_begin($1,$2) AS r', [id(1), equipe]))[0].r;
    const apply = (links, equipe = id(12)) => as('service_role', null, 'SELECT team_tenup_opponent_links_apply($1,$2::jsonb) AS n', [equipe, JSON.stringify(links)]);
    const allowRead = () => db.exec(`UPDATE team_equipes SET tenup_logos_read_at=NULL`);

    // Droits : un inconnu est refusé ; l'Edge seule relie les rencontres.
    await assert.rejects(as('authenticated', 999, 'SELECT team_tenup_opponent_logos_begin($1,$2)', [id(1), id(12)]), /Administration du club requise/);
    await assert.rejects(as('authenticated', user, 'SELECT team_tenup_opponent_links_apply($1,$2::jsonb)', [id(12), '[]']), /permission denied/);
    // Équipe sans source Ten'Up : rien à lire.
    assert.deepEqual(await begin(id(22)), { needed: false });

    // Rencontres de poule sans club adverse : lecture demandée, puis bornée à 6 h.
    assert.deepEqual(await begin(), { needed: true, url: POOL, team_id: '2474060' });
    assert.deepEqual(await begin(), { needed: false }, 'one read per 6 hours');

    // Liens : clubs créés une fois, rencontres de poule reliées, phase finale et autre équipe intactes.
    assert.equal((await apply([{ rencontre: '9885987', club: '60820692' }, { rencontre: '9885990', club: '60820058' }, { rencontre: '9999', club: '60820058' }]))[0].n, 2);
    assert.equal((await apply([{ rencontre: '9885987', club: '60820692' }]))[0].n, 0, 'idempotent');
    await assert.rejects(apply([{ rencontre: '1 OR 1=1', club: '60820692' }]), /Liens invalides/);
    const linked = (await db.query(`SELECT id,adverse_tenup_club_id AS c FROM team_rencontres ORDER BY id`)).rows.map((r) => r.c);
    assert.deepEqual(linked, ['60820692', '60820058', null]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM tenup_clubs')).rows[0].n, 2);

    // Clubs reliés mais logos jamais lus : toujours nécessaire. Logos récents : plus de lecture.
    await allowRead();
    assert.equal((await begin()).needed, true);
    await db.exec(`UPDATE tenup_clubs SET logo_fetched_at=now()-interval '29 days', logo_path='_tenup-clubs/'||tenup_club_id||'/logo'`);
    await allowRead();
    assert.deepEqual(await begin(), { needed: false }, 'fresh logos: no read');
    // Un logo de plus de 30 jours relance la lecture.
    await db.exec(`UPDATE tenup_clubs SET logo_fetched_at=now()-interval '31 days' WHERE tenup_club_id='60820058'`);
    assert.equal((await begin()).needed, true);

    // Chemin stable par club, lecture publique du cache.
    await assert.rejects(db.exec(`UPDATE tenup_clubs SET logo_path='_tenup-clubs/1/logo' WHERE tenup_club_id='60820058'`), /check constraint/);
    assert.equal((await as('anon', null, 'SELECT count(*)::int AS n FROM tenup_clubs'))[0].n, 2);
    await assert.rejects(as('authenticated', user, `UPDATE tenup_clubs SET logo_path=NULL`), /permission denied/);
  } finally {
    await db.close();
  }
});
