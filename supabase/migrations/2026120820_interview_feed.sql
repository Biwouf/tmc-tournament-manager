-- Interviews d'après-match dans le fil des actus (brief BRIEF-INTERVIEWS v4, commit 1 ; 07/12/2026).
-- * live_interviews.answers_published : le texte lu par toutes les lectures publiques. Rempli par
--   interview_answer ; rattrapé ici depuis answers. answers (texte saisi par le joueur) n'est plus lu
--   que par le joueur lui-même (interview_get) et par la génération des questions.
-- * Joueurs mineurs (is_minor : 18 ans ou moins dans l'année, ou année inconnue) : interviews
--   réservées aux membres connectés du club, au joueur et aux super-admins
--   (interview_visible_to_caller), dans le fil, la page et la zone mixte du live.
-- * club_feed : actus publiées + groupes d'interviews par rencontre (ou par live hors rencontre),
--   pagination par curseur (at, key). Lecture publique.
-- * interview_public_get : page de lecture d'une interview publiée. Lecture publique.
-- * live_match_interviews : même filtre mineurs, texte publié, members_only.
-- À appliquer avant la PWA. Aucune donnée supprimée.
BEGIN;

ALTER TABLE public.live_interviews ADD COLUMN answers_published jsonb;
UPDATE public.live_interviews SET answers_published=answers WHERE status IN ('published','removed');
CREATE INDEX live_interviews_feed ON public.live_interviews(club_id,status,published_at DESC);

-- Reprise de 2026112010 : seule la copie dans answers_published s'ajoute.
CREATE OR REPLACE FUNCTION public.interview_answer(p_id uuid,p_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; cleaned jsonb;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF i.member_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Cette interview ne t''est pas destinée.' USING ERRCODE='42501';
  END IF;
  IF i.status<>'ready' OR i.expires_at<=now() THEN
    RAISE EXCEPTION 'Cette interview n''est plus disponible.' USING ERRCODE='P0002';
  END IF;
  IF jsonb_typeof(p_answers)<>'array' THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('question_id',q->>'id',
      'texte',coalesce(left(btrim((SELECT a->>'texte' FROM jsonb_array_elements(p_answers) a
        WHERE a->>'question_id'=q->>'id' LIMIT 1)),1000),'')) ORDER BY n),'[]'::jsonb)
    INTO cleaned FROM jsonb_array_elements(i.questions) WITH ORDINALITY x(q,n);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(cleaned) a WHERE a->>'texte'<>'') THEN
    RAISE EXCEPTION 'Réponds au moins à une question.' USING ERRCODE='22023';
  END IF;
  UPDATE live_interviews SET answers=cleaned,answers_published=cleaned,status='published',published_at=now() WHERE id=p_id;
  RETURN jsonb_build_object('status','published');
END $$;

-- Qui lit une interview publiée : tout le monde si le joueur est majeur ; sinon un membre
-- connecté du club (club actif), le joueur lui-même ou un super-admin.
CREATE FUNCTION public.interview_visible_to_caller(p_club uuid,p_member uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT NOT is_minor(p_member) OR (auth.uid() IS NOT NULL AND (
   p_member=auth.uid() OR is_super_admin() OR EXISTS(
     SELECT 1 FROM club_members cm JOIN clubs c ON c.id=cm.club_id AND c.status='active'
     WHERE cm.club_id=p_club AND cm.user_id=auth.uid())))
$$;
REVOKE ALL ON FUNCTION public.interview_visible_to_caller(uuid,uuid) FROM PUBLIC,anon,authenticated;

-- Paires publiées, dans l'ordre des questions, sans les questions passées.
CREATE FUNCTION public.live_interview_items(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('question_id',q->>'id','question',q->>'texte','answer',a->>'texte') ORDER BY n),'[]'::jsonb)
 FROM jsonb_array_elements(i.questions) WITH ORDINALITY x(q,n)
 JOIN jsonb_array_elements(coalesce(i.answers_published,'[]'::jsonb)) a ON a->>'question_id'=q->>'id' AND a->>'texte'<>''
$$;
REVOKE ALL ON FUNCTION public.live_interview_items(live_interviews) FROM PUBLIC,anon,authenticated;

-- Titre-citation de la page (et du partage) : la réponse de 40 à 160 caractères la plus proche
-- de 110 (à égalité, la première) ; sinon la première phrase de la première réponse, coupée au
-- dernier mot avant 160 caractères avec « … ».
CREATE FUNCTION public.interview_title_quote(p_items jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(
  (SELECT x->>'answer' FROM jsonb_array_elements(p_items) WITH ORDINALITY t(x,n)
    WHERE char_length(x->>'answer') BETWEEN 40 AND 160
    ORDER BY abs(char_length(x->>'answer')-110),n LIMIT 1),
  (SELECT CASE WHEN char_length(s)<=160 THEN s
     ELSE coalesce(nullif(regexp_replace(left(s,159),'\s+\S*$',''),''),left(s,159))||'…' END
   FROM (SELECT btrim(split_part(coalesce(substring(a FROM '^(.*?[.!?…])(\s|$)'),a),E'\n',1)) s
         FROM (SELECT btrim(p_items->0->>'answer') a) f WHERE a IS NOT NULL AND a<>'') g))
$$;
REVOKE ALL ON FUNCTION public.interview_title_quote(jsonb) FROM PUBLIC,anon,authenticated;

-- Ligne joueur (carte Zone mixte, « Aussi dans cette rencontre ») : résultat du point de vue du
-- joueur, citation = la plus longue réponse publiée. member_id seulement pour un connecté (photo) ;
-- avatar_path seulement si la photo lui est lisible (avatar_readable) ; tone pour les initiales.
CREATE FUNCTION public.interview_line(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (live_interview_summary(i)-ARRAY['id','club_id','status','expires_at'])||jsonb_build_object(
   'interview_id',i.id,'published_at',i.published_at,
   'player',btrim(coalesce(p.prenom,'')||' '||coalesce(p.nom,'')),
   'member_id',CASE WHEN auth.uid() IS NOT NULL THEN i.member_id END,
   'tone',initials_tone(i.member_id),
   'avatar_path',CASE WHEN d.avatar_path IS NOT NULL AND avatar_readable(i.member_id) THEN d.avatar_path END,
   'members_only',is_minor(i.member_id),
   'match_type',m.match_type,
   'quote',(SELECT x->>'answer' FROM jsonb_array_elements(live_interview_items(i)) WITH ORDINALITY t(x,n)
     ORDER BY char_length(x->>'answer') DESC,n LIMIT 1))
 FROM live_matches m
 LEFT JOIN profiles p ON p.id=i.member_id
 LEFT JOIN profile_details d ON d.user_id=i.member_id
 WHERE m.id=i.live_match_id
$$;
REVOKE ALL ON FUNCTION public.interview_line(live_interviews) FROM PUBLIC,anon,authenticated;

-- Contexte d'un groupe : la rencontre par équipes, ou le live lui-même (événement, date).
CREATE FUNCTION public.interview_group_context(m live_matches,p_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT coalesce(
  (SELECT jsonb_build_object('kind','rencontre','rencontre_id',r.id,'equipe',q.numero,
     'club_adverse',r.club_adverse,'competition',c.nom,'date',r.date_heure)
   FROM team_rencontres r
   LEFT JOIN team_etapes e ON e.id=r.etape_id LEFT JOIN team_equipes q ON q.id=e.equipe_id
   LEFT JOIN team_competitions c ON c.id=q.competition_id
   WHERE r.id=m.team_rencontre_id AND r.club_id=p_club),
  jsonb_build_object('kind','live','live_match_id',m.id,'match_date',m.match_date,
    'event',(SELECT ev.titre FROM events ev WHERE ev.id=m.event_id)))
$$;
REVOKE ALL ON FUNCTION public.interview_group_context(live_matches,uuid) FROM PUBLIC,anon,authenticated;

-- Fil des actus : actus publiées et groupes d'interviews visibles par l'appelant, du plus récent
-- au plus ancien. Un groupe est daté de sa dernière publication (il remonte quand un coéquipier
-- répond). Curseur : (p_before, p_before_key) = (at, key) du dernier élément reçu.
CREATE FUNCTION public.club_feed(p_club uuid,p_type text DEFAULT 'all',p_before timestamptz DEFAULT NULL,
  p_before_key text DEFAULT NULL,p_limit integer DEFAULT 10) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
  IF p_type IS NULL OR p_type NOT IN ('all','actus','interviews') THEN
    RAISE EXCEPTION 'Type de contenu inconnu.' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM clubs WHERE id=p_club AND status='active') THEN
    RETURN jsonb_build_object('items','[]'::jsonb,'has_actus',false,'has_interviews',false);
  END IF;

  WITH vis AS (
    SELECT i,m,i.published_at,coalesce(m.team_rencontre_id,m.id) gkey
    FROM live_interviews i JOIN live_matches m ON m.id=i.live_match_id
    WHERE i.club_id=p_club AND i.status='published' AND interview_visible_to_caller(i.club_id,i.member_id)
  ), groups AS (
    SELECT 'g:'||gkey key,max(published_at) at,
      jsonb_build_object('kind','interviews','key','g:'||gkey,'at',max(published_at),
        'context',interview_group_context((array_agg(m ORDER BY published_at DESC))[1],p_club),
        'count',count(*),
        'players',jsonb_agg(interview_line(i) ORDER BY published_at,(i).id)) item
    FROM vis GROUP BY gkey
  ), feed AS (
    SELECT 'a:'||a.id key,coalesce(a.published_at,a.created_at) at,
      jsonb_build_object('kind','actu','key','a:'||a.id,'at',coalesce(a.published_at,a.created_at),'actu',to_jsonb(a)) item
    FROM actus a WHERE a.club_id=p_club AND a.published AND p_type IN ('all','actus')
    UNION ALL
    SELECT key,at,item FROM groups WHERE p_type IN ('all','interviews')
  ), page AS (
    SELECT key,at,item FROM feed
    WHERE p_before IS NULL OR at<p_before OR (at=p_before AND key<p_before_key)
    ORDER BY at DESC,key DESC
    LIMIT least(greatest(coalesce(p_limit,10),1),50)
  )
  SELECT jsonb_build_object(
    'items',coalesce((SELECT jsonb_agg(item ORDER BY at DESC,key DESC) FROM page),'[]'::jsonb),
    'has_actus',EXISTS(SELECT 1 FROM actus a WHERE a.club_id=p_club AND a.published),
    'has_interviews',EXISTS(SELECT 1 FROM vis))
  INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.club_feed(uuid,text,timestamptz,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_feed(uuid,text,timestamptz,text,integer) TO anon,authenticated;

-- Page de lecture /interviews/:id. Interview non publiée, retirée ou club inactif : null.
-- Réservée (joueur mineur) et appelant non autorisé : { restricted: true }, sans autre donnée.
CREATE FUNCTION public.interview_public_get(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; m live_matches; items jsonb; others jsonb;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id;
  IF NOT FOUND OR i.status<>'published'
     OR NOT EXISTS(SELECT 1 FROM clubs WHERE id=i.club_id AND status='active') THEN
    RETURN NULL;
  END IF;
  IF NOT interview_visible_to_caller(i.club_id,i.member_id) THEN
    RETURN jsonb_build_object('restricted',true);
  END IF;
  SELECT * INTO m FROM live_matches WHERE id=i.live_match_id;
  items:=live_interview_items(i);
  SELECT coalesce(jsonb_agg(interview_line(o) ORDER BY o.published_at,o.id),'[]'::jsonb) INTO others
  FROM live_interviews o JOIN live_matches om ON om.id=o.live_match_id
  WHERE o.club_id=i.club_id AND o.status='published' AND o.id<>i.id
    AND coalesce(om.team_rencontre_id,om.id)=coalesce(m.team_rencontre_id,m.id)
    AND interview_visible_to_caller(o.club_id,o.member_id);
  RETURN interview_line(i)||jsonb_build_object(
    'id',i.id,'club_id',i.club_id,'items',items,'title_quote',interview_title_quote(items),
    'match',live_interview_past(m,i.side)||jsonb_build_object('live_match_id',m.id,
      'started_at',m.started_at,'finished_at',m.finished_at),
    'context',interview_group_context(m,i.club_id),
    'others',others,
    'can_delete',auth.uid() IS NOT NULL AND (i.member_id=auth.uid() OR is_super_admin() OR EXISTS(
      SELECT 1 FROM club_members WHERE club_id=i.club_id AND user_id=auth.uid() AND role='admin')));
END $$;
REVOKE ALL ON FUNCTION public.interview_public_get(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.interview_public_get(uuid) TO anon,authenticated;

-- Reprise de 2026112010 : texte publié, filtre mineurs, members_only. Même forme sinon.
CREATE OR REPLACE FUNCTION public.live_match_interviews(p_match uuid,p_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',i.id,'side',i.side,'published_at',i.published_at,
   'player',btrim(p.prenom||' '||p.nom),
   'members_only',is_minor(i.member_id),
   'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('question',x->>'question','answer',x->>'answer') ORDER BY n),'[]'::jsonb)
     FROM jsonb_array_elements(live_interview_items(i)) WITH ORDINALITY t(x,n)),
   'can_delete',auth.uid() IS NOT NULL AND (i.member_id=auth.uid() OR is_super_admin() OR EXISTS(
     SELECT 1 FROM club_members WHERE club_id=i.club_id AND user_id=auth.uid() AND role='admin')))
   ORDER BY i.side),'[]'::jsonb)
 FROM live_interviews i
 JOIN clubs c ON c.id=i.club_id AND c.status='active'
 JOIN profiles p ON p.id=i.member_id
 WHERE i.live_match_id=p_match AND i.club_id=p_club AND i.status='published'
   AND interview_visible_to_caller(i.club_id,i.member_id)
$$;

COMMIT;
