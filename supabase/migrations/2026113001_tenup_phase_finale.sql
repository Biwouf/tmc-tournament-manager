-- Phase finale Ten'Up (tableau à élimination directe), synchronisée depuis la page équipe du BO.
--
-- Ten'Up publie la phase finale d'une division comme une phase sans poule (« Tableau Final D1 »,
-- Coupe Pierre Thénégal, novembre 2026). Ses rencontres n'ont pas de segment /poule/ :
--   https://tenup.fft.fr/championnat/<c>/division/<d>/phase/<p>/rencontre/<r>
-- La contrainte des liens et team_tenup_begin les acceptent désormais, pour que la synchro des
-- résultats marche aussi sur ces rencontres.
--
-- Flux (même modèle que le calendrier d'une poule) : team_tenup_final_begin (JWT du membre :
-- droits, quota) → l'Edge tenup-sync lit le tableau via le worker et enregistre la lecture avec la
-- clé service → team_tenup_final_apply (JWT du membre) applique cette lecture. Le navigateur ne
-- fournit jamais le contenu importé.
--
-- team_tenup_final_apply : l'équipe Ten'Up (même identifiant dans la poule et dans le tableau) est
-- cherchée dans le tableau. Trouvée : équipe qualifiée, stade de départ = son premier tour, étapes
-- de phase finale créées ou corrigées. Une rencontre n'est créée que lorsque Ten'Up connaît les deux
-- équipes : on ne connaît le tour suivant qu'après la victoire au tour précédent. Une rencontre
-- déjà créée est mise à jour (adversaire, domicile, date sauf date_manuelle) ; une rencontre saisie
-- à la main sur ce stade reçoit le lien Ten'Up.
BEGIN;

ALTER TABLE public.team_rencontres DROP CONSTRAINT tenup_url_valid;
ALTER TABLE public.team_rencontres ADD CONSTRAINT tenup_url_valid
 CHECK (tenup_url ~ '^https://tenup[.]fft[.]fr/championnat/[0-9]+/division/[0-9]+/phase/[0-9]+(/poule/[0-9]+)?/rencontre/[0-9]+$');

CREATE OR REPLACE FUNCTION public.team_tenup_begin(p_club uuid,p_rencontre uuid,p_url text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r team_rencontres; pid uuid;
BEGIN
 IF NOT team_can_score(p_club) THEN RAISE EXCEPTION 'Accès membre requis.' USING ERRCODE='42501'; END IF;
 IF p_url IS NULL OR length(p_url)>500 OR p_url !~ '^https://tenup[.]fft[.]fr/championnat/[0-9]+/division/[0-9]+/phase/[0-9]+(/poule/[0-9]+)?/rencontre/[0-9]+$' THEN RAISE EXCEPTION 'Lien de rencontre Ten’Up invalide.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('tenup:'||auth.uid()::text,0));
 DELETE FROM team_tenup_previews WHERE actor_id=auth.uid() AND created_at<now()-interval '1 day';
 IF (SELECT count(*) FROM team_tenup_previews WHERE actor_id=auth.uid() AND created_at>now()-interval '1 minute')>=3 THEN
  RAISE EXCEPTION 'Trop de demandes. Réessayez dans une minute.'; END IF;
 SELECT * INTO r FROM team_rencontres WHERE id=p_rencontre AND club_id=p_club;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rencontre introuvable.'; END IF;
 IF r.wo THEN RAISE EXCEPTION 'Cette rencontre est déclarée WO.'; END IF;
 IF r.tenup_url IS NOT NULL AND r.tenup_url<>p_url THEN RAISE EXCEPTION 'Cette rencontre est déjà associée à un autre lien Ten’Up.'; END IF;
 IF EXISTS(SELECT 1 FROM team_rencontres WHERE club_id=p_club AND tenup_url=p_url AND id<>p_rencontre AND (r.tenup_side IS NULL OR tenup_side IS NULL OR tenup_side=r.tenup_side)) THEN
  RAISE EXCEPTION 'Cette feuille Ten’Up est déjà associée à une autre rencontre.'; END IF;
 INSERT INTO team_tenup_previews(actor_id,club_id,rencontre_id,revision,source_url)
 VALUES(auth.uid(),p_club,p_rencontre,r.revision,p_url) RETURNING id INTO pid;
 RETURN jsonb_build_object('id',pid);
END $$;

CREATE TABLE public.team_tenup_final_previews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
 equipe_id uuid NOT NULL REFERENCES public.team_equipes(id) ON DELETE CASCADE,
 source_url text NOT NULL,
 payload jsonb,
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.team_tenup_final_previews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_tenup_final_previews FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.team_tenup_final_previews TO service_role;

-- Droits et quota de lecture ; renvoie le lien de la poule que l'Edge transmet au worker.
CREATE FUNCTION public.team_tenup_final_begin(p_club uuid,p_equipe uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t team_equipes; pid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT can_manage_club_content(p_club) THEN RAISE EXCEPTION 'Administration du club requise.' USING ERRCODE='42501'; END IF;
 SELECT * INTO t FROM team_equipes WHERE id=p_equipe AND club_id=p_club;
 IF t.id IS NULL THEN RAISE EXCEPTION 'Équipe introuvable.'; END IF;
 IF t.tenup_team_id IS NULL OR t.tenup_source_url IS NULL THEN
  RAISE EXCEPTION 'Cette équipe n’a pas été importée de Ten’Up : saisissez sa phase finale à la main.'; END IF;
 PERFORM team_tenup_read_begin(p_club);
 DELETE FROM team_tenup_final_previews WHERE actor_id=auth.uid() AND created_at<now()-interval '1 day';
 INSERT INTO team_tenup_final_previews(actor_id,club_id,equipe_id,source_url)
 VALUES(auth.uid(),p_club,p_equipe,t.tenup_source_url) RETURNING id INTO pid;
 RETURN jsonb_build_object('id',pid,'url',t.tenup_source_url);
END $$;
REVOKE ALL ON FUNCTION public.team_tenup_final_begin(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.team_tenup_final_begin(uuid,uuid) TO authenticated;

CREATE FUNCTION public.team_tenup_final_apply(p_preview uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE preview team_tenup_final_previews; t team_equipes; tableau jsonb; item jsonb; r team_rencontres;
 stades text[]:=ARRAY['1/16','1/8','1/4','1/2','finale']; tours integer; first_tour integer; depart text; stade text;
 etape uuid; home boolean; side integer; opponent text; source_date date; matches integer;
 created integer:=0; updated integer:=0; eliminated boolean:=false; outcome jsonb;
BEGIN
 SELECT * INTO preview FROM team_tenup_final_previews WHERE id=p_preview AND actor_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Lecture introuvable.'; END IF;
 IF NOT can_manage_club_content(preview.club_id) THEN RAISE EXCEPTION 'Administration du club requise.' USING ERRCODE='42501'; END IF;
 IF preview.result IS NOT NULL THEN RETURN preview.result; END IF;
 IF preview.payload IS NULL OR preview.created_at<now()-interval '15 minutes' THEN
  RAISE EXCEPTION 'Lecture expirée ou incomplète. Relancez la synchronisation.'; END IF;
 SELECT * INTO t FROM team_equipes WHERE id=preview.equipe_id AND club_id=preview.club_id FOR UPDATE;
 IF t.id IS NULL OR t.tenup_team_id IS NULL OR t.tenup_source_url IS DISTINCT FROM preview.source_url THEN
  RAISE EXCEPTION 'L’équipe a changé. Relancez la synchronisation.'; END IF;

 -- Le tableau où joue l'équipe (même identifiant Ten'Up que dans la poule).
 SELECT count(*) INTO matches FROM jsonb_array_elements(preview.payload->'phases') p
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(p->'rencontres') x
   WHERE x->'equipe1'->>'id'=t.tenup_team_id OR x->'equipe2'->>'id'=t.tenup_team_id);
 IF matches=0 THEN
  outcome:=jsonb_build_object('status','absent');
  UPDATE team_tenup_final_previews SET result=outcome WHERE id=preview.id;
  RETURN outcome;
 END IF;
 IF matches>1 THEN RAISE EXCEPTION 'L’équipe figure dans plusieurs tableaux Ten’Up.'; END IF;
 SELECT p INTO tableau FROM jsonb_array_elements(preview.payload->'phases') p
  WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(p->'rencontres') x
   WHERE x->'equipe1'->>'id'=t.tenup_team_id OR x->'equipe2'->>'id'=t.tenup_team_id);
 tours:=(tableau->>'tours')::integer;
 IF tours IS NULL OR tours NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Tableau Ten’Up illisible.'; END IF;
 -- Tour n sur N : la finale est le tour N, les 1/2 le tour N-1, etc.
 SELECT min((x->>'tour')::integer) INTO first_tour FROM jsonb_array_elements(tableau->'rencontres') x
  WHERE x->'equipe1'->>'id'=t.tenup_team_id OR x->'equipe2'->>'id'=t.tenup_team_id;
 depart:=stades[5-tours+first_tour];
 IF depart IS NULL THEN RAISE EXCEPTION 'Tableau Ten’Up illisible.'; END IF;

 -- Qualification et étapes : du stade de départ à la finale. Une étape antérieure au départ
 -- (stade saisi à la main) est retirée si elle est vide.
 IF EXISTS(SELECT 1 FROM team_etapes e JOIN team_rencontres x ON x.etape_id=e.id
   WHERE e.equipe_id=t.id AND e.phase='finale' AND array_position(stades,e.stade_finale)<array_position(stades,depart)) THEN
  RAISE EXCEPTION 'Une rencontre de phase finale est saisie avant le stade de départ Ten’Up (%). Supprimez-la puis relancez.', depart;
 END IF;
 DELETE FROM team_etapes WHERE equipe_id=t.id AND phase='finale' AND array_position(stades,stade_finale)<array_position(stades,depart);
 INSERT INTO team_etapes(club_id,equipe_id,phase,stade_finale)
 SELECT t.club_id,t.id,'finale',s FROM unnest(stades[array_position(stades,depart):5]) s
  WHERE NOT EXISTS(SELECT 1 FROM team_etapes e WHERE e.equipe_id=t.id AND e.phase='finale' AND e.stade_finale=s);
 IF t.qualifiee IS DISTINCT FROM true OR t.stade_finale_depart IS DISTINCT FROM depart THEN
  UPDATE team_equipes SET qualifiee=true,stade_finale_depart=depart WHERE id=t.id;
 END IF;

 FOR item IN SELECT x FROM jsonb_array_elements(tableau->'rencontres') x
   WHERE x->'equipe1'->>'id'=t.tenup_team_id OR x->'equipe2'->>'id'=t.tenup_team_id
   ORDER BY (x->>'tour')::integer LOOP
  IF item->>'winner_id' IS NOT NULL AND item->>'winner_id'<>t.tenup_team_id THEN eliminated:=true; END IF;
  -- Adversaire pas encore connu : la rencontre sera créée à une prochaine synchro.
  CONTINUE WHEN item->'equipe1' IS NULL OR jsonb_typeof(item->'equipe1')<>'object'
   OR item->'equipe2' IS NULL OR jsonb_typeof(item->'equipe2')<>'object';
  IF item->>'home_id' IS NULL OR item->>'date' IS NULL
   OR item->>'url' !~ '^https://tenup[.]fft[.]fr/championnat/[0-9]+/division/[0-9]+/phase/[0-9]+/rencontre/[0-9]+$'
   OR split_part(item->>'url','/division/',1)<>split_part(t.tenup_source_url,'?',1) THEN
   RAISE EXCEPTION 'Rencontre de phase finale Ten’Up illisible.'; END IF;
  stade:=stades[5-tours+(item->>'tour')::integer];
  SELECT id INTO etape FROM team_etapes WHERE equipe_id=t.id AND phase='finale' AND stade_finale=stade;
  home:=item->>'home_id'=t.tenup_team_id;
  -- La feuille Ten'Up place l'équipe qui reçoit en premier (constaté en novembre 2026).
  side:=CASE WHEN home THEN 0 ELSE 1 END;
  opponent:=btrim(CASE WHEN item->'equipe1'->>'id'=t.tenup_team_id THEN item->'equipe2'->>'name' ELSE item->'equipe1'->>'name' END);
  source_date:=(item->>'date')::date;
  IF etape IS NULL OR opponent IS NULL OR opponent='' THEN RAISE EXCEPTION 'Rencontre de phase finale Ten’Up illisible.'; END IF;
  r:=NULL;
  SELECT * INTO r FROM team_rencontres WHERE etape_id=etape FOR UPDATE;
  IF r.id IS NULL THEN
   IF EXISTS(SELECT 1 FROM team_rencontres WHERE club_id=t.club_id AND tenup_url=item->>'url' AND tenup_side=side) THEN
    RAISE EXCEPTION 'La rencontre Ten’Up de % est déjà associée à une autre rencontre.', stade; END IF;
   INSERT INTO team_rencontres(club_id,etape_id,club_adverse,date_heure,domicile,tenup_url,tenup_side)
   VALUES(t.club_id,etape,opponent,(source_date+time '09:00') AT TIME ZONE 'Europe/Paris',home,item->>'url',side);
   created:=created+1;
  ELSIF r.tenup_url IS NOT NULL AND (r.tenup_url<>item->>'url' OR r.tenup_side IS DISTINCT FROM side) THEN
   RAISE EXCEPTION 'La rencontre de % est associée à une autre feuille Ten’Up.', stade;
  ELSIF r.tenup_url IS NULL OR r.club_adverse IS DISTINCT FROM opponent OR r.domicile IS DISTINCT FROM home
   OR (NOT r.date_manuelle AND (r.date_heure AT TIME ZONE 'Europe/Paris')::date IS DISTINCT FROM source_date) THEN
   -- Heure de Paris conservée ; jour du club conservé s'il l'a changé (date_manuelle).
   PERFORM set_config('app.tenup_sync','on',true);
   UPDATE team_rencontres SET tenup_url=item->>'url',tenup_side=side,club_adverse=opponent,domicile=home,
    date_heure=CASE WHEN date_manuelle THEN date_heure
     ELSE (source_date+(date_heure AT TIME ZONE 'Europe/Paris')::time) AT TIME ZONE 'Europe/Paris' END
   WHERE id=r.id;
   PERFORM set_config('app.tenup_sync','',true);
   updated:=updated+1;
  END IF;
 END LOOP;

 outcome:=jsonb_build_object('status','ok','phase',tableau->>'nom','depart',depart,
  'created',created,'updated',updated,'eliminated',eliminated);
 UPDATE team_tenup_final_previews SET result=outcome WHERE id=preview.id;
 RETURN outcome;
END $$;
REVOKE ALL ON FUNCTION public.team_tenup_final_apply(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.team_tenup_final_apply(uuid) TO authenticated;

COMMIT;
