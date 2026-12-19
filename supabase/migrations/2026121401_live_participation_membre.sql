-- Participer au live exige d'être membre du club (brief accueil, commit 1).
-- Un compte connecté qui n'est pas dans club_members (inscrit en attente, refusé, retiré,
-- membre d'un autre club) lit ce qui est public mais ne participe pas :
--  - réagir à une publication et voter à un sondage : garde posée par déclencheur sur
--    live_post_reactions et live_votes (live_can_animate du club du match). Pas de redéfinition de
--    live_activity_command : la garde tient quel que soit l'ordre des migrations qui la redéfinissent
--    (2026121410_live_replies, PR #344). Retirer sa propre réaction reste permis ;
--  - un membre retiré du club perd ses interviews encore ouvertes (pending, ready), qui passent
--    en « declined » : les fonctions interview_* exigent toutes i.member_id = auth.uid(), et une
--    interview n'est créée que pour un membre (live_interviews_on_finish).
-- Reste à faire après #344 : les noms des réacteurs de live_activity_page réservés aux membres.
BEGIN;

CREATE FUNCTION public.live_participation_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM live_posts p JOIN live_matches m ON m.id=p.match_id
                WHERE p.id=NEW.post_id AND live_can_animate(m.club_id)) THEN
    RAISE EXCEPTION 'Seuls les membres de ce club peuvent réagir et voter.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.live_participation_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER live_post_reactions_member BEFORE INSERT OR UPDATE ON public.live_post_reactions
FOR EACH ROW EXECUTE FUNCTION public.live_participation_guard();
CREATE TRIGGER live_votes_member BEFORE INSERT OR UPDATE ON public.live_votes
FOR EACH ROW EXECUTE FUNCTION public.live_participation_guard();

-- Interviews : un membre retiré du club ne garde aucune interview ouverte dans ce club.
CREATE FUNCTION public.interview_on_membership_deleted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE live_interviews SET status='declined'
  WHERE club_id=old.club_id AND member_id=old.user_id AND status IN ('pending','ready');
  RETURN old;
END $$;
CREATE TRIGGER interview_membership_deleted AFTER DELETE ON public.club_members
FOR EACH ROW EXECUTE FUNCTION public.interview_on_membership_deleted();
REVOKE ALL ON FUNCTION public.interview_on_membership_deleted() FROM PUBLIC,anon,authenticated;

COMMIT;
