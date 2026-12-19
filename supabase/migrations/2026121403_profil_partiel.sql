-- Sexe facultatif et enregistrement partiel du profil (brief accueil, commit 4, §4.1).
-- 1. Inscription : le sexe n'est plus demandé. `signup_fill_profile_internal` accepte un sexe nul
--    (toute autre valeur hors female/male reste refusée) ; la demande `pending` est créée sans sexe.
--    Rejouer avec un sexe nul ne change plus la révision du profil.
-- 2. Mon compte : `account_save_profile` avec `p_sex` nul CONSERVE le sexe actuel (comme `'__keep__'`
--    pour le classement) : sexe, classement et photo s'enregistrent séparément, dans n'importe quel ordre.
-- La demande de cours sans sexe lève toujours PROFILE_INCOMPLETE (inchangé).
-- Reprises EN ENTIER de 2026112201_classement_fft ; seules les gardes du sexe changent.
BEGIN;

CREATE OR REPLACE FUNCTION public.signup_fill_profile_internal(p_user uuid,p_prenom text,p_nom text,p_sex text,p_classement text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE changed integer;
BEGIN
 IF coalesce(length(btrim(p_prenom)),0) NOT BETWEEN 1 AND 100
 OR coalesce(length(btrim(p_nom)),0) NOT BETWEEN 1 AND 100
 OR (p_sex IS NOT NULL AND p_sex NOT IN ('female','male'))
 OR (p_classement IS NOT NULL AND NOT is_tennis_ranking(p_classement)) THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
 INSERT INTO profiles(id,prenom,nom) VALUES(p_user,btrim(p_prenom),btrim(p_nom))
 ON CONFLICT(id) DO UPDATE SET
 prenom=CASE WHEN nullif(btrim(profiles.prenom),'') IS NULL THEN excluded.prenom ELSE profiles.prenom END,
 nom=CASE WHEN nullif(btrim(profiles.nom),'') IS NULL THEN excluded.nom ELSE profiles.nom END
 WHERE nullif(btrim(profiles.prenom),'') IS NULL OR nullif(btrim(profiles.nom),'') IS NULL;
 GET DIAGNOSTICS changed = ROW_COUNT;
 INSERT INTO profile_details(user_id,sex,classement) VALUES(p_user,p_sex,p_classement)
 ON CONFLICT(user_id) DO UPDATE SET
 sex=coalesce(profile_details.sex,excluded.sex),
 classement=coalesce(profile_details.classement,excluded.classement),
 revision=profile_details.revision+1,updated_at=clock_timestamp()
 WHERE changed>0 OR (profile_details.sex IS NULL AND excluded.sex IS NOT NULL)
 OR (profile_details.classement IS NULL AND excluded.classement IS NOT NULL);
END $$;

CREATE OR REPLACE FUNCTION public.account_save_profile(
  p_prenom text, p_nom text, p_sex text, p_revision integer, p_classement text DEFAULT '__keep__')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  current_revision integer;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF coalesce(length(btrim(p_prenom)), 0) NOT BETWEEN 1 AND 100
     OR coalesce(length(btrim(p_nom)), 0) NOT BETWEEN 1 AND 100
     OR (p_sex IS NOT NULL AND p_sex NOT IN ('female', 'male'))
     OR (p_classement NOT IN ('__keep__', '') AND NOT is_tennis_ranking(p_classement)) THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;
  INSERT INTO profile_details(user_id) VALUES (me) ON CONFLICT DO NOTHING;
  SELECT revision INTO current_revision FROM profile_details WHERE user_id = me FOR UPDATE;
  IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'VERSION_CONFLICT'; END IF;
  INSERT INTO profiles(id, prenom, nom) VALUES (me, btrim(p_prenom), btrim(p_nom))
    ON CONFLICT (id) DO UPDATE SET prenom = excluded.prenom, nom = excluded.nom;
  UPDATE profile_details
     SET sex = coalesce(p_sex, sex),
         classement = CASE WHEN p_classement = '__keep__' THEN classement ELSE nullif(p_classement, '') END,
         revision = revision + 1,
         updated_at = clock_timestamp()
   WHERE user_id = me;
  RETURN jsonb_build_object('revision', current_revision + 1);
END $$;

COMMIT;
