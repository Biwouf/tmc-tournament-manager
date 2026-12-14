import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { coursesFixtureSQL, id } from './helpers/courses-fixture.mjs';
const migration = async (name) =>
  readFile(
    new URL(`../supabase/migrations/${name}.sql`, import.meta.url),
    'utf8',
  );

test('Live replies: quote a message or photo of the same match, replay, deleted origin', async () => {
  const db = new PGlite();
  try {
    await db.exec(coursesFixtureSQL);
    await db.exec(`CREATE TABLE events(id uuid PRIMARY KEY);
   CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
   CREATE FUNCTION can_manage_club_content(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM club_members WHERE club_id=cid AND user_id=auth.uid() AND role IN ('admin','manager')) $$;`);
    await db.exec(
      (await migration('20260423_live_matches')).replace(
        'ALTER PUBLICATION supabase_realtime ADD TABLE live_matches;',
        '',
      ),
    );
    await db.exec(`ALTER TABLE live_matches ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}', ADD COLUMN court text,ADD COLUMN started_at timestamptz,ADD COLUMN retired_player live_match_winner;
   DROP POLICY live_matches_select ON live_matches;
   CREATE POLICY tenant_isolation ON live_matches FOR ALL TO authenticated USING(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid())) WITH CHECK(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid()));
   CREATE POLICY public_read ON live_matches FOR SELECT TO anon USING(EXISTS(SELECT 1 FROM clubs WHERE clubs.id=club_id AND status='active'));
   GRANT SELECT ON club_members TO authenticated; GRANT SELECT ON live_matches TO anon;
   GRANT SELECT,INSERT,UPDATE,DELETE ON live_matches TO authenticated;
   INSERT INTO auth.users VALUES('${id(109)}'); INSERT INTO profiles(id,prenom,nom) VALUES('${id(109)}','Spectateur','Connecté');`);
    await db.exec(await migration('20260907_live_match_consistency'));
    await db.exec(await migration('2026093001_live_activity'));
    await db.exec(await migration('2026101102_live_photos'));
    await db.exec(await migration('2026101104_live_reactions_throttle'));
    await db.exec(await migration('2026101501_live_post_reactions'));
    await db.exec(await migration('2026102001_live_post_after_finish'));
    await db.exec(await migration('2026121410_live_replies'));
    await db.exec(`INSERT INTO live_matches(id,club_id,match_date,j1_prenom,j1_nom,j2_prenom,j2_nom,status,scored_by,set1_j1,set1_j2)
   VALUES('${id(20)}','${id(1)}','2026-09-30','Alex','A','Sam','B','live','${id(103)}',4,3),
   ('${id(21)}','${id(2)}','2026-09-30','Autre','Club','Autre','Club','live','${id(106)}',0,0),
   ('${id(22)}','${id(3)}','2026-09-30','Suspendu','Club','Suspendu','Club','live','${id(107)}',0,0);`);
    async function as(user, sql, args = []) {
      await db.exec(
        `BEGIN; SET LOCAL ROLE ${user === null ? 'anon' : 'authenticated'}; SELECT set_config('request.jwt.claim.sub','${user === null ? '' : id(user)}',true);`,
      );
      try {
        const { rows } = await db.query(sql, args);
        await db.exec('COMMIT');
        return rows;
      } catch (e) {
        await db.exec('ROLLBACK');
        throw e;
      }
    }
    const command = (action, data, user = 103, match = id(20), club = id(1)) =>
      as(user, 'SELECT live_activity_command($1,$2,$3,$4) AS result', [
        match,
        club,
        action,
        data,
      ]).then((rows) => rows[0].result);
    const page = (user = null, before = null, match = id(20), club = id(1)) =>
      as(user, 'SELECT live_activity_page($1,$2,$3) AS result', [
        match,
        club,
        before,
      ]).then((rows) => rows[0].result);
    const post = (body, extra = {}, user = 103) =>
      command('message', { id: randomUUID(), body, ...extra }, user).then((r) => r.id);
    const first = await post('Quel revers !');
    const poll = await command('poll', { id: randomUUID(), body: 'Qui gagne ?', options: ['A', 'B'] }).then((r) => r.id);
    const answerId = randomUUID();
    await command('message', { id: answerId, body: 'Oui !', reply_to: first }, 104);
    // Rejeu identique accepté, rejeu avec une autre cible refusé.
    assert.equal((await command('message', { id: answerId, body: 'Oui !', reply_to: first }, 104)).id, answerId);
    await assert.rejects(command('message', { id: answerId, body: 'Oui !' }, 104), /déjà utilisée/);
    let items = (await page(null)).items;
    const answer = items.find((i) => i.id === answerId);
    assert.deepEqual(answer.reply_to, {
      id: first, sequence: items.find((i) => i.id === first).sequence,
      kind: 'message', author_name: answer.reply_to.author_name, deleted: false, body: 'Quel revers !',
    });
    assert.equal(items.find((i) => i.id === first).reply_to, null);
    // Ni réponse à un sondage, ni sondage en réponse, ni cible d'un autre match ou inconnue.
    await assert.rejects(post('Non', { reply_to: poll }), /plus disponible/);
    await assert.rejects(
      command('poll', { id: randomUUID(), body: 'Et ?', options: ['A', 'B'], reply_to: first }),
      /plus disponible/,
    );
    await assert.rejects(post('Non', { reply_to: randomUUID() }), /plus disponible/);
    const elsewhere = await command('message', { id: randomUUID(), body: 'Ailleurs' }, 106, id(21), id(2)).then((r) => r.id);
    await assert.rejects(post('Non', { reply_to: elsewhere }), /plus disponible/);
    // Origine retirée : la citation reste, sans contenu ; plus de nouvelle réponse possible.
    await command('delete', { id: first });
    items = (await page(109)).items;
    assert.deepEqual(
      { deleted: items.find((i) => i.id === answerId).reply_to.deleted, body: items.find((i) => i.id === answerId).reply_to.body },
      { deleted: true, body: null },
    );
    await assert.rejects(post('Trop tard', { reply_to: first }), /plus disponible/);
    // Rejeu d'une réponse dont l'origine a été retirée entre-temps : accepté.
    assert.equal((await command('message', { id: answerId, body: 'Oui !', reply_to: first }, 104)).id, answerId);
    // Aperçu tronqué à 140 caractères ; réponse à une réponse.
    const long = await post('x'.repeat(280));
    const nested = await post('Bien vu', { reply_to: answerId }, 104);
    items = (await page(null)).items;
    assert.equal(items.find((i) => i.id === nested).reply_to.id, answerId);
    const toLong = await post('Long', { reply_to: long }, 104);
    assert.equal((await page(null)).items.find((i) => i.id === toLong).reply_to.body.length, 140);
  } finally {
    await db.close();
  }
});
