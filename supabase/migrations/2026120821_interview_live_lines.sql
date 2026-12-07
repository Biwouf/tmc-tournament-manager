-- Interviews d'après-match, commit 2 du brief BRIEF-INTERVIEWS v4 (07/12/2026) : la zone mixte du
-- live affiche la même carte que le fil.
-- * interview_line ajoute prenom et nom (initiales de l'avatar ; un prénom composé reste entier).
-- * live_match_interviews ajoute à chaque interview la ligne joueur (interview_line) et le contexte
--   du groupe ; les clés lues par la PWA actuelle (id, side, player, items, can_delete) restent.
--   Ordre : de la première à la dernière publiée, comme la carte du fil.
-- Lecture seule, aucune donnée touchée.
BEGIN;

CREATE OR REPLACE FUNCTION public.interview_line(i live_interviews) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (live_interview_summary(i)-ARRAY['id','club_id','status','expires_at'])||jsonb_build_object(
   'interview_id',i.id,'published_at',i.published_at,
   'player',btrim(coalesce(p.prenom,'')||' '||coalesce(p.nom,'')),
   'prenom',p.prenom,'nom',p.nom,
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

CREATE OR REPLACE FUNCTION public.live_match_interviews(p_match uuid,p_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(interview_line(i)||jsonb_build_object(
   'id',i.id,'side',i.side,
   'items',(SELECT coalesce(jsonb_agg(jsonb_build_object('question',x->>'question','answer',x->>'answer') ORDER BY n),'[]'::jsonb)
     FROM jsonb_array_elements(live_interview_items(i)) WITH ORDINALITY t(x,n)),
   'context',interview_group_context(m,i.club_id),
   'can_delete',auth.uid() IS NOT NULL AND (i.member_id=auth.uid() OR is_super_admin() OR EXISTS(
     SELECT 1 FROM club_members WHERE club_id=i.club_id AND user_id=auth.uid() AND role='admin')))
   ORDER BY i.published_at,i.id),'[]'::jsonb)
 FROM live_interviews i
 JOIN clubs c ON c.id=i.club_id AND c.status='active'
 JOIN live_matches m ON m.id=i.live_match_id
 WHERE i.live_match_id=p_match AND i.club_id=p_club AND i.status='published'
   AND interview_visible_to_caller(i.club_id,i.member_id)
$$;

COMMIT;
