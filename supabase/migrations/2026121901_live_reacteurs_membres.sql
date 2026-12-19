-- Suite de 2026121401 (brief accueil, commit 1 ; revue de la PR #348).
--  1. Les noms des auteurs de réactions ne sont rendus qu'aux membres du club (et super-admins) :
--     un inscrit non validé ou le membre d'un autre club ne voit que les compteurs.
--  2. Réagir ou voter sans être membre lève le code NOT_MEMBER (comme les cours et les photos) :
--     l'app le traduit, et s'en servira pour la feuille « Réservé aux adhérents ».
--
-- ⚠️ `live_activity_page` est redéfinie EN ENTIER depuis 2026121440_live_author_avatar (seule la
-- condition de `names` change). Toute autre migration qui la redéfinit doit repartir de cette version.
BEGIN;

CREATE OR REPLACE FUNCTION public.live_activity_page(p_match uuid,p_club uuid,p_before bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM live_matches m JOIN clubs c ON c.id=m.club_id WHERE m.id=p_match AND m.club_id=p_club AND c.status='active') THEN RAISE EXCEPTION 'Match introuvable.'; END IF;
 WITH page AS (
  SELECT p.* FROM live_posts p WHERE match_id=p_match AND deleted_at IS NULL
   AND (p_before IS NULL OR sequence<p_before) ORDER BY sequence DESC LIMIT 50
 ), items AS (
  SELECT p.sequence,jsonb_build_object('id',p.id,'sequence',p.sequence,'kind',p.kind,'body',p.body,
   'image_path',p.image_path,
   'gif',CASE WHEN p.gif_url IS NOT NULL THEN jsonb_build_object('url',p.gif_url,'width',p.gif_width,'height',p.gif_height) END,
   -- Publication citée : aperçu même hors de la page chargée ; retirée → deleted, sans contenu.
   'reply_to',CASE WHEN q.id IS NOT NULL THEN jsonb_build_object('id',q.id,'sequence',q.sequence,
    'kind',q.kind,'author_name',q.author_name,'deleted',q.deleted_at IS NOT NULL,
    'body',CASE WHEN q.deleted_at IS NULL THEN left(q.body,140) END) END,
   'author_name',p.author_name,
   'author_avatar',CASE WHEN d.avatar_path IS NOT NULL AND avatar_readable(p.author_id) THEN d.avatar_path END,
   'created_at',p.created_at,'score',p.score,'options',p.options,
   'closed',p.closed_at IS NOT NULL OR m.status<>'live','my_vote',v.option_index,
   'total',(SELECT count(*) FROM live_votes WHERE post_id=p.id),
   'counts',CASE WHEN v.option_index IS NOT NULL OR p.closed_at IS NOT NULL OR m.status<>'live'
    THEN (SELECT jsonb_agg((SELECT count(*) FROM live_votes vv WHERE vv.post_id=p.id AND vv.option_index=o.i))
          FROM generate_series(0,jsonb_array_length(p.options)-1) o(i)) ELSE NULL END,
   'my_reaction',(SELECT emoji FROM live_post_reactions WHERE post_id=p.id AND user_id=auth.uid()),
   -- Noms des auteurs de réactions réservés aux membres du club (et super-admins).
   'reactions',coalesce((SELECT jsonb_agg(jsonb_build_object('emoji',r.emoji,'count',r.n,
     'names',CASE WHEN live_can_animate(p_club) THEN r.names END) ORDER BY r.first)
    FROM (SELECT pr.emoji,count(*) n,min(pr.created_at) first,
      jsonb_agg(coalesce(nullif(btrim(concat_ws(' ',pf.prenom,pf.nom)),''),'Un spectateur') ORDER BY pr.created_at) names
     FROM live_post_reactions pr LEFT JOIN profiles pf ON pf.id=pr.user_id
     WHERE pr.post_id=p.id GROUP BY pr.emoji) r),'[]'::jsonb)) item
  FROM page p JOIN live_matches m ON m.id=p.match_id
  LEFT JOIN live_posts q ON q.id=p.reply_to
  LEFT JOIN profile_details d ON d.user_id=p.author_id
  LEFT JOIN live_votes v ON v.post_id=p.id AND v.user_id=auth.uid()
 )
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(item ORDER BY sequence) FROM items),'[]'::jsonb),
  'before',(SELECT min(sequence) FROM page),
  'has_more',EXISTS(SELECT 1 FROM live_posts WHERE match_id=p_match AND deleted_at IS NULL AND sequence<(SELECT min(sequence) FROM page)),
  'can_animate',live_can_animate(p_club)) INTO result;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.live_participation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM live_posts p JOIN live_matches m ON m.id=p.match_id
                WHERE p.id=NEW.post_id AND live_can_animate(m.club_id)) THEN
    RAISE EXCEPTION 'NOT_MEMBER' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;

COMMIT;
