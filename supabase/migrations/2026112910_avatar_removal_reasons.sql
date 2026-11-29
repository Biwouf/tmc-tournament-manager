-- Retrait de photo par un admin : retours de la revue de la PR #290 (P1-c, 29/11/2026).
-- * club_member_remove_avatar n'accepte plus que les trois motifs proposés par le BO (le motif part
--   par e-mail sous le nom du club : pas de texte libre). « Retrait demandé » n'est pas cité à la personne.
-- * course_my_context.profile ajoute `avatar_removed_contact` : l'adresse de contact du club qui a
--   retiré la photo, pour « Une question ? Écrivez à … » dans Mon compte.
-- À savoir (2026112810) : `avatar_path` vaut `{user}/{version}` et donne donc l'identifiant de la
-- personne à qui lit la compo, alors que `user_id` est réservé à qui compose. C'est accepté :
-- l'identifiant n'est pas un secret et la lecture du fichier reste réglée par avatar_object_readable.
-- À appliquer avant de déployer `club-members`, le BO et la PWA. Aucune écriture sur les données.
BEGIN;

-- Reprise de 2026112810 : seul le contrôle du motif change.
CREATE OR REPLACE FUNCTION public.club_member_remove_avatar(p_club uuid, p_user uuid, p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_path text; reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF NOT course_is_admin(p_club) OR p_user IS NOT DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM club_members WHERE club_id = p_club AND user_id = p_user) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF reason NOT IN ('La photo ne vous montre pas', 'Contenu inapproprié', 'Retrait demandé') THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  SELECT avatar_path INTO old_path FROM profile_details WHERE user_id = p_user FOR UPDATE;
  IF old_path IS NULL THEN RETURN NULL; END IF;
  UPDATE profile_details
     SET avatar_path = NULL, avatar_updated_at = now(), avatar_removed_reason = reason
   WHERE user_id = p_user;
  INSERT INTO profile_admin_events(club_id, user_id, actor_id, action, details)
    VALUES (p_club, p_user, auth.uid(), 'avatar_removed', jsonb_build_object('reason', reason, 'path', old_path));
  RETURN old_path;
END $$;

-- Reprise de 2026112810 ; seul le bloc `profile` change : adresse de contact du club qui a retiré la
-- photo (club_settings.config.contact.email, celle du formulaire du site), pour « Une question ? ».
CREATE OR REPLACE FUNCTION public.course_my_context(p_club uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM clubs WHERE id=p_club AND status='active') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 RETURN jsonb_build_object('server_now',now(),'is_member',course_is_member(p_club),'signup_status',(SELECT status FROM club_signup_requests WHERE club_id=p_club AND user_id=auth.uid()),
  'signup_requested_at',(SELECT created_at FROM club_signup_requests WHERE club_id=p_club AND user_id=auth.uid()),
  'can_manage',course_is_admin(p_club) OR EXISTS(SELECT 1 FROM courses WHERE club_id=p_club AND owner_id=auth.uid() AND course_is_member(p_club)),
  'profile',(SELECT jsonb_build_object('prenom',p.prenom,'nom',p.nom,'sex',d.sex,'classement',d.classement,'revision',coalesce(d.revision,0),
   'avatar_path',d.avatar_path,'birth_year',d.birth_year,'email',(SELECT u.email FROM auth.users u WHERE u.id=p.id),
   'avatar_removed_reason',d.avatar_removed_reason,
   'avatar_removed_club',CASE WHEN d.avatar_removed_reason IS NOT NULL THEN (SELECT c.name FROM profile_admin_events ev
     JOIN clubs c ON c.id=ev.club_id WHERE ev.user_id=p.id AND ev.action='avatar_removed' ORDER BY ev.created_at DESC LIMIT 1) END,
   'avatar_removed_contact',CASE WHEN d.avatar_removed_reason IS NOT NULL THEN (SELECT nullif(btrim(s.config->'contact'->>'email'),'')
     FROM profile_admin_events ev JOIN club_settings s ON s.club_id=ev.club_id
     WHERE ev.user_id=p.id AND ev.action='avatar_removed' ORDER BY ev.created_at DESC LIMIT 1) END)
   FROM profiles p LEFT JOIN profile_details d ON d.user_id=p.id WHERE p.id=auth.uid()),
  'captain_teams',coalesce((SELECT jsonb_agg(jsonb_build_object('genre',c.genre,'categorie',c.categorie,'numero',e.numero) ORDER BY c.genre,c.categorie,e.numero)
     FROM team_equipe_captains k JOIN team_equipes e ON e.id=k.equipe_id JOIN team_competitions c ON c.id=e.competition_id JOIN team_saisons s ON s.id=c.saison_id
     WHERE k.club_id=p_club AND k.user_id=auth.uid() AND s.actif),'[]'::jsonb),
  'mine_count',(SELECT count(*) FROM courses c JOIN course_registrations r ON r.course_id=c.id WHERE c.club_id=p_club AND r.user_id=auth.uid() AND r.status IN ('pending','approved') AND c.cancelled_at IS NULL AND c.starts_at+make_interval(mins=>c.duration_minutes)>now()),
  'attention_count',(SELECT count(*) FROM course_registrations r JOIN courses c ON c.id=r.course_id WHERE c.club_id=p_club AND course_can_manage(p_club,c.id) AND c.cancelled_at IS NULL AND c.starts_at>now() AND r.status='pending'));
END $$;

COMMIT;
