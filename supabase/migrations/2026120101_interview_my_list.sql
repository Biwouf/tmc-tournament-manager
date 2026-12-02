-- Section « Mes interviews » de Mon compte (docs/specs/INTERVIEWS.md) : interviews du joueur
-- connecté dans un club — en attente (non expirées) puis les 5 dernières publiées.
-- Lecture seule, aucune table touchée.
BEGIN;

CREATE FUNCTION public.interview_my_list(p_club uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(t.item ORDER BY t.rank,t.at DESC),'[]'::jsonb) FROM (
   SELECT live_interview_summary(i)||jsonb_build_object('published_at',i.published_at) item,
     CASE WHEN i.status='published' THEN 1 ELSE 0 END rank,
     coalesce(i.published_at,i.created_at) at
   FROM live_interviews i JOIN clubs c ON c.id=i.club_id AND c.status='active'
   WHERE i.club_id=p_club AND i.member_id=auth.uid()
     AND ((i.status IN ('pending','ready') AND i.expires_at>now())
       OR i.id IN (SELECT p.id FROM live_interviews p WHERE p.club_id=p_club AND p.member_id=auth.uid()
         AND p.status='published' ORDER BY p.published_at DESC LIMIT 5))
 ) t
$$;
REVOKE ALL ON FUNCTION public.interview_my_list(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.interview_my_list(uuid) TO authenticated;

COMMIT;
