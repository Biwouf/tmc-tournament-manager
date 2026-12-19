import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { coursesFixtureSQL, id } from './helpers/courses-fixture.mjs';

const migration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
const C1 = id(1);

async function setup() {
  const db = new PGlite();
  await db.exec(coursesFixtureSQL + 'CREATE ROLE service_role; GRANT USAGE ON SCHEMA public TO service_role;');
  for (const name of ['2026091001_courses', '2026091002_courses_pwa', '2026091101_course_owner_identity',
    '2026092301_course_email', '2026092302_course_email_requester', '2026092303_course_email_denial_reason',
    '2026092402_course_web_push']) await db.exec(await migration(name));
  await db.exec(`CREATE TABLE events(id uuid PRIMARY KEY,club_id uuid NOT NULL,titre text NOT NULL,date_debut timestamptz NOT NULL);
    CREATE TABLE actus(id uuid PRIMARY KEY,club_id uuid NOT NULL,titre text NOT NULL,published boolean NOT NULL DEFAULT false);
    CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
    CREATE FUNCTION can_manage_club_content(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM club_members WHERE club_id=cid AND user_id=auth.uid() AND role IN ('admin','manager')) $$;
    CREATE TABLE team_competitions(id uuid PRIMARY KEY,nom text,format text);
    CREATE TABLE team_equipes(id uuid PRIMARY KEY,competition_id uuid,numero int);
    CREATE TABLE team_etapes(id uuid PRIMARY KEY,equipe_id uuid);
    CREATE TABLE team_rencontres(id uuid PRIMARY KEY,club_id uuid,etape_id uuid,club_adverse text,date_heure timestamptz,score_club int,score_adverse int);
    CREATE TABLE team_match_lines(id uuid PRIMARY KEY,club_id uuid,rencontre_id uuid,match_type text,joueurs_club jsonb,joueurs_adverse jsonb,
      live_match_id uuid,score text,gagnant text,result_kind text,confirmed_at timestamptz);
    CREATE FUNCTION team_format_spec(p_format text) RETURNS integer[] LANGUAGE sql IMMUTABLE AS $$
      SELECT CASE p_format WHEN '3S1D2' THEN ARRAY[3,1,2] WHEN '3S1D' THEN ARRAY[3,1,1] END $$;`);
  await db.exec((await migration('20260423_live_matches')).replace('ALTER PUBLICATION supabase_realtime ADD TABLE live_matches;', ''));
  await db.exec(`ALTER TABLE live_matches ADD COLUMN club_id uuid NOT NULL DEFAULT '${C1}', ADD COLUMN court text,
      ADD COLUMN started_at timestamptz,ADD COLUMN retired_player live_match_winner,ADD COLUMN first_server live_match_winner,
      ADD COLUMN team_match_line_id uuid,ADD COLUMN team_rencontre_id uuid;
    DROP POLICY live_matches_select ON live_matches;
    CREATE POLICY tenant_isolation ON live_matches FOR ALL TO authenticated USING(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid())) WITH CHECK(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid()));
    GRANT SELECT ON club_members TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON live_matches TO authenticated;`);
  for (const name of ['20260907_live_match_consistency', '2026093001_live_activity', '2026101102_live_photos',
    '2026101104_live_reactions_throttle', '2026101501_live_post_reactions', '2026102001_live_post_after_finish',
    '2026101301_live_set_times', '2026102203_live_recap', '2026102301_live_recap_replay',
    '2026102401_live_web_push', '2026102402_live_push_start_text',
    '2026102403_live_push_result_text', '2026102404_live_push_score_format', '2026102901_content_web_push'])
    await db.exec(await migration(name));
  // Profils distincts : 102 et 105 sont homonymes ; 104 a un accent.
  await db.exec(`UPDATE profiles SET prenom='Ada',nom='Admin' WHERE id='${id(101)}';
    UPDATE profiles SET prenom='Sam',nom='Durand' WHERE id IN ('${id(102)}','${id(105)}');
    UPDATE profiles SET prenom='Alex',nom='Martin' WHERE id='${id(103)}';
    UPDATE profiles SET prenom='Élodie',nom='Dupré' WHERE id='${id(104)}';`);
  async function as(user, sql, args = []) {
    const role = user === null ? 'anon' : user === 'service' ? 'service_role' : 'authenticated';
    await db.exec(`BEGIN; SET LOCAL ROLE ${role};
      SELECT set_config('request.jwt.claim.sub','${typeof user === 'number' ? id(user) : ''}',true);`);
    try {
      const { rows } = await db.query(sql, args);
      await db.exec('COMMIT');
      return rows;
    } catch (e) {
      await db.exec('ROLLBACK');
      throw e;
    }
  }
  const insertMatch = (match, j1, j2, extra = '') => db.exec(`INSERT INTO live_matches(id,club_id,match_date,j1_prenom,j1_nom,j1_classement,j2_prenom,j2_nom,j2_classement${extra ? ',' + extra.split('=')[0] : ''})
    VALUES('${match}','${C1}','2026-11-19','${j1[0]}','${j1[1]}','${j1[2] ?? '30'}','${j2[0]}','${j2[1]}','${j2[2] ?? '30'}'${extra ? ',' + extra.split('=').slice(1).join('=') : ''})`);
  const update = (match, set) => as(103, `UPDATE live_matches SET ${set} WHERE id='${match}'`);
  const playLive = async (match, finish) => {
    await update(match, `status='live',scored_by='${id(103)}',started_at=now()-interval '80 minutes',set1_j1=0,set1_j2=0`);
    await update(match, 'set1_j1=2');
    await update(match, 'set1_j2=5');
    await update(match, 'set1_j1=7,set1_j2=5');
    await update(match, `set2_j1=6,set2_j2=3,status='finished',finished_at=now(),${finish}`);
  };
  return { db, as, insertMatch, update, playLive };
}

const err = (promise, pattern) => assert.rejects(promise, pattern);

test('live interviews: member resolution, requests, push, generation, answers, zone mixte', async () => {
  const { db, as, insertMatch, update, playLive } = await setup();
  try {
    // Un live terminé AVANT la migration : rattaché par le rattrapage, sans demande d'interview.
    const old = id(50);
    await insertMatch(old, ['Alex', 'Martin', '30/1'], ['Bob', 'Extérieur', '30']);
    await playLive(old, `winner='j2'`);
    await db.exec(`INSERT INTO team_rencontres VALUES('${id(60)}','${C1}',null,'TC Voisin','2026-11-01 13:00+00',3,1);
      INSERT INTO team_match_lines VALUES('${id(61)}','${C1}','${id(60)}','simple',
        '[{"prenom":"Alex","nom":"Martin","member_id":"${id(103)}"}]','[{"prenom":"Paul","nom":"PIERRE"}]',null,'6-1 6-2','club','normal');`);
    const interviewsMigration = await migration('2026112010_live_interviews');
    await db.exec(interviewsMigration);
    await db.exec(await migration('2026112101_interview_push_channel'));
    await db.exec(await migration('2026120101_interview_my_list'));
    await db.exec(await migration('2026120701_interview_team_context'));
    assert.deepEqual((await db.query(`SELECT side,member_id FROM live_match_members WHERE live_match_id='${old}'`)).rows,
      [{ side: 'j1', member_id: id(103) }], 'backfill');
    assert.equal((await db.query('SELECT count(*)::int n FROM live_interviews')).rows[0].n, 0, 'no request for past matches');

    // Appareils abonnés : 103 (ancienne signature, autres catégories coupées : Interviews reste
    // active par défaut), 104 (nouvelle signature), 105 (Interviews coupée : rien).
    const endpoint = (user) => `https://fcm.googleapis.com/fcm/send/u${user}`;
    await as(103, 'SELECT * FROM push_subscribe($1,$2,$3,$4,$5,$6,$7)', [C1, endpoint(103), 'p'.repeat(40), 'a'.repeat(20), false, false, false]);
    assert.equal((await db.query(`SELECT notify_interviews FROM course_push_subscriptions WHERE user_id='${id(103)}'`)).rows[0].notify_interviews, true);
    assert.deepEqual((await as(104, 'SELECT * FROM push_subscribe($1,$2,$3,$4,$5,$6,$7,$8)',
      [C1, endpoint(104), 'p'.repeat(40), 'a'.repeat(20), null, null, null, null]))[0],
      { notify_courses: false, notify_live: false, notify_news: true, notify_interviews: true });
    await as(105, 'SELECT * FROM push_subscribe($1,$2,$3,$4,$5,$6,$7,$8)', [C1, endpoint(105), 'p'.repeat(40), 'a'.repeat(20), null, null, null, false]);

    // Live : casse, accent et ordre inversé reconnus ; le perdant est interviewé aussi.
    const m = id(51);
    await insertMatch(m, ['alex', 'MARTIN', '30/1'], ['Dupre', 'Elodie', '15/5']);
    await playLive(m, `winner='j1',first_server='j1'`);
    const rows = (await db.query(`SELECT side,member_id,status,expires_at>now()+interval '47 hours' AS ok FROM live_interviews
      WHERE live_match_id='${m}' ORDER BY side`)).rows;
    assert.deepEqual(rows, [{ side: 'j1', member_id: id(103), status: 'pending', ok: true },
      { side: 'j2', member_id: id(104), status: 'pending', ok: true }]);
    const [i103, i104] = (await db.query(`SELECT id FROM live_interviews WHERE live_match_id='${m}' ORDER BY side`)).rows.map((r) => r.id);
    const jobs = (await db.query(`SELECT s.user_id,d.kind,d.title,d.body,d.url FROM content_push_deliveries d
      JOIN course_push_subscriptions s ON s.id=d.subscription_id ORDER BY s.user_id`)).rows;
    assert.deepEqual(jobs, [
      { user_id: id(103), kind: 'interview', title: '🎙️ Interview d\'après-match', body: 'Le club veut ta réaction après ta victoire contre Dupre Elodie', url: `/matches/${m}` },
      { user_id: id(104), kind: 'interview', title: '🎙️ Interview d\'après-match', body: 'Le club veut ta réaction après ton match contre alex MARTIN', url: `/matches/${m}` },
    ]);
    const claimed = await as('service', 'SELECT url,tag FROM content_push_claim(10) ORDER BY url');
    assert.deepEqual(claimed.map((c) => c.tag).sort(), [`interview-${i103}`, `interview-${i104}`].sort());

    // Rouvrir puis refinir : ni doublon de demande ni second push.
    await update(m, `status='live'`);
    await update(m, `status='finished'`);
    assert.equal((await db.query(`SELECT count(*)::int n FROM live_interviews WHERE live_match_id='${m}'`)).rows[0].n, 2);
    assert.equal((await db.query(`SELECT count(*)::int n FROM content_push_deliveries`)).rows[0].n, 2);

    // Homonymes : aucun rattachement. Score saisi hors live : rattaché, pas d'interview.
    const ambiguous = id(52), offline = id(53);
    await insertMatch(ambiguous, ['Sam', 'Durand'], ['Bob', 'Extérieur']);
    await playLive(ambiguous, `winner='j1'`);
    assert.equal((await db.query(`SELECT count(*)::int n FROM live_match_members WHERE live_match_id='${ambiguous}'`)).rows[0].n, 0);
    await insertMatch(offline, ['Alex', 'Martin'], ['Bob', 'Extérieur']);
    await update(offline, `set1_j1=6,set1_j2=0,set2_j1=6,set2_j2=0,winner='j1',status='finished',finished_at=now()`);
    assert.equal((await db.query(`SELECT count(*)::int n FROM live_match_members WHERE live_match_id='${offline}'`)).rows[0].n, 1);
    assert.equal((await db.query(`SELECT count(*)::int n FROM live_interviews WHERE live_match_id='${offline}'`)).rows[0].n, 0);

    // Rencontre par équipes : le member_id de la ligne lève l'homonymie.
    const team = id(54);
    await db.exec(`INSERT INTO team_match_lines VALUES('${id(62)}','${C1}','${id(60)}','simple',
      '[{"prenom":"Sam","nom":"Durand","member_id":"${id(105)}"}]','[]','${team}',null,null,null)`);
    await insertMatch(team, ['Sam', 'Durand'], ['Bob', 'Extérieur'], `team_match_line_id='${id(62)}'`);
    await playLive(team, `winner='j1'`);
    assert.deepEqual((await db.query(`SELECT member_id FROM live_interviews WHERE live_match_id='${team}'`)).rows, [{ member_id: id(105) }]);
    assert.equal((await db.query(`SELECT count(*)::int n FROM content_push_deliveries d JOIN course_push_subscriptions s
      ON s.id=d.subscription_id WHERE s.user_id='${id(105)}'`)).rows[0].n, 0, 'Interviews turned off: interview created, no push');

    // Faits de la rencontre : score au moment où la ligne a été confirmée, pas le score final.
    // 3 simples + 1 double à 2 points : la ligne 61 (club) avant, la 62 (ce match), la 63 (double) après.
    await db.exec(`INSERT INTO team_competitions VALUES('${id(70)}','Thénégal','3S1D2');
      INSERT INTO team_equipes VALUES('${id(71)}','${id(70)}',1); INSERT INTO team_etapes VALUES('${id(72)}','${id(71)}');
      UPDATE team_rencontres SET etape_id='${id(72)}',score_club=4,score_adverse=1 WHERE id='${id(60)}';
      UPDATE team_match_lines SET confirmed_at=now()-interval '2 hours' WHERE id='${id(61)}';
      UPDATE team_match_lines SET gagnant='club',confirmed_at=now()-interval '1 hour' WHERE id='${id(62)}';
      UPDATE live_matches SET team_rencontre_id='${id(60)}' WHERE id='${team}';
      INSERT INTO team_match_lines VALUES('${id(63)}','${C1}','${id(60)}','double','[]','[]',null,'6-1 6-1','club','normal',now());`);
    const iTeam = (await db.query(`SELECT id FROM live_interviews WHERE live_match_id='${team}'`)).rows[0].id;
    const teamFacts = (await as(105, 'SELECT interview_gen_begin($1,200) r', [iTeam]))[0].r.facts.team;
    assert.deepEqual(teamFacts, { club_adverse: 'TC Voisin', competition: 'Thénégal', equipe: 1, points_total: 5,
      matchs_avant: 1, club_avant: 1, adverse_avant: 0, ligne_gagnant: 'club', ligne_points: 1 });

    // Une panne du push ne bloque jamais la fin du match.
    await db.exec(`CREATE OR REPLACE FUNCTION live_push_kick() RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$`);
    const broken = id(55);
    await insertMatch(broken, ['Alex', 'Martin'], ['Bob', 'Extérieur']);
    await playLive(broken, `winner='j1'`);
    assert.equal((await db.query(`SELECT status FROM live_matches WHERE id='${broken}'`)).rows[0].status, 'finished');
    await db.exec(`CREATE OR REPLACE FUNCTION live_push_kick() RETURNS void LANGUAGE plpgsql AS $$ BEGIN END $$`);

    // Lectures : chacun ses interviews ; aucun accès direct aux tables.
    const pending = (await as(103, 'SELECT interview_my_pending($1) r', [C1]))[0].r;
    assert.deepEqual(pending.map((p) => [p.id, p.result, p.opponent]), [[i103, 'win', 'Dupre Elodie']]);
    assert.equal((await as(104, 'SELECT interview_my_pending($1) r', [C1]))[0].r[0].result, 'loss');
    await err(as(104, 'SELECT interview_get($1)', [i103]), /ne t'est pas destinée/);
    await err(as(103, 'SELECT * FROM live_interviews'), /permission denied/);
    await err(as(null, 'SELECT * FROM live_match_members'), /permission denied/);
    await err(as(103, `SELECT interview_gen_save($1,$2,'["Q ?"]'::jsonb)`, [i103, id(103)]), /permission denied/);

    // Génération : faits relus en base, tentative comptée, questions écrites par le service seul.
    const begun = (await as(103, 'SELECT interview_gen_begin($1,200) r', [i103]))[0].r;
    assert.equal(begun.status, 'pending');
    const f = begun.facts;
    assert.equal(f.side, 'j1');
    assert.equal(f.player.prenom, 'Alex');
    assert.equal(f.match.winner, 'j1');
    assert.equal(f.match.first_server, 'j1');
    assert.ok(f.recap.score.length >= 3, 'score history');
    assert.deepEqual(f.history.map((h) => h.side), ['j1'], 'past live of the same member, other matches excluded');
    assert.deepEqual(f.team_history.map((t) => t.club_adverse), ['TC Voisin']);
    assert.deepEqual(f.previous_interviews, []);
    await err(as(103, 'SELECT interview_gen_begin($1,200)', [i103]).then(() => as(103, 'SELECT interview_gen_begin($1,200)', [i103]))
      .then(() => as(103, 'SELECT interview_gen_begin($1,200)', [i103])), /n'ont pas pu être préparées/);
    await db.exec(`UPDATE live_interviews SET gen_attempts=1 WHERE id='${i103}'`);
    const saved = (await as('service', `SELECT interview_gen_save($1,$2,'["Comment as-tu renversé ce premier set ?"," Et la suite ? "]'::jsonb) r`, [i103, id(103)]))[0].r;
    assert.deepEqual(saved, [{ id: 'q1', texte: 'Comment as-tu renversé ce premier set ?' }, { id: 'q2', texte: 'Et la suite ?' }]);
    assert.deepEqual((await as(103, 'SELECT interview_gen_begin($1,200) r', [i103]))[0].r, { status: 'ready', questions: saved });
    assert.equal((await db.query(`SELECT gen_attempts FROM live_interviews WHERE id='${i103}'`)).rows[0].gen_attempts, 1, 'ready: no new attempt');
    await err(as(104, 'SELECT interview_gen_begin($1,1)', [i104]), /momentanément indisponibles/);

    // Réponses : au moins une, publiées sans les questions passées.
    await err(as(103, `SELECT interview_answer($1,'[{"question_id":"q1","texte":"  "}]'::jsonb)`, [i103]), /au moins à une question/);
    await as(103, `SELECT interview_answer($1,$2::jsonb)`, [i103, JSON.stringify([{ question_id: 'q1', texte: ' Je suis resté calme. ' }, { question_id: 'zz', texte: 'ignoré' }])]);
    const zone = (user) => as(user, 'SELECT live_match_interviews($1,$2) r', [m, C1]).then((r) => r[0].r);
    const visible = await zone(null);
    assert.deepEqual(visible.map((v) => [v.player, v.items, v.can_delete]),
      [['Alex Martin', [{ question: 'Comment as-tu renversé ce premier set ?', answer: 'Je suis resté calme.' }], false]]);
    assert.equal((await zone(103))[0].can_delete, true);
    assert.equal((await zone(104))[0].can_delete, false);
    assert.equal((await zone(101))[0].can_delete, true, 'club admin');
    await err(as(103, `SELECT interview_answer($1,'[{"question_id":"q1","texte":"encore"}]'::jsonb)`, [i103]), /plus disponible/);

    // L'interview suivante du même joueur reçoit la précédente (continuité).
    const next = id(56);
    await insertMatch(next, ['Alex', 'Martin'], ['Bob', 'Extérieur']);
    await playLive(next, `winner='j1'`);
    const iNext = (await db.query(`SELECT id FROM live_interviews WHERE live_match_id='${next}'`)).rows[0].id;
    const continuity = (await as(103, 'SELECT interview_gen_begin($1,200) r', [iNext]))[0].r.facts;
    assert.equal(continuity.previous_interviews.length, 1);
    assert.equal(continuity.previous_interviews[0].answers[0].texte, 'Je suis resté calme.');
    assert.equal(continuity.previous_interviews[0].opponent, 'Dupre Elodie');
    // Mes interviews : en attente d'abord, puis publiées ; rien des autres joueurs.
    const mine = (user) => as(user, 'SELECT interview_my_list($1) r', [C1]).then((r) => r[0].r);
    assert.deepEqual((await mine(103)).map((i) => [i.id, i.status, !!i.published_at]),
      [[iNext, 'pending', false], [i103, 'published', true]]);
    await err(as(null, 'SELECT interview_my_list($1)', [C1]), /permission denied/);

    // Pas de commentaire, expiration, retrait.
    await as(104, 'SELECT interview_decline($1)', [i104]);
    assert.equal((await as(104, 'SELECT interview_get($1) r', [i104]))[0].r.status, 'declined');
    await err(as(104, 'SELECT interview_decline($1)', [i104]), /plus disponible/);
    await db.exec(`UPDATE live_interviews SET expires_at=now()-interval '1 minute' WHERE id='${iNext}'`);
    assert.equal((await as(103, 'SELECT interview_get($1) r', [iNext]))[0].r.status, 'expired');
    assert.deepEqual((await as(103, 'SELECT interview_my_pending($1) r', [C1]))[0].r, []);
    await err(as(103, 'SELECT interview_gen_begin($1,200)', [iNext]), /plus disponible/);
    await err(as(104, 'SELECT interview_delete($1)', [i103]), /Seuls le joueur et les administrateurs/);
    await as(101, 'SELECT interview_delete($1)', [i103]);
    assert.deepEqual(await zone(null), []);
    assert.deepEqual(await mine(103), [], 'expired and removed interviews leave the list');
  } finally {
    await db.close();
  }
});

// Brief BRIEF-INTERVIEWS v4, commit 1 (2026120820) : fil des actus, page publique, mineurs, texte publié.
const between = (text, start, end) => {
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `${start} introuvable`);
  return text.slice(from, to + end.length);
};

test('interview feed: groups by rencontre, minors for members only, public page, cursor, published text', async () => {
  const { db, as, insertMatch, update } = await setup();
  try {
    for (const name of ['2026112010_live_interviews', '2026112101_interview_push_channel',
      '2026120101_interview_my_list', '2026120701_interview_team_context']) await db.exec(await migration(name));
    // Photos et âge (2026112530, 2026112810) : seules les fonctions lues ici, reprises telles quelles.
    const avatars = await migration('2026112530_avatars');
    const compo = await migration('2026112810_avatars_compo_bo');
    await db.exec(`ALTER TABLE profile_details ADD COLUMN birth_year smallint,ADD COLUMN avatar_path text;
      ${between(avatars, 'CREATE FUNCTION public.is_minor', '$$;')}
      ${between(avatars, 'CREATE FUNCTION public.avatar_readable', '$$;')}
      ${between(compo, 'CREATE FUNCTION public.initials_tone', 'END $$;')}`);
    const year = Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric' }).format(new Date()));
    // 103 majeur avec photo, 105 majeur sans photo, 104 mineur, 106 (admin du club 2) sans année : mineur.
    await db.exec(`INSERT INTO profile_details(user_id,birth_year,avatar_path) VALUES('${id(103)}',${year - 30},'${id(103)}/${id(903)}'),
      ('${id(105)}',${year - 40},null),('${id(104)}',${year - 15},null);
      UPDATE profiles SET prenom='Alex',nom='Martin' WHERE id='${id(103)}';
      UPDATE profiles SET prenom='Léa',nom='Jeune' WHERE id='${id(104)}';
      UPDATE profiles SET prenom='Sam',nom='Durand' WHERE id='${id(105)}';
      UPDATE profiles SET prenom='Max',nom='Autre' WHERE id='${id(106)}';
      INSERT INTO team_competitions VALUES('${id(70)}','Thénégal','3S1D2');
      INSERT INTO team_equipes VALUES('${id(71)}','${id(70)}',1); INSERT INTO team_etapes VALUES('${id(72)}','${id(71)}');
      INSERT INTO team_rencontres VALUES('${id(60)}','${C1}','${id(72)}','Onet TC 1','2026-12-06 09:00+00',4,1);
      INSERT INTO events VALUES('${id(80)}','${C1}','Tournoi interne','2026-12-01');`);

    // Lives terminés sans passer par le direct (pas de demande automatique) : les interviews sont posées à la main.
    const R1 = id(51), R2 = id(52), SOLO = id(53), MINOR_ONLY = id(54), C2_LIVE = id(55), LEGACY = id(56);
    await insertMatch(R1, ['Alex', 'Martin', '15/1'], ['Paul', 'Pierre', '15/2']);
    await insertMatch(R2, ['Léa', 'Jeune'], ['Zoé', 'Adverse']);
    await insertMatch(SOLO, ['Sam', 'Durand'], ['Bob', 'Extérieur']);
    await insertMatch(MINOR_ONLY, ['Léa', 'Jeune'], ['Ana', 'Autre']);
    await insertMatch(LEGACY, ['Alex', 'Martin'], ['Old', 'Match']);
    for (const m of [R1, R2, SOLO, MINOR_ONLY, LEGACY])
      await update(m, `set1_j1=6,set1_j2=4,set2_j1=6,set2_j2=1,winner='j1',status='finished',finished_at=now()`);
    await db.exec(`UPDATE live_matches SET team_rencontre_id='${id(60)}' WHERE id IN ('${R1}','${R2}');
      UPDATE live_matches SET event_id='${id(80)}' WHERE id='${SOLO}';
      INSERT INTO live_matches(id,club_id,match_date,j1_prenom,j1_nom,j2_prenom,j2_nom,status,winner)
        VALUES('${C2_LIVE}','${id(2)}','2026-12-01','Max','Autre','X','Y','finished','j1');
      INSERT INTO actus(id,club_id,titre,published) VALUES('${id(90)}','${C1}','Actu publiée',true),
        ('${id(91)}','${C1}','Brouillon',false),('${id(92)}','${id(2)}','Actu club 2',true);
      ALTER TABLE actus ADD COLUMN published_at timestamptz, ADD COLUMN created_at timestamptz DEFAULT now();
      UPDATE actus SET published_at=now()-interval '3 days';`);
    const questions = JSON.stringify([{ id: 'q1', texte: 'Ton premier set ?' }, { id: 'q2', texte: 'Le tournant ?' },
      { id: 'q3', texte: 'Et après ?' }, { id: 'q4', texte: 'Question passée ?' }]);
    const newInterview = async (key, match, member, club = C1, side = 'j1') => {
      await db.exec(`INSERT INTO live_interviews(id,club_id,live_match_id,member_id,side,status,questions,expires_at)
        VALUES('${id(key)}','${club}','${match}','${id(member)}','${side}','ready','${questions}',now()+interval '1 day')`);
      return id(key);
    };
    // Une interview publiée AVANT la migration : rattrapée dans answers_published.
    const legacy = await newInterview(200, LEGACY, 103);
    await as(103, `SELECT interview_answer($1,'[{"question_id":"q1","texte":"Ancienne réponse."}]'::jsonb)`, [legacy]);
    await db.exec(await migration('2026120820_interview_feed'));
    await db.exec(await migration('2026120821_interview_live_lines'));
    assert.deepEqual((await db.query(`SELECT answers_published=answers ok FROM live_interviews WHERE id='${legacy}'`)).rows, [{ ok: true }]);
    await db.exec(`UPDATE live_interviews SET published_at=now()-interval '10 days' WHERE id='${legacy}'`);

    const iAlex = await newInterview(201, R1, 103), iLea = await newInterview(202, R2, 104),
      iSam = await newInterview(203, SOLO, 105), iLeaSolo = await newInterview(204, MINOR_ONLY, 104),
      iMax = await newInterview(205, C2_LIVE, 106, id(2));
    const long = 'C\'est pour ce genre de scénario que j\'aime jouer en équipe, quand ça tourne dans notre sens c\'est que du bonheur'; // 116
    const answer = (who, key, answers) => as(who, 'SELECT interview_answer($1,$2::jsonb)', [key,
      JSON.stringify(answers.map(([q, texte]) => ({ question_id: q, texte })))]);
    await answer(103, iAlex, [['q1', 'Trop court.'], ['q2', long], ['q3', 'Je me suis reconcentré, je me suis dit que j\'allais pas lâcher un seul point du match.'], ['q4', '']]);
    await answer(105, iSam, [['q1', 'Content.']]);
    await answer(104, iLea, [['q1', 'Super journée avec l\'équipe.']]);
    await answer(104, iLeaSolo, [['q1', 'Seule.']]);
    await answer(106, iMax, [['q1', 'Club 2.']]);
    assert.deepEqual((await db.query(`SELECT answers_published=answers ok FROM live_interviews WHERE id='${iAlex}'`)).rows, [{ ok: true }]);
    // Ordre de publication : Lucas puis la rencontre remonte quand Léa répond ; Sam le plus récent.
    await db.exec(`UPDATE live_interviews SET published_at=now()-interval '2 days' WHERE id='${iAlex}';
      UPDATE live_interviews SET published_at=now()-interval '1 day' WHERE id='${iLea}';
      UPDATE live_interviews SET published_at=now()-interval '12 hours' WHERE id='${iLeaSolo}';
      UPDATE live_interviews SET published_at=now()-interval '1 hour' WHERE id='${iSam}';`);

    const feed = (user, type = 'all', before = null, key = null, limit = 10) =>
      as(user, 'SELECT club_feed($1,$2,$3,$4,$5) r', [C1, type, before, key, limit]).then((r) => r[0].r);
    const keys = (f) => f.items.map((x) => x.key);
    const players = (item) => item.players.map((p) => p.player);

    // Anonyme : mineure absente, groupe entièrement mineur absent, brouillon et autre club absents.
    const anon = await feed(null);
    assert.deepEqual(keys(anon), [`g:${SOLO}`, `g:${id(60)}`, `a:${id(90)}`, `g:${LEGACY}`]);
    assert.equal(anon.has_actus, true);
    assert.equal(anon.has_interviews, true);
    const rencontre = anon.items[1];
    assert.equal(rencontre.count, 1, 'counter after the minor filter');
    assert.deepEqual(players(rencontre), ['Alex Martin']);
    assert.deepEqual(rencontre.context, { kind: 'rencontre', rencontre_id: id(60), equipe: 1, club_adverse: 'Onet TC 1',
      competition: 'Thénégal', date: rencontre.context.date });
    const alex = rencontre.players[0];
    assert.equal(alex.member_id, null, 'no member id for anon');
    assert.equal(alex.avatar_path, null, 'no photo for anon');
    assert.ok(alex.tone >= 1 && alex.tone <= 6);
    assert.equal(alex.result, 'win');
    assert.equal(alex.members_only, false);
    assert.equal(alex.quote, long, 'longest answer');
    assert.equal(alex.opponent, 'Paul Pierre');
    assert.deepEqual([alex.prenom, alex.nom], ['Alex', 'Martin']);
    assert.equal(rencontre.at, rencontre.players[0].published_at, 'anon: dated by the visible lines only');
    assert.equal(anon.items[0].context.event, 'Tournoi interne');
    assert.equal(anon.items[0].context.kind, 'live');
    assert.equal(anon.items[2].actu.titre, 'Actu publiée');

    // Membre du club : toutes les lignes, mineure marquée ; la rencontre est datée de Léa.
    const member = await feed(105);
    assert.deepEqual(keys(member), [`g:${SOLO}`, `g:${MINOR_ONLY}`, `g:${id(60)}`, `a:${id(90)}`, `g:${LEGACY}`]);
    const full = member.items[2];
    assert.equal(full.count, 2);
    assert.deepEqual(players(full), ['Alex Martin', 'Léa Jeune']);
    assert.deepEqual(full.players.map((p) => p.members_only), [false, true]);
    assert.equal(full.players[0].member_id, id(103));
    assert.equal(full.players[0].avatar_path, `${id(103)}/${id(903)}`, 'adult co-member: photo');
    assert.equal(full.players[1].avatar_path, null);
    // Compte connecté d'un autre club : comme un anonyme pour les mineurs, sans photo.
    const outsider = await feed(106);
    assert.deepEqual(keys(outsider), keys(anon));
    assert.equal(outsider.items[1].players[0].member_id, id(103));
    assert.equal(outsider.items[1].players[0].avatar_path, null);
    assert.equal((await feed(104)).items.length, 5, 'the minor player sees their own interviews');
    assert.equal((await feed(108)).items.length, 5, 'super-admin');
    // Club 2 : seule interview celle d'un joueur à l'âge inconnu → has_interviews faux pour l'anonyme.
    const club2 = (await as(null, 'SELECT club_feed($1) r', [id(2)]))[0].r;
    assert.deepEqual([keys(club2), club2.has_actus, club2.has_interviews], [[`a:${id(92)}`], true, false]);

    // Filtre de type et curseur.
    assert.deepEqual(keys(await feed(null, 'actus')), [`a:${id(90)}`]);
    assert.deepEqual(keys(await feed(null, 'interviews')), [`g:${SOLO}`, `g:${id(60)}`, `g:${LEGACY}`]);
    await err(feed(null, 'photos'), /Type de contenu inconnu/);
    const paged = [];
    let cursor = [null, null];
    for (;;) {
      const page = await feed(105, 'all', cursor[0], cursor[1], 2);
      if (!page.items.length) break;
      paged.push(...keys(page));
      const last = page.items.at(-1);
      cursor = [last.at, last.key];
    }
    assert.deepEqual(paged, keys(member), 'cursor pages cover the feed once');

    // Page publique.
    const page = (user, key) => as(user, 'SELECT interview_public_get($1) r', [key]).then((r) => r[0].r);
    const read = await page(null, iAlex);
    assert.deepEqual(read.items.map((x) => x.question_id), ['q1', 'q2', 'q3'], 'skipped question removed');
    assert.equal(read.title_quote, long, '40-160 characters closest to 110');
    assert.equal(read.player, 'Alex Martin');
    assert.equal(read.match.j1.classement, '15/1');
    assert.equal(read.match.live_match_id, R1);
    assert.equal(read.context.club_adverse, 'Onet TC 1');
    assert.deepEqual(read.others, [], 'minor teammate hidden from anon');
    assert.equal(read.can_delete, false);
    assert.equal(read.member_id, null);
    assert.deepEqual((await page(105, iAlex)).others.map((o) => [o.player, o.members_only]), [['Léa Jeune', true]]);
    assert.equal((await page(101, iAlex)).can_delete, true, 'club admin');
    assert.deepEqual(await page(null, iLea), { restricted: true }, 'nothing but restricted');
    assert.deepEqual(await page(106, iLea), { restricted: true });
    assert.equal((await page(104, iLea)).members_only, true, 'the player reads their own');
    assert.equal((await page(103, iLea)).player, 'Léa Jeune', 'club member');
    assert.equal((await page(108, iLea)).player, 'Léa Jeune', 'super-admin');
    const ready = await newInterview(206, SOLO, 103, C1, 'j2');
    assert.equal(await page(null, ready), null, 'not published');
    assert.equal(await page(null, id(999)), null);

    // Le texte publié fait foi partout ; le texte du joueur reste intact.
    const fixed = 'Texte corrigé par le club, assez long pour devenir le titre de la page, avec à peu près cent dix signes.'; // 104
    await db.exec(`UPDATE live_interviews SET answers_published=jsonb_set(answers_published,'{1,texte}',to_jsonb('${fixed}'::text))
      WHERE id='${iAlex}'`);
    assert.equal((await page(null, iAlex)).title_quote, fixed);
    assert.equal((await db.query(`SELECT answers->1->>'texte' t FROM live_interviews WHERE id='${iAlex}'`)).rows[0].t, long);
    const zone = (user, match) => as(user, 'SELECT live_match_interviews($1,$2) r', [match, C1]).then((r) => r[0].r);
    assert.equal((await zone(null, R1))[0].items[1].answer, fixed);
    assert.deepEqual(await zone(null, R2), [], 'zone mixte: minor hidden from anon');
    assert.deepEqual((await zone(103, R2)).map((z) => [z.player, z.members_only]), [['Léa Jeune', true]]);
    // Zone mixte du live : la même ligne que le fil, avec le contexte de la rencontre.
    const live = (await zone(null, R1))[0];
    assert.deepEqual([live.interview_id, live.result, live.quote, live.context.club_adverse, live.can_delete],
      [iAlex, 'win', fixed, 'Onet TC 1', false]);

    // Titre-citation de secours : première phrase, coupée au mot avant 160 caractères.
    const quote = (answers) => db.query('SELECT interview_title_quote($1::jsonb) q', [JSON.stringify(answers.map((answer) => ({ answer })))]).then((r) => r.rows[0].q);
    assert.equal(await quote(['Court. Encore.', 'Ok']), 'Court.');
    assert.equal(await quote(['Une ligne\npuis une autre']), 'Une ligne');
    const words = Array.from({ length: 40 }, (_, n) => `mot${n}`).join(' ');
    const cut = await quote([words]);
    assert.ok(cut.endsWith('…') && cut.length <= 160 && !cut.includes('mot3 …'), cut);
    assert.equal(await quote([]), null);

    // Retrait : la ligne disparaît ; le groupe sans ligne visible disparaît pour l'anonyme.
    await as(101, 'SELECT interview_delete($1)', [iAlex]);
    assert.deepEqual(keys(await feed(null)), [`g:${SOLO}`, `a:${id(90)}`, `g:${LEGACY}`]);
    assert.deepEqual(players((await feed(105)).items.find((x) => x.key === `g:${id(60)}`)), ['Léa Jeune']);
    assert.equal(await page(null, iAlex), null, 'removed');

    // Club inactif : rien.
    await db.exec(`UPDATE clubs SET status='suspended' WHERE id='${C1}'`);
    assert.deepEqual(await feed(105), { items: [], has_actus: false, has_interviews: false });
    assert.equal(await page(105, iSam), null);
  } finally {
    await db.close();
  }
});

// Brief BRIEF-INTERVIEWS v4, commit 5 (2026120822) : correctifs du club depuis le BO.
// Interviews publiables (commits 1 à 6) : deux lives terminés, mineure 104, questions q1 à q3.
async function setupPublishing() {
  const { db, as, insertMatch, update } = await setup();
  for (const name of ['2026112010_live_interviews', '2026112101_interview_push_channel',
    '2026120101_interview_my_list', '2026120701_interview_team_context']) await db.exec(await migration(name));
  const avatars = await migration('2026112530_avatars');
  const compo = await migration('2026112810_avatars_compo_bo');
  await db.exec(`ALTER TABLE profile_details ADD COLUMN birth_year smallint,ADD COLUMN avatar_path text;
    ${between(avatars, 'CREATE FUNCTION public.is_minor', '$$;')}
    ${between(avatars, 'CREATE FUNCTION public.avatar_readable', '$$;')}
    ${between(compo, 'CREATE FUNCTION public.initials_tone', 'END $$;')}`);
  for (const name of ['2026120820_interview_feed', '2026120821_interview_live_lines', '2026120822_interview_admin_edit',
    '2026120823_interview_spelling', '2026120824_interview_club_publish'])
    await db.exec(await migration(name));
  const year = new Date().getFullYear();
  await db.exec(`INSERT INTO profile_details(user_id,birth_year) VALUES('${id(103)}',${year - 30}),('${id(104)}',${year - 15});
    UPDATE profiles SET prenom='Alex',nom='Martin' WHERE id='${id(103)}';
    UPDATE profiles SET prenom='Ada',nom='Admin' WHERE id='${id(101)}';
    UPDATE profiles SET prenom='Léa',nom='Jeune' WHERE id='${id(104)}';
    ALTER TABLE actus ADD COLUMN published_at timestamptz, ADD COLUMN created_at timestamptz DEFAULT now();`);
  const M1 = id(51), M2 = id(52);
  await insertMatch(M1, ['Alex', 'Martin'], ['Paul', 'Pierre']);
  await insertMatch(M2, ['Léa', 'Jeune'], ['Zoé', 'Adverse']);
  for (const m of [M1, M2]) await update(m, `set1_j1=6,set1_j2=4,set2_j1=6,set2_j2=1,winner='j1',status='finished',finished_at=now()`);
  const questions = JSON.stringify([{ id: 'q1', texte: 'Ton premier set ?' }, { id: 'q2', texte: 'Le tournant ?' }, { id: 'q3', texte: 'Passée ?' }]);
  const make = async (key, match, member) => {
    await db.exec(`INSERT INTO live_interviews(id,club_id,live_match_id,member_id,side,status,questions,expires_at)
      VALUES('${id(key)}','${C1}','${match}','${id(member)}','j1','ready','${questions}',now()+interval '1 day')`);
    return id(key);
  };
  return { db, as, M1, M2, make };
}

test('interview admin edits: club admins only, published text changes everywhere, player text kept', async () => {
  const { db, as, M1, M2, make } = await setupPublishing();
  try {
    const iAlex = await make(301, M1, 103), iLea = await make(302, M2, 104), draft = await make(303, M1, 104);
    await as(103, `SELECT interview_answer($1,'[{"question_id":"q1","texte":"J''ai étais focus."},{"question_id":"q2","texte":"Contre Alex Laurns, dur."}]'::jsonb)`, [iAlex]);
    await as(104, `SELECT interview_answer($1,'[{"question_id":"q1","texte":"Super."}]'::jsonb)`, [iLea]);
    await db.exec(`UPDATE live_interviews SET status='published',published_at=now() WHERE status='submitted'`); // publiées par le club
    await db.exec(`UPDATE live_interviews SET published_at=now()-interval '1 day' WHERE id='${iAlex}'`);
    const publishedAt = (await db.query(`SELECT published_at FROM live_interviews WHERE id='${iAlex}'`)).rows[0].published_at;

    // Liste : admin du club et super-admin ; mineure comprise ; plus récente d'abord ; brouillon absent.
    const list = (user, ...args) => as(user, 'SELECT interview_admin_list($1,$2,$3,$4) r', [C1, ...[...args, null, null, null].slice(0, 3)]).then((r) => r[0].r);
    const admin = await list(101);
    assert.deepEqual(admin.map((x) => [x.id, x.player, x.members_only]), [[iLea, 'Léa Jeune', true], [iAlex, 'Alex Martin', false]]);
    assert.deepEqual(admin[1].items.map((x) => [x.question_id, x.answer, x.player_answer, x.edited]),
      [['q1', 'J\'ai étais focus.', 'J\'ai étais focus.', false], ['q2', 'Contre Alex Laurns, dur.', 'Contre Alex Laurns, dur.', false]]);
    assert.equal(admin[1].edited_at, null);
    assert.equal((await list(108)).length, 2, 'super-admin');
    for (const user of [102, 103, 106, null]) await err(list(user), user === null ? /permission denied/ : /Réservé aux administrateurs/);
    // Curseur.
    const first = await list(101, null, null, 1);
    assert.deepEqual(first.map((x) => x.id), [iLea]);
    assert.deepEqual((await list(101, first[0].published_at, first[0].id, 1)).map((x) => x.id), [iAlex]);

    // Correction : refusée hors admin, texte vide ou trop long, question passée, interview non publiée.
    const fix = (user, key, q, text) => as(user, 'SELECT interview_admin_update_answer($1,$2,$3) r', [key, q, text]).then((r) => r[0].r);
    for (const user of [102, 103, 106]) await err(fix(user, iAlex, 'q1', 'x'), /Seuls les administrateurs/);
    await err(fix(null, iAlex, 'q1', 'x'), /permission denied/);
    await err(fix(101, iAlex, 'q1', '   '), /ne peut pas être vide/);
    await err(fix(101, iAlex, 'q1', 'x'.repeat(1001)), /1 000 caractères/);
    await err(fix(101, iAlex, 'q3', 'x'), /Réponse introuvable/);
    await err(fix(101, draft, 'q1', 'x'), /Interview introuvable/);

    const fixed = await fix(101, iAlex, 'q1', '  J\'ai été focus.  ');
    assert.deepEqual(fixed.items.map((x) => [x.answer, x.player_answer, x.edited]),
      [['J\'ai été focus.', 'J\'ai étais focus.', true], ['Contre Alex Laurns, dur.', 'Contre Alex Laurns, dur.', false]]);
    assert.equal(fixed.edited_by_name, 'Ada Admin');
    assert.ok(fixed.edited_at);
    const row = (await db.query(`SELECT published_at,answers->0->>'texte' player,status FROM live_interviews WHERE id='${iAlex}'`)).rows[0];
    assert.deepEqual([row.published_at.getTime(), row.player, row.status], [publishedAt.getTime(), 'J\'ai étais focus.', 'published'],
      'published_at and player text untouched');
    // Le texte corrigé est celui de la page, du fil et de la zone mixte.
    assert.equal((await as(null, 'SELECT interview_public_get($1) r', [iAlex]))[0].r.items[0].answer, 'J\'ai été focus.');
    assert.equal((await as(null, 'SELECT live_match_interviews($1,$2) r', [M1, C1]))[0].r[0].items[0].answer, 'J\'ai été focus.');
    const feedLine = (await as(null, 'SELECT club_feed($1) r', [C1]))[0].r.items.find((x) => x.key === `g:${M1}`).players[0];
    assert.equal(feedLine.quote, 'Contre Alex Laurns, dur.');
    // Même texte : rien ne change, pas de nouvelle trace. Super-admin : accepté.
    const before = (await db.query(`SELECT answers_edited_at t FROM live_interviews WHERE id='${iAlex}'`)).rows[0].t;
    await fix(108, iAlex, 'q1', 'J\'ai été focus.');
    assert.equal((await db.query(`SELECT answers_edited_at t FROM live_interviews WHERE id='${iAlex}'`)).rows[0].t.getTime(), before.getTime());
    const bySuper = await fix(108, iAlex, 'q2', 'Contre Alex Laurens, dur.');
    assert.equal(bySuper.items[1].answer, 'Contre Alex Laurens, dur.');
    // Interview retirée : plus de correction.
    await as(101, 'SELECT interview_delete($1)', [iAlex]);
    await err(fix(101, iAlex, 'q1', 'x'), /Interview introuvable/);
    assert.deepEqual((await list(101)).map((x) => x.id), [iLea]);
  } finally {
    await db.close();
  }
});

test('interview spelling: proposal kept until the player chooses, chosen version published, cap and expiry', async () => {
  const { db, as, M1, M2, make } = await setupPublishing();
  try {
    const iv = await make(311, M1, 103), other = await make(312, M2, 104);
    const draft = JSON.stringify([{ question_id: 'q1', texte: ' Je me suis re concentré ' }, { question_id: 'q2', texte: 'Contre Paul, dur.' }]);
    const begin = (user, key, answers = draft) => as(user, 'SELECT interview_correct_begin($1,$2::jsonb) r', [key, answers]).then((r) => r[0].r);
    const save = (key, member, corrected) =>
      as('service', 'SELECT interview_correct_save($1,$2,$3::jsonb) r', [key, id(member), JSON.stringify(corrected)]).then((r) => r[0].r);
    const answer = (user, key, version, answers = draft) =>
      as(user, `SELECT interview_answer($1,$2::jsonb${version ? ',$3' : ''}) r`, version ? [key, answers, version] : [key, answers]);
    const get = (key) => as(103, 'SELECT interview_get($1) r', [key]).then((r) => r[0].r);
    const state = (key) => db.query(`SELECT status,published_version v,answers_published p,answers_corrected c,correct_attempts n FROM live_interviews WHERE id='${key}'`).then((r) => r.rows[0]);

    // Droits : le joueur seul ; la proposition s'enregistre par le service_role seulement.
    await err(begin(104, iv), /ne t'est pas destinée/);
    await err(begin(null, iv), /permission denied/);
    await err(as(103, 'SELECT interview_correct_save($1,$2,$3::jsonb)', [iv, id(103), '[]']), /permission denied/);
    await err(begin(103, iv, '[]'), /Réponds au moins/);

    const first = await begin(103, iv);
    assert.equal(first.status, 'correct');
    assert.deepEqual(first.answers.map((a) => a.texte), ['Je me suis re concentré', 'Contre Paul, dur.', ''], 'cleaned, every question');
    assert.equal((await state(iv)).status, 'ready', 'nothing published');
    await err(save(iv, 104, []), /Interview introuvable/);
    const proposal = await save(iv, 103, [{ question_id: 'q1', texte: 'Je me suis reconcentré.' }, { question_id: 'q3', texte: 'Inventée' }]);
    assert.deepEqual(proposal.map((a) => a.texte), ['Je me suis reconcentré.', 'Contre Paul, dur.', ''], 'missing answer kept, skipped question stays empty');

    // Réouverture : la proposition revient, sans nouvel appel compté.
    assert.deepEqual((await get(iv)).answers_corrected, proposal);
    const again = await begin(103, iv);
    assert.deepEqual([again.status, again.corrected], ['proposed', proposal]);
    assert.equal((await state(iv)).n, 1);
    // Texte modifié : nouvelle relecture, l'ancienne proposition ne vaut plus.
    const edited = JSON.stringify([{ question_id: 'q1', texte: 'Autre texte' }]);
    assert.equal((await begin(103, iv, edited)).status, 'correct');
    assert.equal((await get(iv)).answers_corrected, null);
    await err(answer(103, iv, 'corrected', edited), /ne correspond plus/);
    await begin(103, iv);
    await save(iv, 103, [{ question_id: 'q1', texte: 'Je me suis reconcentré.' }]);
    await err(answer(103, iv, 'corrected', edited), /ne correspond plus/, 'answers changed since the proposal');
    await err(answer(103, iv, 'autre'), /VALIDATION_ERROR/);

    // Choix : version corrigée publiée, texte du joueur gardé, plus de proposition dans interview_get.
    assert.deepEqual((await answer(103, iv, 'corrected'))[0].r, { status: 'submitted' });
    const done = await state(iv);
    assert.deepEqual([done.status, done.v, done.p.map((a) => a.texte)], ['submitted', 'corrected', ['Je me suis reconcentré.', 'Contre Paul, dur.', '']]);
    await as(101, 'SELECT interview_admin_publish($1,$2,false)', [C1, M1]);
    assert.equal((await db.query(`SELECT answers->0->>'texte' t FROM live_interviews WHERE id='${iv}'`)).rows[0].t, 'Je me suis re concentré');
    assert.equal((await as(null, 'SELECT interview_public_get($1) r', [iv]))[0].r.items[0].answer, 'Je me suis reconcentré.');
    assert.equal((await get(iv)).answers_corrected, null);
    // BO : le texte du joueur est la version qu'il a publiée ; une correction du club se voit à part.
    const item = (await as(101, 'SELECT interview_admin_list($1) r', [C1]))[0].r.find((x) => x.id === iv);
    assert.deepEqual([item.published_version, item.items[0].player_answer, item.items[0].edited], ['corrected', 'Je me suis reconcentré.', false]);
    await err(begin(103, iv), /plus disponible/);

    // Version d'origine (y compris l'appel à 2 arguments de l'ancienne PWA), plafond de 3 appels, expiration.
    await answer(104, other, null, JSON.stringify([{ question_id: 'q1', texte: 'Super.' }]));
    assert.deepEqual([(await state(other)).v, (await state(other)).p[0].texte], ['original', 'Super.']);
    const capped = await make(313, M2, 103);
    for (const t of ['a', 'b', 'c']) assert.equal((await begin(103, capped, JSON.stringify([{ question_id: 'q1', texte: t }]))).status, 'correct');
    assert.equal((await begin(103, capped, JSON.stringify([{ question_id: 'q1', texte: 'd' }]))).status, 'none', 'cap reached');
    assert.equal((await state(capped)).n, 3);
    await db.exec(`UPDATE live_interviews SET expires_at=now()-interval '1 minute' WHERE id='${capped}'`);
    await err(begin(103, capped), /plus disponible/);
    await err(save(capped, 103, [{ question_id: 'q1', texte: 'D.' }]), /Interview introuvable/);
    assert.equal((await get(capped)).status, 'expired');
    assert.equal((await state(capped)).status, 'ready', 'never published automatically');
  } finally {
    await db.close();
  }
});

// Addendum D6 (2026120824) : le joueur envoie, un admin publie la rencontre et choisit de notifier.
test('interview club publishing: submitted until an admin publishes the rencontre, player and members notified', async () => {
  const { db, as, M1, M2, make } = await setupPublishing();
  try {
    await db.exec(`INSERT INTO team_competitions VALUES('${id(61)}','Interclubs','3S1D');
      INSERT INTO team_equipes VALUES('${id(62)}','${id(61)}',1);
      INSERT INTO team_etapes VALUES('${id(63)}','${id(62)}');
      INSERT INTO team_rencontres VALUES('${id(60)}','${C1}','${id(63)}','TC Montauban',now(),0,0);
      UPDATE live_matches SET team_rencontre_id='${id(60)}' WHERE id IN ('${M1}','${M2}');`);
    // Appareils : 101 admin, 102 manager (actus), 103 joueur (actus + interviews), 104 joueuse
    // (interviews coupées), 105 (actus coupées, interviews actives).
    const sub = (user, news, interviews) => as(user, 'SELECT * FROM push_subscribe($1,$2,$3,$4,$5,$6,$7,$8)',
      [C1, `https://fcm.googleapis.com/fcm/send/u${user}`, 'p'.repeat(40), 'a'.repeat(20), null, null, news, interviews]);
    for (const [user, news, interviews] of [[101, true, true], [102, true, true], [103, true, true], [104, true, false], [105, false, true]])
      await sub(user, news, interviews);
    await db.exec('DELETE FROM content_push_deliveries');
    const send = (user, key, texte) => as(user, 'SELECT interview_answer($1,$2::jsonb) r', [key, JSON.stringify([{ question_id: 'q1', texte }])]).then((r) => r[0].r);
    const iAlex = await make(321, M1, 103), iLea = await make(322, M2, 104);
    assert.deepEqual(await send(103, iAlex, 'Une belle bagarre.'), { status: 'submitted' });
    await send(104, iLea, 'Super journée.');

    // Envoyée : rien de public, rien dans le fil ni le live ; le joueur la voit dans « Mes interviews ».
    assert.equal((await as(null, 'SELECT interview_public_get($1) r', [iAlex]))[0].r, null);
    assert.equal((await as(103, 'SELECT club_feed($1) r', [C1]))[0].r.has_interviews, false);
    assert.deepEqual((await as(null, 'SELECT live_match_interviews($1,$2) r', [M1, C1]))[0].r, []);
    const mine = (await as(103, 'SELECT interview_my_list($1) r', [C1]))[0].r.find((x) => x.id === iAlex);
    assert.equal(mine.status, 'submitted');
    assert.ok(mine.submitted_at);

    // À publier : admins seulement, une carte par rencontre ; correction possible avant publication.
    for (const user of [102, 103, 106]) await err(as(user, 'SELECT interview_admin_pending($1)', [C1]), /Réservé aux administrateurs/);
    const pending = (await as(101, 'SELECT interview_admin_pending($1) r', [C1]))[0].r;
    assert.deepEqual(pending.map((g) => [g.key, g.context.kind, g.published_count, g.interviews.map((x) => [x.id, x.status])]),
      [[id(60), 'rencontre', 0, [[iAlex, 'submitted'], [iLea, 'submitted']]]]);
    const fixed = (await as(101, 'SELECT interview_admin_update_answer($1,$2,$3) r', [iAlex, 'q1', 'Une belle bagarre !']))[0].r;
    assert.equal(fixed.items[0].answer, 'Une belle bagarre !');
    assert.equal((await as(101, 'SELECT interview_admin_list($1) r', [C1]))[0].r.length, 0, 'published list stays empty');

    // Publication : refusée hors admin ; puis la rencontre entière, avec notification aux membres.
    const publish = (user, group, notify) => as(user, 'SELECT interview_admin_publish($1,$2,$3) r', [C1, group, notify]).then((r) => r[0].r);
    for (const user of [102, 103]) await err(publish(user, id(60), true), /Seuls les administrateurs/);
    assert.deepEqual(await publish(101, id(60), true), { published: 2, notified: 1 });
    const jobs = (await db.query(`SELECT s.user_id,d.kind,d.title,d.body,d.url FROM content_push_deliveries d
      JOIN course_push_subscriptions s ON s.id=d.subscription_id ORDER BY s.user_id`)).rows;
    assert.deepEqual(jobs.map((j) => [j.user_id, j.kind, j.url]), [
      [id(102), 'interview_group', `/interviews/${iAlex}`],
      [id(103), 'interview_online', `/interviews/${iAlex}`],
    ], 'admin, players and news-off devices excluded from the member push; 104 has interviews off');
    assert.equal(jobs[0].body, 'Alex et Léa racontent la rencontre de l’équipe 1 contre TC Montauban');
    assert.match(jobs[1].body, /^Le club a publié ton interview après ton match contre Paul/);
    const row = (await db.query(`SELECT status,published_at FROM live_interviews WHERE id='${iLea}'`)).rows[0];
    assert.equal(row.status, 'published');
    assert.ok(row.published_at);
    assert.equal((await as(103, 'SELECT club_feed($1) r', [C1]))[0].r.items[0].count, 2);
    assert.equal((await as(null, 'SELECT interview_public_get($1) r', [iAlex]))[0].r.items[0].answer, 'Une belle bagarre !');
    await err(publish(101, id(60), true), /Aucune interview à publier/);

    // Interview arrivée plus tard : publiée seule, sans notification aux membres ; le joueur est prévenu.
    const late = await make(323, M1, 105);
    await send(105, late, 'En retard mais présent.');
    const again = (await as(101, 'SELECT interview_admin_pending($1) r', [C1]))[0].r;
    assert.deepEqual(again.map((g) => [g.published_count, g.interviews.length]), [[2, 1]]);
    await db.exec('DELETE FROM content_push_deliveries');
    assert.deepEqual(await publish(108, id(60), false), { published: 1, notified: 0 }, 'super-admin');
    assert.deepEqual((await db.query(`SELECT s.user_id,d.kind FROM content_push_deliveries d
      JOIN course_push_subscriptions s ON s.id=d.subscription_id`)).rows, [{ user_id: id(105), kind: 'interview_online' }]);

    // Le joueur peut retirer une interview envoyée, avant publication.
    const withdrawn = await make(324, M2, 103);
    await send(103, withdrawn, 'Finalement non.');
    await as(103, 'SELECT interview_delete($1)', [withdrawn]);
    assert.equal((await db.query(`SELECT status FROM live_interviews WHERE id='${withdrawn}'`)).rows[0].status, 'removed');
    assert.deepEqual((await as(101, 'SELECT interview_admin_pending($1) r', [C1]))[0].r, []);
  } finally {
    await db.close();
  }
});

// Brief accueil, commit 1 (2026121401) : un membre retiré du club perd ses interviews ouvertes.
test('interviews: a member removed from the club loses open interviews, others untouched', async () => {
  const { db, insertMatch, playLive } = await setup();
  try {
    for (const name of ['2026112010_live_interviews', '2026112101_interview_push_channel',
      '2026120101_interview_my_list', '2026120701_interview_team_context', '2026121401_live_participation_membre'])
      await db.exec(await migration(name));
    const m = id(51);
    await insertMatch(m, ['Alex', 'Martin', '30/1'], ['Élodie', 'Dupré', '15/5']);
    await playLive(m, `winner='j1'`);
    const statuses = async () => (await db.query(`SELECT member_id,status FROM live_interviews WHERE live_match_id='${m}' ORDER BY side`)).rows;
    assert.deepEqual(await statuses(), [{ member_id: id(103), status: 'pending' }, { member_id: id(104), status: 'pending' }]);
    await db.exec(`UPDATE live_interviews SET status='ready' WHERE member_id='${id(104)}'`);
    await db.exec(`DELETE FROM club_members WHERE club_id='${C1}' AND user_id='${id(104)}'`);
    assert.deepEqual(await statuses(), [{ member_id: id(103), status: 'pending' }, { member_id: id(104), status: 'declined' }]);
  } finally {
    await db.close();
  }
});
