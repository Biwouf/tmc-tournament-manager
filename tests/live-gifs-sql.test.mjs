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

test('Live GIFs: KLIPY media only, optional caption, replay, reactions, replies, after finish', async () => {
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
    await db.exec(await migration('2026121420_live_gifs'));
    await db.exec(await migration('2026121421_live_emoji_repair'));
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
    const gif = { url: 'https://static.klipy.com/ii/abc/12/34/smash.webp', width: 320, height: 240 };
    const send = (extra = {}, user = 103, match = id(20), club = id(1)) =>
      command('gif', { id: randomUUID(), body: '', gif, ...extra }, user, match, club).then((r) => r.id);
    const first = await send();
    let item = (await page(null)).items.find((i) => i.id === first);
    assert.equal(item.kind, 'gif');
    assert.equal(item.body, '');
    assert.deepEqual(item.gif, gif);
    assert.equal((await page(null)).items.find((i) => i.kind !== 'gif')?.gif ?? null, null);
    // Seuls les hôtes médias KLIPY, en https, avec des dimensions plausibles.
    for (const bad of [
      { ...gif, url: 'https://evil.example/x.gif' },
      { ...gif, url: 'http://static.klipy.com/x.gif' },
      { ...gif, url: 'https://static.klipy.com.evil.example/x.gif' },
      { ...gif, url: 'https://static3.klipy.com/x.gif' },
      { ...gif, url: 'https://static.klipy.com/x" onerror="y' },
      { ...gif, width: 0 },
      { ...gif, height: 5000 },
    ])
      await assert.rejects(send({ gif: bad }), /GIF invalide/);
    assert.ok(await send({ gif: { ...gif, url: 'https://static2.klipy.com/a/b.gif' } }));
    // Légende facultative, 280 caractères au plus.
    const captioned = await send({ body: '  Quel point !  ' });
    assert.equal((await page(null)).items.find((i) => i.id === captioned).body, 'Quel point !');
    await assert.rejects(send({ body: 'x'.repeat(281) }), /Texte invalide/);
    // Rejeu : même GIF accepté, autre GIF refusé.
    const replay = randomUUID();
    await command('gif', { id: replay, body: '', gif }, 103);
    assert.equal((await command('gif', { id: replay, body: '', gif }, 103)).id, replay);
    await assert.rejects(
      command('gif', { id: replay, body: '', gif: { ...gif, url: 'https://static.klipy.com/other.gif' } }, 103),
      /déjà utilisée/,
    );
    // Spectateur non membre : refusé.
    await assert.rejects(send({}, 109), /membres/);
    // Réaction, réponse au GIF, GIF en réponse.
    await command('react', { id: first, emoji: '🔥' }, 109);
    assert.equal((await page(109)).items.find((i) => i.id === first).my_reaction, '🔥');
    const answer = await command('message', { id: randomUUID(), body: 'Énorme', reply_to: first }, 104).then((r) => r.id);
    assert.deepEqual(
      (({ kind, body }) => ({ kind, body }))((await page(null)).items.find((i) => i.id === answer).reply_to),
      { kind: 'gif', body: '' },
    );
    const gifAnswer = await send({ reply_to: answer }, 104);
    assert.equal((await page(null)).items.find((i) => i.id === gifAnswer).reply_to.id, answer);
    // Contraintes en base : un message ne porte pas de GIF.
    await assert.rejects(
      db.query(`UPDATE live_posts SET gif_url='https://static.klipy.com/a.gif' WHERE kind='message'`),
      /live_posts_check/,
    );
    // Après la fin du match : toujours permis.
    await db.exec(`UPDATE live_matches SET status='finished' WHERE id='${id(20)}'`);
    assert.ok(await send());
  } finally {
    await db.close();
  }
});
