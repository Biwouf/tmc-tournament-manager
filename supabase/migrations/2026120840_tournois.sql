-- Section Tournois du BO (brief TOURNOIS, 08/12/2026).
-- Le tournoi homologué du club, ses programmes importés jour par jour (feuille de pointage
-- Moja, PDF ou CSV) et le rattachement des matchs basculés vers Live Score.
-- À ne pas confondre avec `tournaments`, qui stocke les configurations du planificateur TMC.

BEGIN;

CREATE TABLE public.tournois (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  nom text NOT NULL CHECK (length(btrim(nom)) BETWEEN 1 AND 120),
  date_debut date NOT NULL,
  date_fin date NOT NULL,
  homologation text CHECK (homologation IS NULL OR length(btrim(homologation)) BETWEEN 1 AND 40),
  tenup_url text CHECK (tenup_url IS NULL OR tenup_url ~ '^https://'),
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (date_fin >= date_debut),
  -- Cible des clés composées : un jour ou un live ne peut viser que le tournoi de son club.
  UNIQUE (id, club_id)
);
CREATE INDEX tournois_club ON public.tournois(club_id, date_debut DESC);

-- Un programme par jour : la liste des matchs telle que la page de programmation la manipule.
CREATE TABLE public.tournoi_jours (
  tournoi_id uuid NOT NULL,
  club_id uuid NOT NULL,
  jour date NOT NULL,
  matches jsonb NOT NULL CHECK (jsonb_typeof(matches) = 'array'),
  source text NOT NULL CHECK (source IN ('pdf', 'csv')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournoi_id, jour),
  FOREIGN KEY (tournoi_id, club_id) REFERENCES public.tournois(id, club_id) ON DELETE CASCADE
);
CREATE INDEX tournoi_jours_club ON public.tournoi_jours(club_id);

ALTER TABLE public.live_matches ADD COLUMN tournoi_id uuid;
ALTER TABLE public.live_matches
  ADD CONSTRAINT live_matches_tournoi_fk FOREIGN KEY (tournoi_id, club_id)
  REFERENCES public.tournois(id, club_id) ON DELETE SET NULL (tournoi_id);
CREATE INDEX live_matches_tournoi ON public.live_matches(tournoi_id) WHERE tournoi_id IS NOT NULL;

CREATE TRIGGER tournois_updated_at BEFORE UPDATE ON public.tournois
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER tournoi_jours_updated_at BEFORE UPDATE ON public.tournoi_jours
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tournois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournoi_jours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tournois, public.tournoi_jours FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tournois, public.tournoi_jours TO authenticated;

-- Section réservée aux admins et gestionnaires du club (et au super-admin).
CREATE POLICY tournois_staff ON public.tournois FOR ALL TO authenticated
  USING (public.can_manage_club_content(club_id))
  WITH CHECK (public.can_manage_club_content(club_id)
    AND (event_id IS NULL OR EXISTS (
      SELECT 1 FROM public.events e WHERE e.id = event_id AND e.club_id = tournois.club_id)));

CREATE POLICY tournoi_jours_staff ON public.tournoi_jours FOR ALL TO authenticated
  USING (public.can_manage_club_content(club_id))
  WITH CHECK (public.can_manage_club_content(club_id));

COMMIT;
