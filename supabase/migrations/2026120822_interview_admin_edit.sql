-- Correctifs du club sur les interviews publiées, depuis le BO (brief BRIEF-INTERVIEWS v4, D5, §4.8 ;
-- 08/12/2026). Admin du club ou super-admin (même règle que interview_delete).
-- * answers_edited_at / answers_edited_by : trace interne de la dernière correction. Ni mention
--   publique, ni notification ; published_at ne bouge pas (la carte du fil ne remonte pas).
-- * interview_admin_list : interviews publiées du club (mineurs compris), plus récentes d'abord,
--   avec le texte publié et le texte du joueur de chaque réponse.
-- * interview_admin_update_answer : corrige le texte publié d'une réponse (answers_published) ;
--   answers (texte du joueur) n'est jamais touché.
BEGIN;

ALTER TABLE public.live_interviews
  ADD COLUMN answers_edited_at timestamptz,
  ADD COLUMN answers_edited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE FUNCTION public.interview_club_admin(p_club uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT auth.uid() IS NOT NULL AND (is_super_admin() OR EXISTS(
   SELECT 1 FROM club_members WHERE club_id=p_club AND user_id=auth.uid() AND role='admin'))
$$;
REVOKE ALL ON FUNCTION public.interview_club_admin(uuid) FROM PUBLIC,anon,authenticated;

-- Une interview vue par le BO : ligne joueur, contexte, paires avec le texte publié (answer) et
-- celui que le joueur a publié (player_answer), trace de la dernière correction.
CREATE FUNCTION public.interview_admin_item(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT interview_line(i)||jsonb_build_object(
   'id',i.id,
   'context',interview_group_context(m,i.club_id),
   'edited_at',i.answers_edited_at,
   'edited_by_name',(SELECT nullif(btrim(coalesce(p.prenom,'')||' '||coalesce(p.nom,'')),'') FROM profiles p WHERE p.id=i.answers_edited_by),
   'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('question_id',x->>'question_id','question',x->>'question',
       'answer',x->>'answer','player_answer',o.texte,'edited',o.texte IS DISTINCT FROM x->>'answer') ORDER BY n),'[]'::jsonb)
     FROM jsonb_array_elements(live_interview_items(i)) WITH ORDINALITY t(x,n)
     LEFT JOIN LATERAL (SELECT a->>'texte' texte FROM jsonb_array_elements(i.answers) a
       WHERE a->>'question_id'=x->>'question_id' LIMIT 1) o ON true))
 FROM live_matches m WHERE m.id=i.live_match_id
$$;
REVOKE ALL ON FUNCTION public.interview_admin_item(live_interviews) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.interview_admin_list(p_club uuid,p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF NOT interview_club_admin(p_club) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs du club.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(interview_admin_item(x) ORDER BY x.published_at DESC,x.id DESC),'[]'::jsonb) INTO result
  FROM (SELECT * FROM live_interviews i
    WHERE i.club_id=p_club AND i.status='published'
      AND (p_before IS NULL OR i.published_at<p_before OR (i.published_at=p_before AND i.id<p_before_id))
    ORDER BY i.published_at DESC,i.id DESC
    LIMIT least(greatest(coalesce(p_limit,20),1),50)) x;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.interview_admin_list(uuid,timestamptz,uuid,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_admin_list(uuid,timestamptz,uuid,integer) TO authenticated;

-- Renvoie l'interview à jour (même forme qu'un élément de interview_admin_list).
CREATE FUNCTION public.interview_admin_update_answer(p_id uuid,p_question_id text,p_texte text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; t text:=btrim(coalesce(p_texte,''));
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR i.status<>'published' THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF NOT interview_club_admin(i.club_id) THEN
    RAISE EXCEPTION 'Seuls les administrateurs du club peuvent corriger une interview.' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(live_interview_items(i)) x WHERE x->>'question_id'=p_question_id) THEN
    RAISE EXCEPTION 'Réponse introuvable.' USING ERRCODE='P0002';
  END IF;
  IF t='' THEN
    RAISE EXCEPTION 'La réponse ne peut pas être vide. Pour retirer l''interview, passe par l''app.' USING ERRCODE='22023';
  END IF;
  IF char_length(t)>1000 THEN
    RAISE EXCEPTION 'La réponse ne peut pas dépasser 1 000 caractères.' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(i.answers_published) a WHERE a->>'question_id'=p_question_id AND a->>'texte'=t) THEN
    RETURN interview_admin_item(i);
  END IF;
  UPDATE live_interviews SET
    answers_published=(SELECT jsonb_agg(CASE WHEN a->>'question_id'=p_question_id THEN jsonb_set(a,'{texte}',to_jsonb(t)) ELSE a END ORDER BY n)
      FROM jsonb_array_elements(i.answers_published) WITH ORDINALITY x(a,n)),
    answers_edited_at=now(),answers_edited_by=auth.uid()
  WHERE id=p_id RETURNING * INTO i;
  RETURN interview_admin_item(i);
END $$;
REVOKE ALL ON FUNCTION public.interview_admin_update_answer(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_admin_update_answer(uuid,text,text) TO authenticated;

COMMIT;
