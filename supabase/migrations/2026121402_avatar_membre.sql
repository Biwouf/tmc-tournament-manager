-- Photo de profil réservée aux membres d'un club actif (brief accueil, commit 1).
-- Jusqu'ici tout compte connecté majeur pouvait déposer une photo : invisible des autres, mais
-- du stockage libre pour un inscrit en attente ou un compte sans club.
BEGIN;

-- Membre d'au moins un club actif (ou super-admin) : condition pour déposer une photo de profil,
-- qui n'est de toute façon lisible que par des membres adultes d'un club commun.
CREATE FUNCTION public.is_active_member() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT auth.uid() IS NOT NULL AND (is_super_admin() OR EXISTS(
  SELECT 1 FROM club_members m JOIN clubs c ON c.id=m.club_id
  WHERE m.user_id=auth.uid() AND c.status='active'))
$$;
REVOKE ALL ON FUNCTION public.is_active_member() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_active_member() TO authenticated;

-- Photo de profil : dépôt réservé aux membres (copie de 2026112530 + is_active_member()).
CREATE OR REPLACE FUNCTION public.avatar_object_writable(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL
    AND p_name ~ ('^' || auth.uid()::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}-(512|128)$')
    AND NOT is_minor(auth.uid())
    AND is_active_member()
$$;

CREATE OR REPLACE FUNCTION public.profile_set_avatar(p_version uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  me uuid := auth.uid();
  new_path text := auth.uid()::text || '/' || p_version::text;
  old_path text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF NOT is_active_member() THEN RAISE EXCEPTION 'NOT_MEMBER'; END IF;
  IF p_version IS NULL THEN RAISE EXCEPTION 'VALIDATION_ERROR'; END IF;
  SELECT avatar_path INTO old_path FROM profile_details WHERE user_id = me FOR UPDATE;
  IF is_minor(me) THEN RAISE EXCEPTION 'AVATAR_LOCKED'; END IF;
  IF (SELECT count(*) FROM storage.objects
       WHERE bucket_id = 'avatars' AND name IN (new_path || '-512', new_path || '-128')) <> 2 THEN
    RAISE EXCEPTION 'AVATAR_MISSING';
  END IF;
  UPDATE profile_details
     SET avatar_path = new_path, avatar_updated_at = now(), avatar_removed_reason = NULL
   WHERE user_id = me;
  RETURN nullif(old_path, new_path);
END $$;

COMMIT;
