-- Correction orthographique proposée au joueur avant la publication (brief interviews v4, D1, §4.5).
-- * answers_corrected : proposition de l'IA, même forme que answers ; NULL si aucune.
-- * published_version : 'original' ou 'corrected', la version choisie par le joueur.
-- * correct_attempts : appels à l'IA pour cette interview (3 au plus, puis publication directe).
-- * interview_correct_begin (joueur, via generate-interview) enregistre ses réponses sans rien publier
--   et dit s'il faut appeler l'IA ; interview_correct_save (service_role) enregistre la proposition.
-- * interview_answer reçoit p_version et copie la version choisie dans answers_published.
-- * interview_get renvoie la proposition en attente : le joueur retrouve l'étape de relecture.
-- * interview_admin_item : le « texte du joueur » est la version qu'il a publiée.
-- Rien n'est publié sans choix du joueur ; à l'expiration, l'interview n'est pas publiée.
BEGIN;

ALTER TABLE public.live_interviews
  ADD COLUMN answers_corrected jsonb,
  ADD COLUMN published_version text NOT NULL DEFAULT 'original' CHECK (published_version IN ('original','corrected')),
  ADD COLUMN correct_attempts integer NOT NULL DEFAULT 0;

-- Réponses nettoyées dans l'ordre des questions (même règle que interview_answer depuis 2026112010).
CREATE FUNCTION public.interview_clean_answers(p_questions jsonb,p_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE cleaned jsonb;
BEGIN
  IF jsonb_typeof(p_answers) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('question_id',q->>'id',
      'texte',coalesce(left(btrim((SELECT a->>'texte' FROM jsonb_array_elements(p_answers) a
        WHERE a->>'question_id'=q->>'id' LIMIT 1)),1000),'')) ORDER BY n),'[]'::jsonb)
    INTO cleaned FROM jsonb_array_elements(p_questions) WITH ORDINALITY x(q,n);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(cleaned) a WHERE a->>'texte'<>'') THEN
    RAISE EXCEPTION 'Réponds au moins à une question.' USING ERRCODE='22023';
  END IF;
  RETURN cleaned;
END $$;
REVOKE ALL ON FUNCTION public.interview_clean_answers(jsonb,jsonb) FROM PUBLIC,anon,authenticated;

-- Interview du joueur appelant, en attente de réponse. Verrouillée pour la suite de la transaction.
CREATE FUNCTION public.interview_ready_for_caller(p_id uuid) RETURNS live_interviews
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF i.member_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Cette interview ne t''est pas destinée.' USING ERRCODE='42501';
  END IF;
  IF i.status<>'ready' OR i.expires_at<=now() THEN
    RAISE EXCEPTION 'Cette interview n''est plus disponible.' USING ERRCODE='P0002';
  END IF;
  RETURN i;
END $$;
REVOKE ALL ON FUNCTION public.interview_ready_for_caller(uuid) FROM PUBLIC,anon,authenticated;

-- Début de relecture (generate-interview, jeton du joueur). Renvoie :
--   proposed : proposition déjà enregistrée pour ces mêmes réponses (pas de nouvel appel) ;
--   none     : pas de correction à proposer (déjà cherchée, ou plafond atteint) ;
--   correct  : appeler l'IA sur `answers`.
CREATE FUNCTION public.interview_correct_begin(p_id uuid,p_answers jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; cleaned jsonb;
BEGIN
  i:=interview_ready_for_caller(p_id);
  cleaned:=interview_clean_answers(i.questions,p_answers);
  IF cleaned=i.answers AND i.correct_attempts>0 THEN
    RETURN jsonb_build_object('status',CASE WHEN i.answers_corrected IS NULL THEN 'none' ELSE 'proposed' END,
      'answers',cleaned,'corrected',i.answers_corrected);
  END IF;
  IF i.correct_attempts>=3 THEN
    UPDATE live_interviews SET answers=cleaned,answers_corrected=NULL WHERE id=p_id;
    RETURN jsonb_build_object('status','none','answers',cleaned);
  END IF;
  UPDATE live_interviews SET answers=cleaned,answers_corrected=NULL,correct_attempts=correct_attempts+1 WHERE id=p_id;
  RETURN jsonb_build_object('status','correct','answers',cleaned);
END $$;
REVOKE ALL ON FUNCTION public.interview_correct_begin(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_correct_begin(uuid,jsonb) TO authenticated;

-- Proposition acceptée par les garde-fous de generate-interview (service_role). Une réponse absente
-- de p_corrected garde le texte du joueur. Aucune différence : rien n'est enregistré.
CREATE FUNCTION public.interview_correct_save(p_id uuid,p_member uuid,p_corrected jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; merged jsonb;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR i.member_id IS DISTINCT FROM p_member OR i.status<>'ready' OR i.expires_at<=now() THEN
    RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002';
  END IF;
  IF jsonb_typeof(p_corrected) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT jsonb_agg(jsonb_build_object('question_id',a->>'question_id','texte',
      CASE WHEN a->>'texte'='' THEN '' ELSE coalesce(nullif(left(btrim((SELECT c->>'texte' FROM jsonb_array_elements(p_corrected) c
        WHERE c->>'question_id'=a->>'question_id' LIMIT 1)),1000),''),a->>'texte') END) ORDER BY n)
    INTO merged FROM jsonb_array_elements(i.answers) WITH ORDINALITY x(a,n);
  IF merged=i.answers THEN merged:=NULL; END IF;
  UPDATE live_interviews SET answers_corrected=merged WHERE id=p_id;
  RETURN merged;
END $$;
REVOKE ALL ON FUNCTION public.interview_correct_save(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.interview_correct_save(uuid,uuid,jsonb) TO service_role;

-- Publication. 'corrected' publie la proposition enregistrée pour ces mêmes réponses.
DROP FUNCTION public.interview_answer(uuid,jsonb);
CREATE FUNCTION public.interview_answer(p_id uuid,p_answers jsonb,p_version text DEFAULT 'original') RETURNS jsonb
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
    published_version=p_version,status='published',published_at=now()
  WHERE id=p_id;
  RETURN jsonb_build_object('status','published');
END $$;
REVOKE ALL ON FUNCTION public.interview_answer(uuid,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_answer(uuid,jsonb,text) TO authenticated;

-- Reprise de 2026112010 : la proposition en attente s'ajoute, tant que l'interview attend une réponse.
CREATE OR REPLACE FUNCTION public.interview_get(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF i.member_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Cette interview ne t''est pas destinée.' USING ERRCODE='42501';
  END IF;
  RETURN live_interview_summary(i)||jsonb_build_object('questions',i.questions,'answers',i.answers,
    'answers_corrected',CASE WHEN i.status='ready' THEN i.answers_corrected END);
END $$;

-- Reprise de 2026120822 : texte du joueur = version qu'il a publiée ; published_version s'ajoute.
CREATE OR REPLACE FUNCTION public.interview_admin_item(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT interview_line(i)||jsonb_build_object(
   'id',i.id,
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

COMMIT;
