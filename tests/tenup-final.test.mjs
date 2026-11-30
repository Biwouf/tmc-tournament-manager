// Phase finale Ten'Up (2026113001_tenup_phase_finale) : lecture du tableau par le worker,
// validation par l'Edge, application SQL (qualification, étapes, rencontres au fil des tours).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { PGlite } from '@electric-sql/pglite';
import { extractTenupFinalPage } from '../services/tenup-worker/parse-final.mjs';
import { validUrl } from '../services/tenup-worker/server.mjs';
import { validateTenupFinal } from '../shared/tenupFinal.mjs';
import { coursesFixtureSQL, id } from './helpers/courses-fixture.mjs';

const POOL = 'https://tenup.fft.fr/championnat/82660735?division=143971&phase=233441&poule=509462';
const IDS = { championnat: '82660735', division: '143971' };
const BASE = 'https://tenup.fft.fr/championnat/82660735/division/143971/phase/237941/rencontre/';
const page = async (name) => new JSDOM(await readFile(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8')).window.document;
const migration = (name) => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');

/** Real Coupe Pierre Thénégal pages, 30/11/2026: a pool phase, then « Tableau Final D1 ». */
async function fixtureFinal() {
  const table = extractTenupFinalPage(await page('tenup-final-table'), { ...IDS, phase: '237941' });
  return { phases: [table] };
}

test('the pool page lists the division phases; the table page gives its rounds', async () => {
  assert.deepEqual(extractTenupFinalPage(await page('tenup-final-pool'), IDS).phases, [
    { id: '233441', nom: 'PHASE PRELIMINAIRE' },
    { id: '237941', nom: 'Tableau Final D1' },
  ]);
  // The pool phase is not a knockout table.
  assert.equal(extractTenupFinalPage(await page('tenup-final-pool'), { ...IDS, phase: '233441' }), null);
  const { phases: [table] } = validateTenupFinal(await fixtureFinal(), POOL);
  assert.equal(table.nom, 'Tableau Final D1');
  assert.equal(table.tours, 3);
  assert.equal(table.rencontres.length, 7);
  assert.deepEqual(table.rencontres[1], {
    url: BASE + '9973970', tour: 1, date: '2026-12-06',
    equipe1: { id: '2463777', name: 'ONET LE CHATEAU TENNIS CLUB 1' },
    equipe2: { id: '2466100', name: 'CASTELSARRASIN TENNIS CLUB 1' },
    home_id: '2463777', winner_id: null,
  });
  // The home side can be the second team.
  assert.equal(table.rencontres[3].home_id, table.rencontres[3].equipe2.id);
  // Later rounds are listed before the draw, without teams.
  assert.deepEqual(table.rencontres[6], { url: BASE + '9973975', tour: 3, date: '2027-01-17', equipe1: null, equipe2: null, home_id: null, winner_id: null });
  assert.equal(validUrl(BASE + '9973970'), true, 'the worker reads a table rencontre sheet');
  assert.equal(validUrl(BASE.replace('/phase/237941/', '/phase/237941/poule/') + '9973970'), false);
});

test('rejects a malformed or foreign table', async () => {
  for (const mutate of [
    (p) => (p.phases[0].rencontres[0].url = p.phases[0].rencontres[0].url.replace('143971', '1')),
    (p) => (p.phases[0].rencontres[0].tour = 4),
    (p) => (p.phases[0].rencontres[0].home_id = '1'),
    (p) => (p.phases[0].rencontres[0].winner_id = p.phases[0].rencontres[0].equipe1.id) && (p.phases[0].rencontres[0].equipe2 = null),
    (p) => (p.phases[0].rencontres[0].date = '2026-02-30'),
    (p) => (p.phases[0].id = '233441'),
    (p) => p.phases[0].rencontres.push({ ...p.phases[0].rencontres[0] }),
    (p) => (p.phases = [p.phases[0], p.phases[0], p.phases[0], p.phases[0]]),
  ]) {
    const p = await fixtureFinal();
    mutate(p);
    assert.throws(() => validateTenupFinal(p, POOL));
  }
});

test('SQL: qualifies the team, fixes its stages and adds each round once the opponent is known', async () => {
  const db = new PGlite();
  try {
    await db.exec(coursesFixtureSQL);
    await db.exec(`CREATE ROLE service_role BYPASSRLS; CREATE TABLE live_matches(id uuid PRIMARY KEY);
      CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
      CREATE FUNCTION can_manage_club_content(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM club_members WHERE club_id=cid AND user_id=auth.uid() AND role IN ('admin','manager')) $$;
      CREATE FUNCTION team_can_score(cid uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT can_manage_club_content(cid) $$;
      CREATE TABLE reads(club_id uuid); GRANT INSERT ON reads TO authenticated;
      CREATE FUNCTION team_tenup_read_begin(p_club uuid) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ INSERT INTO reads VALUES(p_club) $$;
      CREATE TABLE team_tenup_previews(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid,club_id uuid,rencontre_id uuid,revision integer,source_url text,created_at timestamptz DEFAULT now());
      DELETE FROM club_members WHERE club_id='${id(1)}' AND user_id IN ('${id(101)}','${id(102)}');
      INSERT INTO club_members(club_id,user_id,role) VALUES('${id(1)}','${id(101)}','admin'),('${id(1)}','${id(102)}','member');`);
    await db.exec(await migration('20260606_team_matches'));
    await db.exec(`
      ALTER TABLE team_equipes ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}', ADD COLUMN tenup_team_id text, ADD COLUMN tenup_source_url text;
      ALTER TABLE team_equipes DROP CONSTRAINT team_equipes_division_check;
      ALTER TABLE team_etapes ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}';
      ALTER TABLE team_rencontres ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}', ADD COLUMN tenup_url text, ADD COLUMN tenup_side integer,
       ADD COLUMN wo boolean NOT NULL DEFAULT false, ADD COLUMN revision integer NOT NULL DEFAULT 0;
      ALTER TABLE team_rencontres ADD CONSTRAINT tenup_url_valid CHECK (tenup_url ~ '^https://tenup[.]fft[.]fr/championnat/[0-9]+/division/[0-9]+/phase/[0-9]+/poule/[0-9]+/rencontre/[0-9]+$');
      CREATE UNIQUE INDEX team_tenup_source_unique ON team_rencontres(club_id,tenup_url,tenup_side) WHERE tenup_url IS NOT NULL;
      ALTER TABLE team_competitions ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}';
      ALTER TABLE team_saisons ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}';
      INSERT INTO team_saisons(id,label) VALUES('${id(10)}','2026/2027');
      INSERT INTO team_competitions(id,saison_id,nom,type,genre,categorie,format) VALUES('${id(11)}','${id(10)}','Thénégal','adultes','hommes','seniors','3S1D2');
      INSERT INTO team_equipes(id,competition_id,division,nb_journees_poule,tenup_team_id,tenup_source_url)
       VALUES('${id(12)}','${id(11)}','DIVISION 1',3,'2466100','${POOL}'),('${id(13)}','${id(11)}','DIVISION 1',3,NULL,NULL);
      -- Qualification saisie à la main, en 1/8 par erreur.
      UPDATE team_equipes SET qualifiee=true,stade_finale_depart='1/8' WHERE id='${id(12)}';
      INSERT INTO team_etapes(id,equipe_id,phase,stade_finale) VALUES('${id(20)}','${id(12)}','finale','1/8'),('${id(21)}','${id(12)}','finale','1/4');`);
    const date = await migration('2026111802_tenup_date_manuelle');
    await db.exec(date.match(/ALTER TABLE public\.team_rencontres ADD COLUMN date_manuelle[\s\S]*?FOR EACH ROW EXECUTE FUNCTION mark_team_date_manuelle\(\);/)[0]);
    await db.exec(await migration('2026113001_tenup_phase_finale'));

    async function as(user, sql, args = []) {
      await db.exec(`BEGIN; SET LOCAL ROLE ${user === 'service' ? 'service_role' : 'authenticated'}; SELECT set_config('request.jwt.claim.sub','${typeof user === 'number' ? id(user) : ''}',true);`);
      try { const r = await db.query(sql, args); await db.exec('COMMIT'); return r.rows; }
      catch (e) { await db.exec('ROLLBACK'); throw e; }
    }
    // Same steps as the Edge: begin (member JWT), payload saved (service key), apply (member JWT).
    async function sync(payload, user = 101, equipe = id(12)) {
      const [{ begun }] = await as(user, 'SELECT team_tenup_final_begin($1,$2) AS begun', [id(1), equipe]);
      assert.equal(begun.url, POOL);
      await as('service', 'UPDATE team_tenup_final_previews SET payload=$1 WHERE id=$2', [JSON.stringify(payload), begun.id]);
      return (await as(user, 'SELECT team_tenup_final_apply($1) AS r', [begun.id]))[0].r;
    }
    const rows = () => db.query(`SELECT e.stade_finale,r.club_adverse,r.domicile,r.tenup_url,r.tenup_side,
      to_char(r.date_heure AT TIME ZONE 'Europe/Paris','YYYY-MM-DD HH24:MI') AS at
      FROM team_etapes e LEFT JOIN team_rencontres r ON r.etape_id=e.id WHERE e.equipe_id='${id(12)}' AND e.phase='finale'
      ORDER BY array_position(ARRAY['1/16','1/8','1/4','1/2','finale'],e.stade_finale)`).then((x) => x.rows);

    // Rights: a member cannot sync; nobody can read or forge the stored payload.
    await assert.rejects(as(102, 'SELECT team_tenup_final_begin($1,$2)', [id(1), id(12)]), /Administration du club requise/);
    await assert.rejects(as(101, 'SELECT team_tenup_final_begin($1,$2)', [id(1), id(13)]), /pas été importée de Ten’Up/);
    await assert.rejects(as(101, 'SELECT * FROM team_tenup_final_previews'), /permission denied/);

    // Team not in a table yet.
    assert.deepEqual(await sync({ phases: [] }), { status: 'absent' });

    // Quarter-final drawn, semi-final not yet.
    const payload = await fixtureFinal();
    assert.deepEqual(await sync(payload), { status: 'ok', phase: 'Tableau Final D1', depart: '1/4', created: 1, updated: 0, eliminated: false });
    assert.deepEqual(await rows(), [
      { stade_finale: '1/4', club_adverse: 'ONET LE CHATEAU TENNIS CLUB 1', domicile: false, tenup_url: BASE + '9973970', tenup_side: 1, at: '2026-12-06 09:00' },
      { stade_finale: '1/2', club_adverse: null, domicile: null, tenup_url: null, tenup_side: null, at: null },
      { stade_finale: 'finale', club_adverse: null, domicile: null, tenup_url: null, tenup_side: null, at: null },
    ]);
    assert.deepEqual((await db.query(`SELECT qualifiee,stade_finale_depart FROM team_equipes WHERE id='${id(12)}'`)).rows[0], { qualifiee: true, stade_finale_depart: '1/4' });

    // Same reading again: nothing changes. The club moves the quarter-final by hand: its day is kept.
    assert.equal((await sync(payload)).updated, 0);
    await db.exec(`UPDATE team_rencontres SET date_heure='2026-12-07 14:00+01' WHERE tenup_url='${BASE}9973970'`);

    // Quarter won: Ten'Up places the team in the semi-final, opponent still unknown.
    const [qf, , , , sf1] = payload.phases[0].rencontres;
    qf.winner_id = '2466100';
    sf1.equipe1 = { id: '2466100', name: 'CASTELSARRASIN TENNIS CLUB 1' };
    sf1.home_id = '2466100';
    assert.equal((await sync(payload)).created, 0);
    // Opponent known: the semi-final is added, at home.
    sf1.equipe2 = { id: '2462893', name: 'LEOJAC TENNIS CLUB 1' };
    assert.deepEqual(await sync(payload), { status: 'ok', phase: 'Tableau Final D1', depart: '1/4', created: 1, updated: 0, eliminated: false });
    const after = await rows();
    assert.equal(after[0].at, '2026-12-07 14:00', 'the day changed by the club is kept');
    assert.deepEqual(after[1], { stade_finale: '1/2', club_adverse: 'LEOJAC TENNIS CLUB 1', domicile: true, tenup_url: BASE + '9973973', tenup_side: 0, at: '2026-12-20 09:00' });

    // Semi lost: reported as eliminated, the final is never created.
    sf1.winner_id = '2462893';
    payload.phases[0].rencontres[6].equipe1 = { id: '2462893', name: 'LEOJAC TENNIS CLUB 1' };
    const out = await sync(payload);
    assert.equal(out.eliminated, true);
    assert.equal((await rows())[2].club_adverse, null);

    // A table rencontre can now go through the result sync.
    const [{ rid }] = (await db.query(`SELECT id AS rid FROM team_rencontres WHERE tenup_url='${BASE}9973970'`)).rows;
    assert.ok((await as(101, 'SELECT team_tenup_begin($1,$2,$3) AS p', [id(1), rid, BASE + '9973970']))[0].p.id);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM reads')).rows[0].n, 6, 'each sync is a counted read');
  } finally {
    await db.close();
  }
});
