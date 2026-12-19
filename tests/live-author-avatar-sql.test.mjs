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

test('Live: photo de l’auteur seulement pour qui peut la voir', async () => {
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
    // Règle réelle testée dans account-avatar-sql : ici, connecté et auteur autre que 104 (mineur).
    await db.exec(`CREATE TABLE profile_details(user_id uuid PRIMARY KEY, avatar_path text);
   INSERT INTO profile_details VALUES('${id(103)}','${id(103)}/${id(9001)}'),('${id(104)}','${id(104)}/${id(9002)}');
   CREATE FUNCTION avatar_readable(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL AND p_owner<>'${id(104)}' $$;
   REVOKE ALL ON FUNCTION avatar_readable(uuid) FROM PUBLIC;`);
    await db.exec(await migration('2026121440_live_author_avatar'));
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
    const say = (user) =>
      command('message', { id: randomUUID(), body: 'Allez !' }, user).then((r) => r.id);
    const withPhoto = await say(103);
    const minor = await say(104);
    const without = await say(105);
    const avatars = async (user) => {
      const { items } = await page(user);
      return [withPhoto, minor, without].map((p) => items.find((i) => i.id === p).author_avatar);
    };
    assert.deepEqual(await avatars(109), [`${id(103)}/${id(9001)}`, null, null]);
    assert.deepEqual(await avatars(null), [null, null, null]);

    // 2026121401 + 2026121901 : réagir, voter et voir les noms, membres du club et super-admins seulement.
    // 109 : connecté sans club ; 106 : membre d'un autre club ; 108 : super-admin.
    await command('react', { id: withPhoto, emoji: '👏' }, 109);
    await db.exec(await migration('2026121401_live_participation_membre'));
    await db.exec(await migration('2026121901_live_reacteurs_membres'));
    assert.deepEqual(await avatars(109), [`${id(103)}/${id(9001)}`, null, null], 'photos inchangées');
    const poll = randomUUID();
    await command('poll', { id: poll, body: 'Qui gagne ?', options: ['Alex', 'Sam'] }, 103);
    const notMember = (e) => e.code === '42501' && e.message === 'NOT_MEMBER';
    for (const user of [109, 106]) {
      await assert.rejects(command('react', { id: withPhoto, emoji: '🔥' }, user), notMember, `react ${user}`);
      await assert.rejects(command('vote', { id: poll, option: 0 }, user), notMember, `vote ${user}`);
    }
    for (const user of [104, 108]) {
      await command('react', { id: withPhoto, emoji: '🔥' }, user);
      await command('vote', { id: poll, option: 0 }, user);
    }
    const reactions = async (user) =>
      (await page(user)).items.find((i) => i.id === withPhoto).reactions;
    for (const user of [104, 108])
      assert.deepEqual((await reactions(user)).map((r) => [r.emoji, r.count, r.names?.length]), [['👏', 1, 1], ['🔥', 2, 2]], `noms ${user}`);
    for (const user of [109, 106, null])
      assert.deepEqual((await reactions(user)).map((r) => [r.emoji, r.count, r.names]), [['👏', 1, null], ['🔥', 2, null]], `compteurs ${user}`);
    await command('react', { id: withPhoto, emoji: null }, 109);
    assert.deepEqual((await reactions(104)).map((r) => r.emoji), ['🔥'], 'retirer sa réaction reste permis');
  } finally {
    await db.close();
  }
});
