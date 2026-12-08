-- Publication des interviews par le club (brief interviews v4, addendum D6).
-- Le joueur ne publie plus : il envoie ses réponses (statut `submitted`), et un admin du club publie
-- une rencontre quand il le décide, en choisissant de prévenir ou non les membres.
-- * `submitted` + submitted_at ; interview_answer passe en `submitted` (published_at reste NULL).
-- * interview_admin_pending : interviews envoyées, groupées par rencontre (ou par live).
-- * interview_admin_publish : publie les interviews envoyées d'un groupe ; notification
--   `interview_online` au joueur (préférence interviews), `interview_group` aux membres si demandé
--   (préférence news), une seule par publication.
-- * Retrait, correctifs du club et « Mes interviews » acceptent `submitted`.
-- Les interviews déjà publiées restent publiées. À appliquer avant la PWA et le BO.
BEGIN;

ALTER TABLE public.live_interviews DROP CONSTRAINT live_interviews_status_check;
ALTER TABLE public.live_interviews ADD CONSTRAINT live_interviews_status_check
  CHECK (status IN ('pending','ready','submitted','published','declined','removed'));
ALTER TABLE public.live_interviews ADD COLUMN submitted_at timestamptz;
UPDATE public.live_interviews SET submitted_at=published_at WHERE published_at IS NOT NULL;
CREATE INDEX live_interviews_submitted ON public.live_interviews(club_id,submitted_at DESC) WHERE status='submitted';

ALTER TABLE public.content_push_deliveries DROP CONSTRAINT content_push_deliveries_kind_check;
ALTER TABLE public.content_push_deliveries ADD CONSTRAINT content_push_deliveries_kind_check
  CHECK (kind IN ('actu','event','interview','interview_online','interview_group'));

-- Reprise de 2026120823 : envoi au club au lieu de la publication.
CREATE OR REPLACE FUNCTION public.interview_answer(p_id uuid,p_answers jsonb,p_version text DEFAULT 'original') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; cleaned jsonb;
BEGIN
  i:=interview_ready_for_caller(p_id);
  cleaned:=interview_clean_answers(i.questions,p_answers);
  IF p_version IS DISTINCT FROM 'original' AND p_version IS DISTINCT FROM 'corrected' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  IF p_version='corrected' AND (i.answers_corrected IS NULL OR cleaned IS DISTINCT FROM i.answers) THEN
    RAISE EXCEPTION 'La version corrigée ne correspond plus à tes réponses. Recharge la page.' USING ERRCODE='22023';
  END IF;
  UPDATE live_interviews SET answers=cleaned,
    answers_published=CASE WHEN p_version='corrected' THEN i.answers_corrected ELSE cleaned END,
    published_version=p_version,status='submitted',submitted_at=now()
  WHERE id=p_id;
  RETURN jsonb_build_object('status','submitted');
END $$;

-- Reprise de 2026112010 : une interview envoyée au club peut aussi être retirée.
CREATE OR REPLACE FUNCTION public.interview_delete(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR i.status NOT IN ('submitted','published') THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF NOT (i.member_id=auth.uid() OR is_super_admin() OR EXISTS(SELECT 1 FROM club_members
      WHERE club_id=i.club_id AND user_id=auth.uid() AND role='admin')) THEN
    RAISE EXCEPTION 'Seuls le joueur et les administrateurs du club peuvent retirer cette interview.' USING ERRCODE='42501';
  END IF;
  UPDATE live_interviews SET status='removed' WHERE id=p_id;
END $$;

-- Reprise de 2026120101 : les interviews envoyées au club comptent parmi les 5 dernières.
CREATE OR REPLACE FUNCTION public.interview_my_list(p_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(t.item ORDER BY t.rank,t.at DESC),'[]'::jsonb) FROM (
   SELECT live_interview_summary(i)||jsonb_build_object('published_at',i.published_at,'submitted_at',i.submitted_at) item,
     CASE WHEN i.status IN ('submitted','published') THEN 1 ELSE 0 END rank,
     coalesce(i.published_at,i.submitted_at,i.created_at) at
   FROM live_interviews i JOIN clubs c ON c.id=i.club_id AND c.status='active'
   WHERE i.club_id=p_club AND i.member_id=auth.uid()
     AND ((i.status IN ('pending','ready') AND i.expires_at>now())
       OR i.id IN (SELECT p.id FROM live_interviews p WHERE p.club_id=p_club AND p.member_id=auth.uid()
         AND p.status IN ('submitted','published') ORDER BY coalesce(p.published_at,p.submitted_at) DESC LIMIT 5))
 ) t
$$;

-- Reprise de 2026120823 : statut et date d'envoi s'ajoutent.
CREATE OR REPLACE FUNCTION public.interview_admin_item(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT interview_line(i)||jsonb_build_object(
   'id',i.id,
   'status',i.status,
   'submitted_at',i.submitted_at,
   'context',interview_group_context(m,i.club_id),
   'published_version',i.published_version,
   'edited_at',i.answers_edited_at,
   'edited_by_name',(SELECT nullif(btrim(coalesce(p.prenom,'')||' '||coalesce(p.nom,'')),'') FROM profiles p WHERE p.id=i.answers_edited_by),
   'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('question_id',x->>'question_id','question',x->>'question',
       'answer',x->>'answer','player_answer',o.texte,'edited',o.texte IS DISTINCT FROM x->>'answer') ORDER BY n),'[]'::jsonb)
     FROM jsonb_array_elements(live_interview_items(i)) WITH ORDINALITY t(x,n)
     LEFT JOIN LATERAL (SELECT a->>'texte' texte
       FROM jsonb_array_elements(CASE WHEN i.published_version='corrected' THEN i.answers_corrected ELSE i.answers END) a
       WHERE a->>'question_id'=x->>'question_id' LIMIT 1) o ON true))
 FROM live_matches m WHERE m.id=i.live_match_id
$$;

-- Reprise de 2026120822 : une interview envoyée se corrige aussi avant publication.
CREATE OR REPLACE FUNCTION public.interview_admin_update_answer(p_id uuid,p_question_id text,p_texte text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; t text:=btrim(coalesce(p_texte,''));
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR i.status NOT IN ('submitted','published') THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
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

-- Interviews envoyées au club, par rencontre (ou par live hors rencontre), la plus récente d'abord.
-- `key` : identifiant du groupe à passer à interview_admin_publish.
CREATE FUNCTION public.interview_admin_pending(p_club uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF NOT interview_club_admin(p_club) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs du club.' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(g.item ORDER BY g.at DESC,g.key DESC),'[]'::jsonb) INTO result FROM (
    SELECT x.gk key,max((x.i).submitted_at) at,
      jsonb_build_object('key',x.gk,
        'context',interview_group_context((array_agg(x.m ORDER BY (x.i).submitted_at DESC))[1],p_club),
        'published_count',(SELECT count(*) FROM live_interviews o JOIN live_matches om ON om.id=o.live_match_id
          WHERE o.club_id=p_club AND o.status='published' AND coalesce(om.team_rencontre_id,om.id)=x.gk),
        'interviews',jsonb_agg(interview_admin_item(x.i) ORDER BY (x.i).submitted_at,(x.i).id)) item
    FROM (SELECT i,m,coalesce(m.team_rencontre_id,m.id) gk
      FROM live_interviews i JOIN live_matches m ON m.id=i.live_match_id
      WHERE i.club_id=p_club AND i.status='submitted') x
    GROUP BY x.gk) g;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.interview_admin_pending(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_admin_pending(uuid) TO authenticated;

-- Prénoms en français : « Lucas », « Lucas et David », « Lucas, David et Léa ».
CREATE FUNCTION public.interview_names(p_names text[]) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN cardinality(p_names)<=1 THEN p_names[1]
   ELSE array_to_string(p_names[1:cardinality(p_names)-1],', ')||' et '||p_names[cardinality(p_names)] END
$$;
REVOKE ALL ON FUNCTION public.interview_names(text[]) FROM PUBLIC,anon,authenticated;

-- Publication par le club des interviews envoyées d'un groupe. Le joueur est toujours prévenu ;
-- les membres du club (sauf l'admin et les joueurs publiés) seulement si p_notify.
CREATE FUNCTION public.interview_admin_publish(p_club uuid,p_group uuid,p_notify boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; members uuid[]; names text[]; first_id uuid; m live_matches; ctx jsonb; body text;
  n_players integer:=0; n_members integer:=0;
BEGIN
  IF NOT interview_club_admin(p_club) THEN
    RAISE EXCEPTION 'Seuls les administrateurs du club peuvent publier une interview.' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM clubs WHERE id=p_club AND status='active') THEN
    RAISE EXCEPTION 'Club inactif.' USING ERRCODE='P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('interview-publish:'||p_club||':'||p_group,0));
  SELECT array_agg(i.id ORDER BY i.submitted_at,i.id),array_agg(i.member_id ORDER BY i.submitted_at,i.id),
      array_agg(coalesce(nullif(btrim(p.prenom),''),'Un joueur') ORDER BY i.submitted_at,i.id)
    INTO ids,members,names
    FROM live_interviews i JOIN live_matches lm ON lm.id=i.live_match_id
    LEFT JOIN profiles p ON p.id=i.member_id
    WHERE i.club_id=p_club AND i.status='submitted' AND coalesce(lm.team_rencontre_id,lm.id)=p_group;
  IF ids IS NULL THEN
    RAISE EXCEPTION 'Aucune interview à publier pour cette rencontre.' USING ERRCODE='P0002';
  END IF;
  first_id:=ids[1];
  UPDATE live_interviews SET status='published',published_at=now() WHERE id=ANY(ids);

  -- Chaque joueur publié : « Ton interview est en ligne ».
  INSERT INTO content_push_deliveries(kind,content_id,subscription_id,title,body,url)
    SELECT 'interview_online',i.id,s.id,'🎙️ Ton interview est en ligne',
      left('Le club a publié ton interview après ton match contre '
        ||live_interview_side_label(lm,CASE WHEN live_interview_team(i.side)='j1' THEN 'j2' ELSE 'j1' END),150),
      '/interviews/'||i.id
    FROM live_interviews i JOIN live_matches lm ON lm.id=i.live_match_id
    JOIN course_push_subscriptions s ON s.club_id=p_club AND s.user_id=i.member_id AND s.notify_interviews
    WHERE i.id=ANY(ids)
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_players=ROW_COUNT;

  IF p_notify THEN
    SELECT * INTO m FROM live_matches WHERE id=(SELECT live_match_id FROM live_interviews WHERE id=first_id);
    ctx:=interview_group_context(m,p_club);
    body:=interview_names(names)||CASE WHEN cardinality(names)>1 THEN ' racontent ' ELSE ' raconte ' END
      ||CASE WHEN ctx->>'kind'='rencontre' THEN 'la rencontre'
          ||coalesce(' de l’équipe '||(ctx->>'equipe'),'')||coalesce(' contre '||(ctx->>'club_adverse'),'')
        WHEN cardinality(names)>1 THEN 'leur match' ELSE 'son match' END;
    INSERT INTO content_push_deliveries(kind,content_id,subscription_id,title,body,url)
      SELECT 'interview_group',first_id,s.id,'🎙️ Zone mixte',left(body,150),'/interviews/'||first_id
      FROM course_push_subscriptions s
      JOIN club_members cm ON cm.club_id=s.club_id AND cm.user_id=s.user_id
      WHERE s.club_id=p_club AND s.notify_news AND s.user_id<>auth.uid() AND NOT s.user_id=ANY(members)
      ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n_members=ROW_COUNT;
  END IF;
  IF n_players+n_members>0 THEN PERFORM live_push_kick(); END IF;
  RETURN jsonb_build_object('published',cardinality(ids),'notified',n_members);
END $$;
REVOKE ALL ON FUNCTION public.interview_admin_publish(uuid,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_admin_publish(uuid,uuid,boolean) TO authenticated;

COMMIT;
