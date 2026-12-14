import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { coursesFixtureSQL, id } from './helpers/courses-fixture.mjs';

const migration = (name) =>
  readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');

test('live push: a reply notifies the quoted author, without following the match', async () => {
  const db = new PGlite();
  try {
    await db.exec(coursesFixtureSQL + 'CREATE ROLE service_role; GRANT USAGE ON SCHEMA public TO service_role;');
    for (const name of ['2026091001_courses', '2026091002_courses_pwa', '2026091101_course_owner_identity',
      '2026092301_course_email', '2026092302_course_email_requester', '2026092303_course_email_denial_reason',
      '2026092402_course_web_push']) await db.exec(await migration(name));
    await db.exec(`CREATE TABLE events(id uuid PRIMARY KEY);
      CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
      CREATE FUNCTION can_manage_club_content(cid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM club_members WHERE club_id=cid AND user_id=auth.uid() AND role IN ('admin','manager')) $$;`);
    await db.exec((await migration('20260423_live_matches')).replace('ALTER PUBLICATION supabase_realtime ADD TABLE live_matches;', ''));
    await db.exec(`ALTER TABLE live_matches ADD COLUMN club_id uuid NOT NULL DEFAULT '${id(1)}', ADD COLUMN court text,ADD COLUMN started_at timestamptz,ADD COLUMN retired_player live_match_winner;
      DROP POLICY live_matches_select ON live_matches;
      CREATE POLICY tenant_isolation ON live_matches FOR ALL TO authenticated USING(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid())) WITH CHECK(club_id IN (SELECT club_id FROM club_members WHERE user_id=auth.uid()));
      GRANT SELECT ON club_members TO authenticated;
      GRANT SELECT,INSERT,UPDATE,DELETE ON live_matches TO authenticated;`);
    for (const name of ['20260907_live_match_consistency', '2026093001_live_activity', '2026101102_live_photos',
      '2026101104_live_reactions_throttle', '2026101501_live_post_reactions', '2026102001_live_post_after_finish',
      '2026101301_live_set_times', '2026102401_live_web_push', '2026102402_live_push_start_text',
      '2026102403_live_push_result_text', '2026102404_live_push_score_format', '2026121410_live_replies',
      '2026121420_live_gifs', '2026121421_live_emoji_repair', '2026121430_live_reply_push']) await db.exec(await migration(name));
    await db.exec(`INSERT INTO live_matches(id,club_id,match_date,j1_prenom,j1_nom,j2_prenom,j2_nom,status,court,scored_by,started_at)
      VALUES('${id(20)}','${id(1)}','2026-12-14','Alex','Dupont','Sam','Martin','live','2','${id(103)}',now());
      UPDATE profiles SET prenom='Paul',nom='Martin' WHERE id='${id(103)}';`);
    async function as(user, sql, args = []) {
      await db.exec(`BEGIN; SET LOCAL ROLE authenticated;
        SELECT set_config('request.jwt.claim.sub','${id(user)}',true);`);
      try {
        const { rows } = await db.query(sql, args);
        await db.exec('COMMIT');
        return rows;
      } catch (e) {
        await db.exec('ROLLBACK');
        throw e;
      }
    }
    const subscribe = (user, prefs) => as(user, 'SELECT * FROM push_subscribe($1,$2,$3,$4,$5,$6)',
      [id(1), `https://fcm.googleapis.com/fcm/send/u${user}`, 'p'.repeat(40), 'a'.repeat(20), ...prefs]);
    const say = async (user, body, replyTo) => {
      const postId = randomUUID();
      await as(user, 'SELECT live_activity_command($1,$2,$3,$4)',
        [id(20), id(1), 'message', { id: postId, body, ...(replyTo ? { reply_to: replyTo } : {}) }]);
      return postId;
    };
    const jobs = async (where = 'true') => (await db.query(`SELECT s.user_id,d.dedupe_key,d.title,d.body,d.url,d.post_count
      FROM live_push_deliveries d JOIN course_push_subscriptions s ON s.id=d.subscription_id
      WHERE ${where} ORDER BY d.created_at,s.user_id`)).rows;

    await subscribe(101, [null, true]); // Live on, does not follow the match.
    await subscribe(102, [true, false]); // Follows the match, Live off.
    await subscribe(104, [true, false]); // Live off.
    await subscribe(105, [null, true]); // Live on, will leave the club.
    await as(102, 'SELECT live_follow($1,$2,true)', [id(1), id(20)]);

    // Reply to a member who does not follow the match: a dedicated alert, not grouped.
    const a = await say(101, 'Quel point !');
    assert.deepEqual((await jobs()).map((r) => [r.user_id, r.dedupe_key.split(':')[0]]), [[id(102), 'post']]);
    const r1 = await say(103, 'Oui, incroyable', a);
    let rows = await jobs(`d.dedupe_key LIKE 'reply:%'`);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], { user_id: id(101), dedupe_key: `reply:${r1}`, title: 'Dupont – Martin',
      body: 'Paul Martin vous a répondu : Oui, incroyable', url: `/matches/${id(20)}`, post_count: 0 });
    // The follower still sees the reply as a new feed post, grouped with the previous one.
    rows = await jobs(`d.dedupe_key LIKE 'post:%'`);
    assert.deepEqual(rows.map((r) => [r.user_id, r.post_count, r.body]),
      [[id(102), 2, '2 nouvelles publications dans le fil']]);

    // A GIF reply, with or without a caption.
    const g = randomUUID();
    await as(103, 'SELECT live_activity_command($1,$2,$3,$4)', [id(20), id(1), 'gif',
      { id: g, body: '', reply_to: a, gif: { url: 'https://static.klipy.com/ii/bravo.webp', width: 200, height: 150 } }]);
    assert.equal((await jobs(`d.dedupe_key='reply:${g}'`))[0].body, 'Paul Martin vous a répondu par un GIF');

    // Self-reply, Live off and removed member: no reply alert.
    await say(101, 'Je me réponds', a);
    const b = await say(104, 'Allez Alex');
    await say(103, 'Allez Sam', b);
    const c = await say(105, 'Jeu blanc');
    await db.exec(`DELETE FROM club_members WHERE club_id='${id(1)}' AND user_id='${id(105)}'`);
    await say(103, 'Bien vu', c);
    assert.equal((await jobs(`d.dedupe_key LIKE 'reply:%'`)).length, 2);

    // Non-member still holding a device of the club (club_members guard).
    await db.exec(`INSERT INTO course_push_subscriptions(club_id,user_id,endpoint,p256dh,auth_secret,notify_courses,notify_live)
      VALUES('${id(1)}','${id(106)}','https://fcm.googleapis.com/fcm/send/u106','${'p'.repeat(40)}','${'a'.repeat(20)}',false,true);
      INSERT INTO live_posts(id,match_id,author_id,author_name,kind,body,score)
      VALUES('${id(30)}','${id(20)}','${id(106)}','Ancien','message','Hors club','{}');`);
    await say(103, 'Qui es-tu ?', id(30));
    assert.equal((await jobs(`d.dedupe_key LIKE 'reply:%'`)).length, 2);

    // Withdrawn origin: refused by the command, and ignored by the trigger anyway.
    await db.exec(`UPDATE live_posts SET deleted_at=now() WHERE id='${a}';
      INSERT INTO live_posts(match_id,author_id,author_name,kind,body,score,reply_to)
      VALUES('${id(20)}','${id(103)}','Paul Martin','message','Trop tard','{}','${a}');`);
    await assert.rejects(say(103, 'Encore', a), /plus disponible/);
    assert.equal((await jobs(`d.dedupe_key LIKE 'reply:%'`)).length, 2);

    // An author who also follows the match: the reply alert replaces the feed alert for that post.
    await as(101, 'SELECT live_follow($1,$2,true)', [id(1), id(20)]);
    const d = await say(101, 'Je suis le match');
    await say(104, 'Premier', null);
    rows = await jobs(`s.user_id='${id(101)}' AND d.dedupe_key LIKE 'post:%' AND d.status='pending'`);
    assert.deepEqual(rows.map((r) => r.post_count), [1]);
    const r2 = await say(103, 'Moi aussi', d);
    rows = await jobs(`s.user_id='${id(101)}'`);
    assert.deepEqual(rows.map((r) => [r.dedupe_key, r.post_count]),
      [[`reply:${r1}`, 0], [`reply:${g}`, 0], [rows[2].dedupe_key, 1], [`reply:${r2}`, 0]], 'no duplicate, no grouping');
    assert.match(rows[2].dedupe_key, /^post:/);

    // Claim: own tag (not replaced by the grouped feed alert), 15 min of life.
    await db.exec('SET ROLE service_role');
    const claimed = (await db.query('SELECT * FROM live_push_claim(100)')).rows;
    await db.exec('RESET ROLE');
    const reply = claimed.find((r) => r.body === 'Paul Martin vous a répondu : Moi aussi');
    assert.equal(reply.tag, `live-${reply.id}`);
    assert.equal(reply.ttl, 900);
  } finally {
    await db.close();
  }
});
