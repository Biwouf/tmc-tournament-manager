-- Audience de la PWA (brief docs/briefs/pwa_audience.md) : par club et par jour, les membres
-- connectés distincts et les appareils sans session. Vercel Web Analytics compte par empreinte
-- IP + navigateur : une même personne compte plusieurs fois sur mobile (Wi-Fi ↔ 4G).
--
-- Une ligne par club, jour (heure de Paris) et appareil. L'appareil est un identifiant
-- aléatoire gardé dans le navigateur (`pwa/src/lib/visits.ts`, renouvelé après 13 mois) :
-- mesure d'audience exemptée de consentement selon la CNIL, aucune autre donnée.
-- Un appareil anonyme le matin puis connecté l'après-midi garde une seule ligne, rattachée au
-- membre. Un membre sur deux appareils compte une fois parmi les connectés.
--
-- ROLLBACK : DROP FUNCTION public.pwa_audience(uuid, integer);
--            DROP FUNCTION public.pwa_visit_record(uuid, uuid);
--            DROP TABLE public.pwa_daily_visits;

CREATE TABLE public.pwa_daily_visits (
  club_id   uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  day       date NOT NULL,
  device_id uuid NOT NULL,
  -- Membre du club connecté sur cet appareil ce jour-là. Compte supprimé : la visite reste,
  -- comptée parmi les non connectés.
  user_id   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  PRIMARY KEY (club_id, day, device_id)
);

-- Aucune policy : écriture par `pwa_visit_record`, lecture par `pwa_audience`.
ALTER TABLE public.pwa_daily_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pwa_daily_visits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.pwa_visit_record(p_club uuid, p_device uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid;
BEGIN
  IF p_device IS NULL OR NOT EXISTS(SELECT 1 FROM clubs WHERE id = p_club AND status = 'active') THEN
    RETURN;
  END IF;
  -- « Connecté » = membre de CE club : un super-admin ou le membre d'un autre club qui passe
  -- compte comme un visiteur.
  SELECT user_id INTO v_user FROM club_members WHERE club_id = p_club AND user_id = auth.uid();
  INSERT INTO pwa_daily_visits (club_id, day, device_id, user_id)
  VALUES (p_club, (now() AT TIME ZONE 'Europe/Paris')::date, p_device, v_user)
  ON CONFLICT (club_id, day, device_id) DO UPDATE SET user_id = excluded.user_id
    -- Une déconnexion dans la journée ne retire pas le membre.
    WHERE excluded.user_id IS NOT NULL;
END $$;

REVOKE ALL ON FUNCTION public.pwa_visit_record(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pwa_visit_record(uuid, uuid) TO anon, authenticated;

-- `days` du plus récent au plus ancien, jours sans visite compris. `members_period` : membres
-- distincts sur toute la période (≠ somme des jours) ; `member_count` : membres du club.
CREATE FUNCTION public.pwa_audience(p_club uuid, p_days integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Europe/Paris')::date;
  v_from date;
BEGIN
  IF course_is_admin(p_club) IS NOT TRUE THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  v_from := v_today - (least(greatest(coalesce(p_days, 30), 1), 366) - 1);
  RETURN jsonb_build_object(
    'days', (
      SELECT jsonb_agg(jsonb_build_object(
        'day', d.day, 'members', coalesce(v.members, 0), 'anonymous', coalesce(v.anonymous, 0)
      ) ORDER BY d.day DESC)
      FROM (SELECT g::date AS day FROM generate_series(v_from, v_today, interval '1 day') g) d
      LEFT JOIN (
        SELECT day, count(DISTINCT user_id) AS members, count(*) FILTER (WHERE user_id IS NULL) AS anonymous
        FROM pwa_daily_visits WHERE club_id = p_club AND day >= v_from GROUP BY day
      ) v USING (day)
    ),
    'members_period', (
      SELECT count(DISTINCT user_id) FROM pwa_daily_visits WHERE club_id = p_club AND day >= v_from
    ),
    'member_count', (SELECT count(*) FROM club_members WHERE club_id = p_club)
  );
END $$;

REVOKE ALL ON FUNCTION public.pwa_audience(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pwa_audience(uuid, integer) TO authenticated;
