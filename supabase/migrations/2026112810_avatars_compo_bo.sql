-- Photo de profil dans les compos et le BO (P1-c du brief compte/profil v3.2, §6.3 ; 28/11/2026).
-- À appliquer avant la PWA et le BO, et avant de déployer `club-members`. Aucune écriture sur les données.
-- * team_compo_get et team_compo_summaries ajoutent, par joueur, `avatar_path` (seulement si
--   avatar_readable(user_id) : co-membre d'un club actif, majeur ; sinon null) et `tone` (couleur des
--   initiales, 1 à 6, même calcul que `avatarTone` de shared/accountCopy.mjs : user_id n'est donné
--   qu'à qui compose, la couleur ne doit pas en dépendre).
-- * club_member_remove_avatar : retrait par un admin, avec motif, journalisé. L'Edge Function
--   `club-members` supprime ensuite les fichiers par l'API Storage et prévient la personne.
-- * course_my_context.profile ajoute `avatar_removed_reason` et `avatar_removed_club`.
BEGIN;

-- Couleur d'avatar : hash = hash * 31 + code du caractère, sur 32 bits non signés, puis % 6 + 1.
CREATE FUNCTION public.initials_tone(p_user uuid) RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
DECLARE h bigint := 0; c text;
BEGIN
  FOREACH c IN ARRAY regexp_split_to_array(p_user::text, '') LOOP
    h := (h * 31 + ascii(c)) % 4294967296;
  END LOOP;
  RETURN h % 6 + 1;
END $$;
REVOKE ALL ON FUNCTION public.initials_tone(uuid) FROM PUBLIC, anon, authenticated;

-- Reprise de 2026112801 : seuls `avatar_path` et `tone` s'ajoutent par joueur.
CREATE OR REPLACE FUNCTION public.team_compo_get(p_club uuid,p_rencontre uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me uuid:=auth.uid(); editor boolean; equipe uuid; fmt text; gnr text; spec integer[]; head team_match_compos;
 show_sex boolean; players jsonb; captains jsonb; updater jsonb;
BEGIN
 PERFORM team_compo_check_read(p_club,p_rencontre);
 editor:=team_can_compose(p_club,p_rencontre);
 SELECT et.equipe_id,c.format,c.genre INTO equipe,fmt,gnr FROM team_rencontres r
  JOIN team_etapes et ON et.id=r.etape_id JOIN team_equipes e ON e.id=et.equipe_id
  JOIN team_competitions c ON c.id=e.competition_id WHERE r.id=p_rencontre;
 spec:=team_format_spec(fmt);
 -- Le sexe sert à grouper en mixte et à filtrer pour qui compose ; il n'est pas exposé sinon.
 show_sex:=editor OR gnr='mixte';
 SELECT * INTO head FROM team_match_compos WHERE rencontre_id=p_rencontre;

 SELECT coalesce(jsonb_agg(jsonb_build_object('id',x.id,'user_id',CASE WHEN editor THEN x.user_id END,'is_guest',x.is_guest,'prenom',x.prenom,'nom',x.nom,
   'initials',upper(left(btrim(x.prenom),1)||left(btrim(x.nom),1)),'classement',x.classement,
   'is_captain',x.is_captain,'is_me',x.is_me,'sex',CASE WHEN show_sex THEN x.sex END,
   -- La photo s'ajoute sans changer qui lit la compo (team_compo_check_read) : initiales sinon.
   'avatar_path',CASE WHEN x.avatar_path IS NOT NULL AND avatar_readable(x.user_id) THEN x.avatar_path END,
   'tone',CASE WHEN x.user_id IS NOT NULL THEN initials_tone(x.user_id) END)
   ORDER BY lower(x.nom),lower(x.prenom)),'[]') INTO players
 FROM (SELECT p.id,p.user_id,p.user_id IS NULL is_guest,
   coalesce(pr.prenom,p.guest_prenom,'') prenom,coalesce(pr.nom,p.guest_nom,'') nom,
   coalesce(d.classement,p.guest_classement) classement,coalesce(d.sex,p.guest_sex) sex,p.user_id IS NOT DISTINCT FROM me is_me,
   d.avatar_path,
   EXISTS(SELECT 1 FROM team_equipe_captains cap WHERE cap.equipe_id=equipe AND cap.user_id=p.user_id) is_captain
  FROM team_match_players p LEFT JOIN profiles pr ON pr.id=p.user_id LEFT JOIN profile_details d ON d.user_id=p.user_id
  WHERE p.rencontre_id=p_rencontre AND p.club_id=p_club) x;

 SELECT coalesce(jsonb_agg(jsonb_build_object('prenom',pr.prenom,'nom',pr.nom) ORDER BY pr.nom,pr.prenom),'[]') INTO captains
 FROM team_equipe_captains cap JOIN profiles pr ON pr.id=cap.user_id
 WHERE cap.equipe_id=equipe AND cap.club_id=p_club;

 IF head.updated_by IS NOT NULL AND head.revision>0 THEN
  SELECT jsonb_build_object('prenom',pr.prenom,'nom',pr.nom,'role',CASE WHEN EXISTS(SELECT 1 FROM team_equipe_captains cap
    WHERE cap.equipe_id=equipe AND cap.user_id=head.updated_by) THEN 'capitaine' ELSE 'admin' END)
   INTO updater FROM profiles pr WHERE pr.id=head.updated_by;
 END IF;

 RETURN jsonb_build_object('players',players,'captains',captains,'version',coalesce(head.revision,0),
  'updated_at',CASE WHEN head.revision>0 THEN head.updated_at END,'updated_by',updater,'can_edit',editor,
  'min_players',CASE WHEN spec IS NOT NULL THEN greatest(spec[1],2*spec[2]) END,
  'simples',spec[1],'doubles',spec[2],'format',fmt,'genre',gnr);
END $$;

-- Reprise de 2026111901 : `avatar_path` et `tone` s'ajoutent aux trois joueurs de l'aperçu.
CREATE OR REPLACE FUNCTION public.team_compo_summaries(p_club uuid,p_rencontres uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me uuid:=auth.uid();
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'COMPO_AUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(p_rencontres),0)>200 THEN RAISE EXCEPTION 'COMPO_INVALID' USING ERRCODE='22023'; END IF;
 IF NOT team_club_readable(p_club) OR coalesce(cardinality(p_rencontres),0)=0 THEN RETURN '[]'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('rencontre_id',g.rencontre_id,'count',g.count,'is_me',g.is_me,
   'preview',g.preview,'updated_at',g.updated_at) ORDER BY g.rencontre_id),'[]')
  FROM (SELECT x.rencontre_id,count(*) count,bool_or(x.is_me) is_me,max(h.updated_at) updated_at,
    coalesce(jsonb_agg(jsonb_build_object('initials',x.initials,'prenom',x.prenom,'is_guest',x.is_guest,'is_me',x.is_me,
      'avatar_path',CASE WHEN x.avatar_path IS NOT NULL AND avatar_readable(x.user_id) THEN x.avatar_path END,
      'tone',CASE WHEN x.user_id IS NOT NULL THEN initials_tone(x.user_id) END)
     ORDER BY x.rank) FILTER (WHERE x.rank<=3),'[]') preview
   FROM (SELECT p.rencontre_id,p.user_id,p.user_id IS NULL is_guest,p.user_id IS NOT DISTINCT FROM me is_me,
     coalesce(pr.prenom,p.guest_prenom,'') prenom,d.avatar_path,
     upper(left(btrim(coalesce(pr.prenom,p.guest_prenom,'')),1)||left(btrim(coalesce(pr.nom,p.guest_nom,'')),1)) initials,
     row_number() OVER (PARTITION BY p.rencontre_id ORDER BY p.user_id IS NOT DISTINCT FROM me DESC,
      (cap.user_id IS NOT NULL) DESC,lower(coalesce(pr.nom,p.guest_nom,'')),lower(coalesce(pr.prenom,p.guest_prenom,'')),p.id) rank
    FROM team_match_players p
    JOIN team_rencontres r ON r.id=p.rencontre_id AND r.club_id=p_club
    JOIN team_etapes et ON et.id=r.etape_id
    LEFT JOIN team_equipe_captains cap ON cap.equipe_id=et.equipe_id AND cap.user_id=p.user_id
    LEFT JOIN profiles pr ON pr.id=p.user_id
    LEFT JOIN profile_details d ON d.user_id=p.user_id
    WHERE p.club_id=p_club AND p.rencontre_id=ANY(p_rencontres)) x
   JOIN team_match_compos h ON h.rencontre_id=x.rencontre_id
   GROUP BY x.rencontre_id) g);
END $$;

-- Retrait par un admin d'un club actif dont la personne est membre ; jamais sa propre photo (le hub
-- le fait). Le retrait vaut pour tous les clubs (une seule photo). Renvoie l'ancien chemin, dont
-- l'appelant supprime les fichiers par l'API Storage ; NULL s'il n'y avait pas de photo.
CREATE FUNCTION public.club_member_remove_avatar(p_club uuid, p_user uuid, p_reason text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_path text; reason text := btrim(coalesce(p_reason, ''));
BEGIN
  IF NOT course_is_admin(p_club) OR p_user IS NOT DISTINCT FROM auth.uid()
     OR NOT EXISTS (SELECT 1 FROM club_members WHERE club_id = p_club AND user_id = p_user) THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF length(reason) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT avatar_path INTO old_path FROM profile_details WHERE user_id = p_user FOR UPDATE;
  IF old_path IS NULL THEN RETURN NULL; END IF;
  UPDATE profile_details
     SET avatar_path = NULL, avatar_updated_at = now(), avatar_removed_reason = reason
   WHERE user_id = p_user;
  INSERT INTO profile_admin_events(club_id, user_id, actor_id, action, details)
    VALUES (p_club, p_user, auth.uid(), 'avatar_removed', jsonb_build_object('reason', reason, 'path', old_path));
  RETURN old_path;
END $$;
REVOKE ALL ON FUNCTION public.club_member_remove_avatar(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_member_remove_avatar(uuid, uuid, text) TO authenticated;

-- Reprise de 2026112530 ; seul le bloc `profile` change : motif du dernier retrait par un club et nom
-- de ce club (le motif est effacé par profile_set_avatar, à la photo suivante).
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
     JOIN clubs c ON c.id=ev.club_id WHERE ev.user_id=p.id AND ev.action='avatar_removed' ORDER BY ev.created_at DESC LIMIT 1) END)
   FROM profiles p LEFT JOIN profile_details d ON d.user_id=p.id WHERE p.id=auth.uid()),
  'captain_teams',coalesce((SELECT jsonb_agg(jsonb_build_object('genre',c.genre,'categorie',c.categorie,'numero',e.numero) ORDER BY c.genre,c.categorie,e.numero)
     FROM team_equipe_captains k JOIN team_equipes e ON e.id=k.equipe_id JOIN team_competitions c ON c.id=e.competition_id JOIN team_saisons s ON s.id=c.saison_id
     WHERE k.club_id=p_club AND k.user_id=auth.uid() AND s.actif),'[]'::jsonb),
  'mine_count',(SELECT count(*) FROM courses c JOIN course_registrations r ON r.course_id=c.id WHERE c.club_id=p_club AND r.user_id=auth.uid() AND r.status IN ('pending','approved') AND c.cancelled_at IS NULL AND c.starts_at+make_interval(mins=>c.duration_minutes)>now()),
  'attention_count',(SELECT count(*) FROM course_registrations r JOIN courses c ON c.id=r.course_id WHERE c.club_id=p_club AND course_can_manage(p_club,c.id) AND c.cancelled_at IS NULL AND c.starts_at>now() AND r.status='pending'));
END $$;

COMMIT;
