-- Logo du club adverse des rencontres par équipe (modèles vidéo « Prochaines rencontres »).
-- Ten'Up ne donne dans une poule que des identifiants d'équipe : le worker (`kind: 'opponent-logos'`)
-- relie chaque équipe à son club (`codeClub` de la page équipe) et lit le logo du club (JSON-LD de
-- `/club/<id>`). L'Edge `tenup-sync` copie l'image dans `content-images/_tenup-clubs/<id>/logo`.
-- Cache PAR CLUB (et non par rencontre), partagé entre clubs feelike : c'est une donnée publique.
BEGIN;

CREATE TABLE public.tenup_clubs (
 tenup_club_id text PRIMARY KEY CHECK (tenup_club_id ~ '^[0-9]{1,12}$'),
 -- NULL : club sans logo sur Ten'Up, ou jamais récupéré.
 logo_path text CHECK (logo_path IS NULL OR logo_path = '_tenup-clubs/'||tenup_club_id||'/logo'),
 -- Dernière tentative (réussie, sans logo ou en échec) : pas de nouvel essai avant 30 jours.
 logo_fetched_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.tenup_clubs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tenup_clubs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.tenup_clubs TO anon,authenticated;
GRANT ALL ON public.tenup_clubs TO service_role;
CREATE POLICY tenup_clubs_read ON public.tenup_clubs FOR SELECT TO anon,authenticated USING (true);

-- Club Ten'Up de l'adversaire : lu par le BO en jointure (`opponent_club:tenup_clubs(logo_path)`).
ALTER TABLE public.team_rencontres
 ADD COLUMN adverse_tenup_club_id text REFERENCES public.tenup_clubs(tenup_club_id) ON DELETE SET NULL;
CREATE INDEX team_rencontres_adverse_tenup_club ON public.team_rencontres(adverse_tenup_club_id) WHERE adverse_tenup_club_id IS NOT NULL;

-- Dernière lecture des logos adverses de l'équipe : une lecture au plus toutes les 6 h.
ALTER TABLE public.team_equipes ADD COLUMN tenup_logos_read_at timestamptz;

-- Droits, besoin et limite. Lecture d'arrière-plan : hors quota Ten'Up (`team_tenup_read_begin`),
-- elle n'est demandée que si une rencontre de poule n'a pas encore de club adverse, ou si le logo
-- d'un de ses clubs adverses date de plus de 30 jours.
CREATE FUNCTION public.team_tenup_opponent_logos_begin(p_club uuid,p_equipe uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t team_equipes;
BEGIN
 IF auth.uid() IS NULL OR NOT can_manage_club_content(p_club) THEN RAISE EXCEPTION 'Administration du club requise.' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM team_equipes WHERE id=p_equipe AND club_id=p_club FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Équipe introuvable.'; END IF;
 IF t.tenup_team_id IS NULL OR t.tenup_source_url IS NULL
  OR t.tenup_logos_read_at > now()-interval '6 hours'
  OR NOT EXISTS(
   SELECT 1 FROM team_rencontres r JOIN team_etapes e ON e.id=r.etape_id
   LEFT JOIN tenup_clubs c ON c.tenup_club_id=r.adverse_tenup_club_id
   WHERE e.equipe_id=t.id AND r.club_id=p_club AND r.tenup_url LIKE '%/poule/%/rencontre/%'
    AND (r.adverse_tenup_club_id IS NULL OR c.logo_fetched_at IS NULL OR c.logo_fetched_at<now()-interval '30 days'))
 THEN RETURN jsonb_build_object('needed',false); END IF;
 UPDATE team_equipes SET tenup_logos_read_at=now() WHERE id=t.id;
 RETURN jsonb_build_object('needed',true,'url',t.tenup_source_url,'team_id',t.tenup_team_id);
END $$;
REVOKE ALL ON FUNCTION public.team_tenup_opponent_logos_begin(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.team_tenup_opponent_logos_begin(uuid,uuid) TO authenticated;

-- Réservée à l'Edge (service_role). `p_links` : [{"rencontre":"<id Ten'Up>","club":"<id club>"}].
-- Crée les clubs inconnus et rattache les rencontres de poule de l'équipe à leur club adverse.
CREATE FUNCTION public.team_tenup_opponent_links_apply(p_equipe uuid,p_links jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 IF jsonb_typeof(p_links)<>'array' OR jsonb_array_length(p_links)>200 OR EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_links) l
  WHERE coalesce(l->>'rencontre','') !~ '^[0-9]{1,12}$' OR coalesce(l->>'club','') !~ '^[0-9]{1,12}$')
 THEN RAISE EXCEPTION 'Liens invalides.'; END IF;
 INSERT INTO tenup_clubs(tenup_club_id) SELECT DISTINCT l->>'club' FROM jsonb_array_elements(p_links) l ON CONFLICT DO NOTHING;
 UPDATE team_rencontres r SET adverse_tenup_club_id=l->>'club'
  FROM team_etapes e, jsonb_array_elements(p_links) l
  WHERE e.id=r.etape_id AND e.equipe_id=p_equipe AND r.club_id=e.club_id
   AND r.tenup_url LIKE '%/poule/%/rencontre/'||(l->>'rencontre')
   AND r.adverse_tenup_club_id IS DISTINCT FROM l->>'club';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.team_tenup_opponent_links_apply(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.team_tenup_opponent_links_apply(uuid,jsonb) TO service_role;

COMMIT;
