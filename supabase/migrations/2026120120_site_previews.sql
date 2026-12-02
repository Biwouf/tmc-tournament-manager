-- Brief « Administration du site vitrine », PR4 (§8, option B) : aperçu éphémère signé.
--
-- Le BO dépose un brouillon des groupes `home`, `pricing` ou `partners` et reçoit un jeton ;
-- le site vitrine (`web/src/server`) relit ce brouillon par le jeton, pour le club de son
-- domaine, et le superpose à `club_settings.config` le temps de l'aperçu. Rien n'est écrit dans
-- `club_settings` : publier reste le seul geste qui change le site public.
--
-- Pas de brouillon persistant : un aperçu est une capture jetable de 30 minutes. La table n'a
-- AUCUNE policy (RLS activée) : on n'y accède que par les deux fonctions ci-dessous.
-- Seul le haché du jeton est stocké : une fuite de la table ne donne aucun aperçu valable.
--
-- Règle du dépôt : aucune exception en SQLSTATE 40001 (PostgREST la rejoue à l'infini).

CREATE TABLE IF NOT EXISTS public.site_previews (
  token_hash text PRIMARY KEY,
  club_id    uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  config     jsonb NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS site_previews_expires_at_idx ON public.site_previews (expires_at);

ALTER TABLE public.site_previews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.site_previews FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------
-- create_site_preview : réservé aux admins du club (et au super-admin, qui peut aussi
-- écrire la config). Renvoie le jeton en clair, une seule fois.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_site_preview(p_club_id uuid, p_config jsonb)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token text;
BEGIN
  IF auth.uid() IS NULL OR p_club_id IS NULL OR NOT (
    EXISTS (
      SELECT 1 FROM public.club_members m
       WHERE m.club_id = p_club_id AND m.user_id = auth.uid() AND m.role = 'admin'
    )
    OR public.is_super_admin()
  ) THEN
    RAISE EXCEPTION 'Aperçu réservé aux administrateurs du club.' USING ERRCODE = '42501';
  END IF;

  IF p_config IS NULL OR jsonb_typeof(p_config) <> 'object' OR p_config = '{}'::jsonb THEN
    RAISE EXCEPTION 'Brouillon d’aperçu vide ou invalide.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_config) AS k
     WHERE k NOT IN ('home', 'pricing', 'partners')
  ) THEN
    RAISE EXCEPTION 'L’aperçu ne couvre que l’accueil, les tarifs et les partenaires.' USING ERRCODE = '22023';
  END IF;
  IF octet_length(p_config::text) > 262144 THEN
    RAISE EXCEPTION 'Brouillon d’aperçu trop volumineux (256 Ko au plus).' USING ERRCODE = '54000';
  END IF;

  DELETE FROM public.site_previews WHERE expires_at < now();

  -- 24 octets aléatoires = 192 bits, en base64url (32 caractères, sans remplissage).
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');

  INSERT INTO public.site_previews (token_hash, club_id, config, created_by, expires_at)
  VALUES (
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    p_club_id, p_config, auth.uid(), now() + interval '30 minutes'
  );
  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.create_site_preview(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_site_preview(uuid, jsonb) TO authenticated;

-- ------------------------------------------------------------
-- read_site_preview : appelée par le site vitrine en anon. Le club vient TOUJOURS du domaine
-- de la requête : un jeton d'un autre club ne renvoie rien. Renvoie `{ config, expires_at }`
-- (l'échéance règle la durée du cookie), ou NULL — jamais d'erreur pour un jeton inconnu.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.read_site_preview(p_token text, p_club_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('config', p.config, 'expires_at', p.expires_at)
    FROM public.site_previews p
   WHERE p_token ~ '^[A-Za-z0-9_-]{32}$'
     AND p.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     AND p.club_id = p_club_id
     AND p.expires_at > now();
$$;

REVOKE ALL ON FUNCTION public.read_site_preview(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_site_preview(text, uuid) TO anon, authenticated;
