-- Répondre à un commentaire ou une photo du live (glisser vers la droite dans la PWA).
-- La réponse reste à sa place dans le fil et cite la publication d'origine (aperçu renvoyé
-- par live_activity_page, même si l'origine n'est pas dans la page chargée).
--  - live_posts.reply_to : publication citée (même match, commentaire ou photo) ; un sondage
--    ne peut ni répondre ni être cité. Suppression logique : la citation devient « supprimé ».
--  - live_activity_command : `message` et `photo` acceptent `reply_to` (facultatif), vérifié
--    à l'écriture et compris dans l'empreinte de rejeu.
--  - live_activity_page : ajoute `reply_to` {id, sequence, kind, author_name, deleted, body}.
-- Déployer cette migration avant le client.
--
-- ⚠️ `live_activity_command` (depuis 2026102001_live_post_after_finish) et `live_activity_page`
-- (depuis 2026101501_live_post_reactions) sont redéfinies EN ENTIER. Toute autre migration
-- qui les redéfinit doit repartir de cette version.
BEGIN;

ALTER TABLE public.live_posts ADD COLUMN reply_to uuid REFERENCES public.live_posts(id) ON DELETE SET NULL,
 ADD CONSTRAINT live_posts_reply_check CHECK(reply_to IS NULL OR (kind<>'poll' AND reply_to<>id));
CREATE INDEX live_posts_reply_to_idx ON public.live_posts(reply_to) WHERE reply_to IS NOT NULL;

CREATE OR REPLACE FUNCTION public.live_activity_command(p_match uuid,p_club uuid,p_action text,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE m live_matches; p live_posts; request uuid; choices jsonb; content text; name text; image text; parent uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connectez-vous pour participer.' USING ERRCODE='42501'; END IF;
 -- Réaction à un commentaire ou une photo : aucun verrou sur le match, permise après la fin.
 -- Une par compte et par publication ; emoji null = retrait. Rejouable (état cible).
 IF p_action='react' THEN
  SELECT p2.* INTO p FROM live_posts p2 JOIN live_matches lm ON lm.id=p2.match_id JOIN clubs c ON c.id=lm.club_id
  WHERE p2.id=(p_data->>'id')::uuid AND p2.match_id=p_match AND lm.club_id=p_club AND c.status='active'
   AND p2.deleted_at IS NULL AND p2.kind IN ('message','photo') FOR UPDATE OF p2;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication indisponible.'; END IF;
  IF p_data->>'emoji' IS NULL THEN DELETE FROM live_post_reactions WHERE post_id=p.id AND user_id=auth.uid();
  ELSIF NOT live_is_emoji(p_data->>'emoji') THEN RAISE EXCEPTION 'Réaction invalide.';
  ELSE
   INSERT INTO live_post_reactions(post_id,user_id,emoji) VALUES(p.id,auth.uid(),p_data->>'emoji')
   ON CONFLICT(post_id,user_id) DO UPDATE SET emoji=excluded.emoji,created_at=clock_timestamp()
   WHERE live_post_reactions.emoji<>excluded.emoji;
  END IF;
  -- Diffuse le changement aux autres lecteurs via le temps réel de live_posts.
  UPDATE live_posts SET updated_at=clock_timestamp() WHERE id=p.id;
  RETURN jsonb_build_object('id',p.id);
 END IF;
 SELECT lm.* INTO m FROM live_matches lm JOIN clubs c ON c.id=lm.club_id
 WHERE lm.id=p_match AND lm.club_id=p_club AND c.status='active' FOR UPDATE OF lm;
 IF NOT FOUND THEN RAISE EXCEPTION 'Match introuvable.'; END IF;
 IF p_action IN ('message','poll','photo','close','delete') AND NOT live_can_animate(p_club) THEN
  RAISE EXCEPTION 'Seuls les membres de ce club peuvent animer le live.' USING ERRCODE='42501'; END IF;
 -- Commentaire ou photo : aussi après la fin du match ; le reste exige un match en cours.
 IF p_action<>'delete' AND m.status<>'live' AND NOT (p_action IN ('message','photo') AND m.status='finished')
  THEN RAISE EXCEPTION 'Ce match n’est pas en cours.'; END IF;
 IF p_action IN ('message','poll','photo') THEN
  request:=(p_data->>'id')::uuid; choices:=coalesce(p_data->'options','[]'::jsonb);
  content:=CASE WHEN p_action='photo' THEN btrim(coalesce(p_data->>'body','')) ELSE btrim(p_data->>'body') END;
  IF request IS NULL OR content IS NULL OR char_length(content) NOT BETWEEN (CASE WHEN p_action='photo' THEN 0 ELSE 1 END) AND (CASE WHEN p_action='poll' THEN 140 ELSE 280 END) THEN RAISE EXCEPTION 'Texte invalide.'; END IF;
  IF p_action='poll' THEN
   IF jsonb_typeof(choices)<>'array' OR jsonb_array_length(choices) NOT BETWEEN 2 AND 4 THEN RAISE EXCEPTION 'Choisissez 2 à 4 réponses.'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_array_elements(choices) o WHERE jsonb_typeof(o)<>'string' OR char_length(btrim(o#>>'{}')) NOT BETWEEN 1 AND 60)
    OR (SELECT count(DISTINCT lower(btrim(o#>>'{}'))) FROM jsonb_array_elements(choices) o)<>jsonb_array_length(choices)
    THEN RAISE EXCEPTION 'Les réponses doivent être distinctes et non vides.'; END IF;
   SELECT jsonb_agg(btrim(o#>>'{}')) INTO choices FROM jsonb_array_elements(choices) o;
  ELSE choices:='[]'::jsonb; END IF;
  -- Réponse (commentaire ou photo) : cite un commentaire ou une photo visible du même match.
  parent:=nullif(p_data->>'reply_to','')::uuid;
  IF p_action='photo' THEN image:=p_club::text||'/'||p_match::text||'/'||request::text||'.jpg'; END IF;
  SELECT * INTO p FROM live_posts WHERE id=request;
  IF FOUND THEN
   IF p.author_id IS DISTINCT FROM auth.uid() OR p.match_id<>p_match OR p.kind<>p_action OR p.body<>content OR p.options<>choices OR p.reply_to IS DISTINCT FROM parent THEN RAISE EXCEPTION 'Publication déjà utilisée.'; END IF;
   RETURN jsonb_build_object('id',p.id);
  END IF;
  IF parent IS NOT NULL AND (p_action='poll' OR NOT EXISTS(SELECT 1 FROM live_posts q WHERE q.id=parent
   AND q.match_id=p_match AND q.deleted_at IS NULL AND q.kind IN ('message','photo')))
   THEN RAISE EXCEPTION 'Ce commentaire n’est plus disponible.'; END IF;
  IF p_action='photo' AND NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='live-images' AND o.name=image) THEN
   RAISE EXCEPTION 'Photo introuvable, réessayez l’envoi.'; END IF;
  SELECT coalesce(nullif(btrim(concat_ws(' ',prenom,nom)),''),'Membre du club') INTO name FROM profiles WHERE id=auth.uid();
  INSERT INTO live_posts(id,match_id,author_id,author_name,kind,body,options,image_path,reply_to,score)
  VALUES(request,p_match,auth.uid(),coalesce(name,'Membre du club'),p_action,content,choices,image,parent,
   jsonb_build_object('set1_j1',m.set1_j1,'set1_j2',m.set1_j2,'set2_j1',m.set2_j1,'set2_j2',m.set2_j2,
    'set3_j1',m.set3_j1,'set3_j2',m.set3_j2,'set3_format',m.set3_format,
    'set1_tb_j1',m.set1_tb_j1,'set1_tb_j2',m.set1_tb_j2,'set2_tb_j1',m.set2_tb_j1,'set2_tb_j2',m.set2_tb_j2,
    'set3_tb_j1',m.set3_tb_j1,'set3_tb_j2',m.set3_tb_j2));
  RETURN jsonb_build_object('id',request);
 ELSIF p_action IN ('vote','close','delete') THEN
  SELECT * INTO p FROM live_posts WHERE id=(p_data->>'id')::uuid AND match_id=p_match FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication indisponible.'; END IF;
  IF p.deleted_at IS NOT NULL THEN
   IF p_action='delete' THEN RETURN jsonb_build_object('id',p.id); END IF;
   RAISE EXCEPTION 'Publication indisponible.';
  END IF;
  IF p_action='delete' THEN UPDATE live_posts SET deleted_at=clock_timestamp() WHERE id=p.id;
  ELSE
   IF p.kind<>'poll' THEN RAISE EXCEPTION 'Sondage introuvable.'; END IF;
   IF p_action='close' THEN UPDATE live_posts SET closed_at=coalesce(closed_at,clock_timestamp()) WHERE id=p.id;
   ELSE
    IF p.closed_at IS NOT NULL THEN RAISE EXCEPTION 'Ce sondage est clôturé.'; END IF;
    IF (p_data->>'option') IS NULL OR (p_data->>'option')::integer NOT BETWEEN 0 AND jsonb_array_length(p.options)-1 THEN RAISE EXCEPTION 'Réponse invalide.'; END IF;
    INSERT INTO live_votes VALUES(p.id,auth.uid(),(p_data->>'option')::integer)
    ON CONFLICT(post_id,user_id) DO UPDATE SET option_index=excluded.option_index;
    UPDATE live_posts SET updated_at=clock_timestamp() WHERE id=p.id;
   END IF;
  END IF;
  RETURN jsonb_build_object('id',p.id);
 END IF;
 RAISE EXCEPTION 'Action inconnue.';
END $$;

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
   -- Publication citée : aperçu même hors de la page chargée ; retirée → deleted, sans contenu.
   'reply_to',CASE WHEN q.id IS NOT NULL THEN jsonb_build_object('id',q.id,'sequence',q.sequence,
    'kind',q.kind,'author_name',q.author_name,'deleted',q.deleted_at IS NOT NULL,
    'body',CASE WHEN q.deleted_at IS NULL THEN left(q.body,140) END) END,
   'author_name',p.author_name,'created_at',p.created_at,'score',p.score,'options',p.options,
   'closed',p.closed_at IS NOT NULL OR m.status<>'live','my_vote',v.option_index,
   'total',(SELECT count(*) FROM live_votes WHERE post_id=p.id),
   'counts',CASE WHEN v.option_index IS NOT NULL OR p.closed_at IS NOT NULL OR m.status<>'live'
    THEN (SELECT jsonb_agg((SELECT count(*) FROM live_votes vv WHERE vv.post_id=p.id AND vv.option_index=o.i))
          FROM generate_series(0,jsonb_array_length(p.options)-1) o(i)) ELSE NULL END,
   'my_reaction',(SELECT emoji FROM live_post_reactions WHERE post_id=p.id AND user_id=auth.uid()),
   -- Noms des auteurs de réactions réservés aux comptes connectés.
   'reactions',coalesce((SELECT jsonb_agg(jsonb_build_object('emoji',r.emoji,'count',r.n,
     'names',CASE WHEN auth.uid() IS NOT NULL THEN r.names END) ORDER BY r.first)
    FROM (SELECT pr.emoji,count(*) n,min(pr.created_at) first,
      jsonb_agg(coalesce(nullif(btrim(concat_ws(' ',pf.prenom,pf.nom)),''),'Un spectateur') ORDER BY pr.created_at) names
     FROM live_post_reactions pr LEFT JOIN profiles pf ON pf.id=pr.user_id
     WHERE pr.post_id=p.id GROUP BY pr.emoji) r),'[]'::jsonb)) item
  FROM page p JOIN live_matches m ON m.id=p.match_id
  LEFT JOIN live_posts q ON q.id=p.reply_to
  LEFT JOIN live_votes v ON v.post_id=p.id AND v.user_id=auth.uid()
 )
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(item ORDER BY sequence) FROM items),'[]'::jsonb),
  'before',(SELECT min(sequence) FROM page),
  'has_more',EXISTS(SELECT 1 FROM live_posts WHERE match_id=p_match AND deleted_at IS NULL AND sequence<(SELECT min(sequence) FROM page)),
  'can_animate',live_can_animate(p_club)) INTO result;
 RETURN result;
END $$;
COMMIT;
