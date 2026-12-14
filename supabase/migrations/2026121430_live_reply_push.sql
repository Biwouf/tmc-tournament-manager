-- Notification de réponse dans le fil du live (docs/pwa-live-activity.md).
-- Quand une publication répond à une autre (live_posts.reply_to), l'auteur de la publication
-- citée est prévenu sur chacun de ses appareils du club où les notifications Live sont activées
-- (notify_live), même s'il ne suit pas le match. Mêmes garde-fous que les autres alertes Live :
-- club actif, auteur encore membre, appareil abonné à ce club. Rien si l'on se répond à soi-même
-- ni si la publication citée est retirée.
--  - Clé `reply:<id de la réponse>` : jamais regroupée avec les alertes `post:%` (étiquette
--    `live-<id>` et durée de 15 min dans live_push_claim, inchangée).
--  - Un appareil qui reçoit l'alerte de réponse n'a pas, pour cette publication, l'alerte
--    « nouvelles publications » des suiveurs (ni nouvelle alerte, ni compteur augmenté).
--
-- ⚠️ `live_push_on_post` (depuis 2026102401_live_web_push) est redéfinie EN ENTIER. Elle reprend
-- déjà le cas kind='gif' de 2026121420_live_gifs (PR #346, appliquée en DEV) : sans effet tant que
-- ce type n'existe pas. 2026121420 redéfinit aussi cette fonction, sans la réponse : en PROD, elle
-- doit passer AVANT celle-ci, sinon il faudra une nouvelle migration qui reprend cette version.
BEGIN;

CREATE OR REPLACE FUNCTION public.live_push_on_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m live_matches; parent live_posts; title text; body text; n integer;
  replied uuid[]:='{}'; reply_count integer:=0;
BEGIN
  SELECT * INTO m FROM live_matches WHERE id=NEW.match_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  title:=live_push_side(m,'j1')||' – '||live_push_side(m,'j2');
  -- Réponse : l'auteur cité, sur ses appareils Live du club, qu'il suive le match ou non.
  IF NEW.reply_to IS NOT NULL THEN
    SELECT * INTO parent FROM live_posts WHERE id=NEW.reply_to AND match_id=NEW.match_id AND deleted_at IS NULL;
    IF FOUND AND parent.author_id IS NOT NULL AND parent.author_id IS DISTINCT FROM NEW.author_id THEN
      body:=CASE NEW.kind
        WHEN 'photo' THEN NEW.author_name||' vous a répondu par une photo'||coalesce(' : '||left(nullif(btrim(NEW.body),''),100),'')
        WHEN 'gif' THEN NEW.author_name||' vous a répondu par un GIF'||coalesce(' : '||left(nullif(btrim(NEW.body),''),100),'')
        ELSE NEW.author_name||' vous a répondu : '||left(NEW.body,120) END;
      WITH ins AS (
        INSERT INTO live_push_deliveries(match_id,subscription_id,dedupe_key,title,body,url)
          SELECT NEW.match_id,s.id,'reply:'||NEW.id,title,body,'/matches/'||NEW.match_id
          FROM course_push_subscriptions s
          JOIN clubs c ON c.id=s.club_id AND c.status='active'
          JOIN club_members cm ON cm.club_id=s.club_id AND cm.user_id=s.user_id
          WHERE s.club_id=m.club_id AND s.user_id=parent.author_id AND s.notify_live
          ON CONFLICT(subscription_id,match_id,dedupe_key) DO NOTHING
          RETURNING subscription_id)
      SELECT coalesce(array_agg(subscription_id),'{}'),count(*) INTO replied,reply_count FROM ins;
    END IF;
  END IF;
  -- Suiveurs du match. Une alerte encore en attente pour cet appareil et ce match est regroupée.
  body:=CASE NEW.kind
    WHEN 'poll' THEN 'Nouveau sondage : '||left(NEW.body,120)
    WHEN 'photo' THEN NEW.author_name||' a publié une photo'||coalesce(' : '||left(nullif(btrim(NEW.body),''),100),'')
    WHEN 'gif' THEN NEW.author_name||' a publié un GIF'||coalesce(' : '||left(nullif(btrim(NEW.body),''),100),'')
    ELSE NEW.author_name||' : '||left(NEW.body,120) END;
  UPDATE live_push_deliveries d SET post_count=d.post_count+1,
      body=(d.post_count+1)||' nouvelles publications dans le fil'
    FROM live_match_follows f JOIN course_push_subscriptions s ON s.club_id=f.club_id AND s.user_id=f.user_id
    WHERE f.match_id=NEW.match_id AND f.user_id IS DISTINCT FROM NEW.author_id AND s.id<>ALL(replied)
      AND d.subscription_id=s.id AND d.match_id=NEW.match_id AND d.dedupe_key LIKE 'post:%'
      AND d.status='pending' AND d.attempts=0;
  INSERT INTO live_push_deliveries(match_id,subscription_id,dedupe_key,title,body,url,post_count)
    SELECT NEW.match_id,s.id,'post:'||NEW.id,title,body,'/matches/'||NEW.match_id,1
    FROM live_match_follows f
    JOIN course_push_subscriptions s ON s.club_id=f.club_id AND s.user_id=f.user_id
    JOIN clubs c ON c.id=f.club_id AND c.status='active'
    JOIN club_members cm ON cm.club_id=f.club_id AND cm.user_id=f.user_id
    WHERE f.match_id=NEW.match_id AND f.user_id IS DISTINCT FROM NEW.author_id AND s.id<>ALL(replied)
      AND NOT EXISTS(SELECT 1 FROM live_push_deliveries d WHERE d.subscription_id=s.id
        AND d.match_id=NEW.match_id AND d.dedupe_key LIKE 'post:%' AND d.status='pending' AND d.attempts=0)
    ON CONFLICT(subscription_id,match_id,dedupe_key) DO NOTHING;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n+reply_count>0 THEN PERFORM live_push_kick(); END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.live_push_on_post() FROM PUBLIC,anon,authenticated;

COMMIT;
