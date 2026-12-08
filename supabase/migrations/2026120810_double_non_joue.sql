-- Double non joué quand la rencontre est déjà acquise (ex. 3-0 après les simples en 3S1D) :
-- Ten'Up ne publie pas ce double, et la rencontre doit pouvoir être confirmée sans lui.
--
-- * team_rencontre_complete(rencontre, spec) : tous les simples ont un résultat validé, chaque
--   ligne présente aussi, et les doubles absents ne peuvent plus changer le résultat (écart
--   acquis strictement supérieur à leurs points). Aucun simple ne peut manquer.
-- * team_match_command('confirm') et team_tenup_apply l'utilisent. La synchro accepte une
--   feuille sans ce double et supprime la ligne de double saisie dans l'app qui n'y figure pas
--   (refus si elle porte un live).
-- Fonctions reprises de 2026120240_sets_courts ; seules ces règles changent.
-- ROLLBACK : réappliquer team_match_command et team_tenup_apply de 2026120240,
--            puis DROP FUNCTION public.team_rencontre_complete(uuid,integer[]).
BEGIN;

CREATE OR REPLACE FUNCTION public.team_rencontre_complete(p_rencontre uuid,p_spec integer[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT p_spec IS NOT NULL AND invalid=0 AND simples=p_spec[1] AND doubles<=p_spec[2]
  AND (doubles=p_spec[2] OR abs(lead)>(p_spec[2]-doubles)*p_spec[3])
 FROM (SELECT
   count(*) FILTER (WHERE gagnant IS NULL OR confirmed_at IS NULL
    OR slot NOT BETWEEN 1 AND CASE WHEN match_type='simple' THEN p_spec[1] ELSE p_spec[2] END) AS invalid,
   count(*) FILTER (WHERE match_type='simple') AS simples,
   count(*) FILTER (WHERE match_type='double') AS doubles,
   coalesce(sum(CASE WHEN match_type='double' THEN p_spec[3] ELSE 1 END
    * CASE gagnant WHEN 'club' THEN 1 WHEN 'adverse' THEN -1 ELSE 0 END),0) AS lead
  FROM team_match_lines WHERE rencontre_id=p_rencontre) t
$$;
REVOKE ALL ON FUNCTION public.team_rencontre_complete(uuid,integer[]) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.team_match_command(p_club uuid,p_rencontre uuid,p_operation text,p_data jsonb,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r team_rencontres; l team_match_lines; m live_matches; c team_competitions; saved team_match_commands;
 spec integer[]; output jsonb; players jsonb; player jsonb; n integer; i integer; a integer; b integer; w text;
 wins_club integer:=0; wins_adv integer:=0; winner_value text; score_value text:=''; kind text; scores jsonb; s jsonb;
 line_id uuid; live_id uuid; mode_value live_set3_format; tb_at integer; set_max integer;
BEGIN
 IF NOT team_can_score(p_club) THEN RAISE EXCEPTION 'Accès membre requis.' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' THEN RAISE EXCEPTION 'Commande invalide.'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_request_id::text,0));
 SELECT * INTO saved FROM team_match_commands WHERE actor_id=auth.uid() AND request_id=p_request_id;
 IF FOUND THEN
  IF saved.club_id<>p_club OR saved.rencontre_id<>p_rencontre OR saved.operation<>p_operation OR saved.payload<>p_data THEN RAISE EXCEPTION 'Identifiant de commande déjà utilisé.'; END IF;
  RETURN saved.result;
 END IF;
 -- Lock order: live -> line -> encounter (also used by the Live invalidation trigger).
 IF p_operation='confirm' THEN
  PERFORM 1 FROM live_matches WHERE team_rencontre_id=p_rencontre AND club_id=p_club ORDER BY id FOR UPDATE;
  PERFORM 1 FROM team_match_lines WHERE rencontre_id=p_rencontre AND club_id=p_club ORDER BY id FOR UPDATE;
 ELSIF p_operation<>'create' THEN
  line_id:=(p_data->>'id')::uuid;
  SELECT live_match_id INTO live_id FROM team_match_lines WHERE id=line_id AND rencontre_id=p_rencontre AND club_id=p_club;
  IF NOT FOUND THEN RAISE EXCEPTION 'Match introuvable.'; END IF;
  IF live_id IS NOT NULL THEN SELECT * INTO m FROM live_matches WHERE id=live_id AND club_id=p_club FOR UPDATE; END IF;
  SELECT * INTO l FROM team_match_lines WHERE id=line_id AND rencontre_id=p_rencontre AND club_id=p_club FOR UPDATE;
  IF l.revision IS DISTINCT FROM (p_data->>'revision')::integer OR l.live_match_id IS DISTINCT FROM live_id THEN
   RAISE EXCEPTION 'Le match a changé. Rechargez la rencontre avant de réessayer.' USING ERRCODE='40001'; END IF;
  IF live_id IS NOT NULL AND m.revision IS DISTINCT FROM (p_data->>'live_revision')::integer THEN
   RAISE EXCEPTION 'Le live a changé. Rechargez son score avant de réessayer.' USING ERRCODE='40001'; END IF;
 END IF;
 SELECT * INTO r FROM team_rencontres WHERE id=p_rencontre AND club_id=p_club FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rencontre introuvable.'; END IF;
 IF NOT team_can_score(p_club) THEN RAISE EXCEPTION 'Accès membre requis.' USING ERRCODE='42501'; END IF;
 SELECT comp.* INTO c FROM team_etapes e JOIN team_equipes t ON t.id=e.equipe_id AND t.club_id=e.club_id
 JOIN team_competitions comp ON comp.id=t.competition_id AND comp.club_id=t.club_id WHERE e.id=r.etape_id AND e.club_id=p_club;
 IF NOT FOUND THEN RAISE EXCEPTION 'Compétition introuvable.'; END IF;
 spec:=team_format_spec(c.format);
 IF r.wo THEN RAISE EXCEPTION 'Cette rencontre est déclarée WO. Corrigez-la dans son administration avant de composer les matchs.'; END IF;

 IF p_operation='create' THEN
  IF p_data->>'match_type' NOT IN ('simple','double') OR p_data->>'match_type' IS NULL THEN RAISE EXCEPTION 'Type de match invalide.'; END IF;
  n:=CASE WHEN p_data->>'match_type'='double' THEN 2 ELSE 1 END;
  FOREACH kind IN ARRAY ARRAY['joueurs_club','joueurs_adverse'] LOOP
   players:=p_data->kind;
   IF jsonb_typeof(players) IS DISTINCT FROM 'array' OR jsonb_array_length(players)<>n THEN RAISE EXCEPTION 'Composition incomplète.'; END IF;
   FOR player IN SELECT value FROM jsonb_array_elements(players) LOOP
    IF length(btrim(coalesce(player->>'prenom','')||' '||coalesce(player->>'nom','')))=0 OR length(player::text)>1000
      OR length(btrim(coalesce(player->>'classement','')))=0 THEN RAISE EXCEPTION 'Nom et classement requis.'; END IF;
    IF kind='joueurs_club' AND player->>'member_id' IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM club_members WHERE club_id=p_club AND user_id=(player->>'member_id')::uuid) THEN RAISE EXCEPTION 'Membre du club introuvable.'; END IF;
   END LOOP;
  END LOOP;
  INSERT INTO team_match_lines(club_id,rencontre_id,match_type,slot,joueurs_club,joueurs_adverse)
   VALUES(p_club,p_rencontre,p_data->>'match_type',(p_data->>'slot')::integer,p_data->'joueurs_club',p_data->'joueurs_adverse') RETURNING * INTO l;
 ELSIF p_operation='resolve_rule' THEN
  IF l.set3_format IS NOT NULL THEN RAISE EXCEPTION 'La règle est déjà définie.'; END IF;
  mode_value:=(p_data->>'set3_format')::live_set3_format;
  IF mode_value IS NULL OR (l.match_type='double' AND mode_value<>'super_tiebreak') THEN RAISE EXCEPTION 'Règle invalide.'; END IF;
  IF live_id IS NOT NULL THEN
   IF m.set3_format IS NOT NULL AND m.set3_format<>mode_value THEN RAISE EXCEPTION 'Le live possède déjà une autre règle.'; END IF;
   UPDATE live_matches SET set3_format=mode_value WHERE id=live_id;
  END IF;
  UPDATE team_match_lines SET set3_format=mode_value WHERE id=l.id RETURNING * INTO l;
 ELSIF p_operation='start_live' THEN
  IF l.set3_format IS NULL THEN RAISE EXCEPTION 'Précisez la règle de ce match historique avant de lancer le live.'; END IF;
  IF l.result_kind='wo' THEN RAISE EXCEPTION 'Corrigez le résultat WO avant de lancer le live.'; END IF;
  IF live_id IS NULL THEN
   IF l.score IS NOT NULL AND jsonb_array_length(l.sets)=0 THEN RAISE EXCEPTION 'Vérifiez le score historique dans Saisir le résultat avant de lancer le live.'; END IF;
   INSERT INTO live_matches(club_id,match_date,match_type,j1_prenom,j1_nom,j1_classement,j1_club,j2_prenom,j2_nom,j2_classement,j2_club,
    j3_prenom,j3_nom,j3_classement,j4_prenom,j4_nom,j4_classement,set3_format,set_games,team_match_line_id,team_rencontre_id,status,scored_by,started_at,
    set1_j1,set1_j2,set1_tb_j1,set1_tb_j2,set2_j1,set2_j2,set2_tb_j1,set2_tb_j2,set3_j1,set3_j2,set3_tb_j1,set3_tb_j2)
   VALUES(p_club,(r.date_heure AT TIME ZONE 'Europe/Paris')::date,l.match_type::live_match_type,
    coalesce(l.joueurs_club->0->>'prenom',''),coalesce(l.joueurs_club->0->>'nom',''),coalesce(l.joueurs_club->0->>'classement','NC'),(SELECT name FROM clubs WHERE id=p_club),
    coalesce(l.joueurs_adverse->0->>'prenom',''),coalesce(l.joueurs_adverse->0->>'nom',''),coalesce(l.joueurs_adverse->0->>'classement','NC'),r.club_adverse,
    l.joueurs_club->1->>'prenom',l.joueurs_club->1->>'nom',l.joueurs_club->1->>'classement',l.joueurs_adverse->1->>'prenom',l.joueurs_adverse->1->>'nom',l.joueurs_adverse->1->>'classement',
    l.set3_format,l.set_games,l.id,r.id,'live',auth.uid(),now(),
    (l.sets->0->>'club')::smallint,(l.sets->0->>'adverse')::smallint,(l.sets->0->>'tb_club')::smallint,(l.sets->0->>'tb_adverse')::smallint,
    (l.sets->1->>'club')::smallint,(l.sets->1->>'adverse')::smallint,(l.sets->1->>'tb_club')::smallint,(l.sets->1->>'tb_adverse')::smallint,
    (l.sets->2->>'club')::smallint,(l.sets->2->>'adverse')::smallint,(l.sets->2->>'tb_club')::smallint,(l.sets->2->>'tb_adverse')::smallint) RETURNING * INTO m;
   UPDATE team_match_lines SET live_match_id=m.id,gagnant=NULL,confirmed_at=NULL,result_kind=NULL WHERE id=l.id RETURNING * INTO l;
  ELSE
   IF m.set3_format IS DISTINCT FROM l.set3_format THEN
    IF m.set3_format IS NOT NULL THEN RAISE EXCEPTION 'La règle du live diffère de celle du match.'; END IF;
    UPDATE live_matches SET set3_format=l.set3_format WHERE id=m.id RETURNING * INTO m;
   END IF;
   IF m.set_games<>l.set_games THEN RAISE EXCEPTION 'La longueur des sets du live diffère de celle du match.'; END IF;
   -- Opening an existing live never steals it or reopens a completed match.
   IF m.status='pending' THEN UPDATE live_matches SET status='live',scored_by=auth.uid(),started_at=coalesce(started_at,now()) WHERE id=m.id RETURNING * INTO m; END IF;
  END IF;
 ELSIF p_operation='result' THEN
  kind:=p_data->>'kind'; scores:=p_data->'sets';
  -- Sets courts (3 ou 4 jeux) : jeu décisif à (N-1)/(N-1), set clos à N-(N-1).
  tb_at:=CASE WHEN l.set_games=6 THEN 6 ELSE l.set_games-1 END; set_max:=tb_at+1;
  IF kind IS NULL OR kind NOT IN ('normal','wo','retired') OR jsonb_typeof(scores) IS DISTINCT FROM 'array' OR jsonb_array_length(scores)>3 THEN RAISE EXCEPTION 'Résultat invalide.'; END IF;
  IF kind='normal' AND l.set3_format IS NULL THEN RAISE EXCEPTION 'Précisez la règle du troisième set.'; END IF;
  IF kind='wo' AND jsonb_array_length(scores)<>0 THEN RAISE EXCEPTION 'Un WO ne comporte pas de score.'; END IF;
  FOR i IN 0..jsonb_array_length(scores)-1 LOOP
   s:=scores->i;
   IF jsonb_typeof(s->'club') IS DISTINCT FROM 'number' OR jsonb_typeof(s->'adverse') IS DISTINCT FROM 'number'
    OR (s->>'club') !~ '^[0-9]+$' OR (s->>'adverse') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Score numérique entier requis.'; END IF;
   a:=(s->>'club')::integer; b:=(s->>'adverse')::integer;
   IF a>32767 OR b>32767 OR (i<2 AND greatest(a,b)>set_max) OR (i=2 AND l.set3_format='normal' AND greatest(a,b)>set_max) THEN RAISE EXCEPTION 'Score hors limites.'; END IF;
   IF wins_club=2 OR wins_adv=2 OR (i=2 AND (wins_club<>1 OR wins_adv<>1)) THEN RAISE EXCEPTION 'Sets incohérents.'; END IF;
   w:=team_set_winner(a,b,i=2 AND l.set3_format='super_tiebreak',l.set_games);
   IF w IS NULL AND (kind='normal' OR i<jsonb_array_length(scores)-1) THEN RAISE EXCEPTION 'Set incomplet ou invalide.'; END IF;
   IF w IS NULL AND kind='retired' AND NOT (
    CASE WHEN i=2 AND l.set3_format='super_tiebreak' THEN greatest(a,b)<10 OR abs(a-b)<=1
    WHEN l.set_games=6 THEN greatest(a,b)<=5 OR (greatest(a,b)=6 AND least(a,b)>=5)
    ELSE greatest(a,b)<=tb_at END
   ) THEN RAISE EXCEPTION 'Score impossible au moment de l’abandon.'; END IF;
   IF w='club' THEN wins_club:=wins_club+1; ELSIF w='adverse' THEN wins_adv:=wins_adv+1; END IF;
   IF s->>'tb_club' IS NOT NULL OR s->>'tb_adverse' IS NOT NULL THEN
    IF s->>'tb_club' IS NULL OR s->>'tb_adverse' IS NULL OR (s->>'tb_club') !~ '^[0-9]+$' OR (s->>'tb_adverse') !~ '^[0-9]+$'
     OR greatest((s->>'tb_club')::integer,(s->>'tb_adverse')::integer)>32767
     OR (i=2 AND l.set3_format='super_tiebreak') THEN RAISE EXCEPTION 'Tie-break incohérent.'; END IF;
    IF a=tb_at AND b=tb_at AND kind='retired' THEN
     IF NOT (greatest((s->>'tb_club')::integer,(s->>'tb_adverse')::integer)<7 OR abs((s->>'tb_club')::integer-(s->>'tb_adverse')::integer)<=1) THEN RAISE EXCEPTION 'Tie-break déjà terminé.'; END IF;
    ELSIF greatest(a,b)<>set_max OR least(a,b)<>tb_at
     OR NOT ((greatest((s->>'tb_club')::integer,(s->>'tb_adverse')::integer)=7 AND least((s->>'tb_club')::integer,(s->>'tb_adverse')::integer)<=5)
       OR (greatest((s->>'tb_club')::integer,(s->>'tb_adverse')::integer)>7 AND abs((s->>'tb_club')::integer-(s->>'tb_adverse')::integer)=2))
     OR (a>b) IS DISTINCT FROM ((s->>'tb_club')::integer>(s->>'tb_adverse')::integer) THEN RAISE EXCEPTION 'Tie-break incohérent.'; END IF;
   END IF;
   score_value:=score_value||CASE WHEN i>0 THEN ' ' ELSE '' END||a||'-'||b;
  END LOOP;
  IF kind='normal' THEN
   IF wins_club<>2 AND wins_adv<>2 THEN RAISE EXCEPTION 'Un vainqueur est requis.'; END IF;
   winner_value:=CASE WHEN wins_club=2 THEN 'club' ELSE 'adverse' END;
  ELSE
   winner_value:=p_data->>'winner';
   IF winner_value IS NULL OR winner_value NOT IN ('club','adverse') THEN RAISE EXCEPTION 'Indiquez le vainqueur.'; END IF;
   IF kind='retired' AND (wins_club=2 OR wins_adv=2) THEN RAISE EXCEPTION 'Le score indique un match déjà terminé.'; END IF;
   score_value:=btrim(score_value||' '||CASE WHEN kind='wo' THEN 'WO' ELSE 'AB.' END);
  END IF;
  IF live_id IS NOT NULL THEN
   UPDATE live_matches SET
    set1_j1=(scores->0->>'club')::smallint,set1_j2=(scores->0->>'adverse')::smallint,set1_tb_j1=(scores->0->>'tb_club')::smallint,set1_tb_j2=(scores->0->>'tb_adverse')::smallint,
    set2_j1=(scores->1->>'club')::smallint,set2_j2=(scores->1->>'adverse')::smallint,set2_tb_j1=(scores->1->>'tb_club')::smallint,set2_tb_j2=(scores->1->>'tb_adverse')::smallint,
    set3_j1=(scores->2->>'club')::smallint,set3_j2=(scores->2->>'adverse')::smallint,set3_tb_j1=(scores->2->>'tb_club')::smallint,set3_tb_j2=(scores->2->>'tb_adverse')::smallint,
    status='finished',winner=CASE WHEN winner_value='club' THEN 'j1' ELSE 'j2' END::live_match_winner,
    retired_player=CASE WHEN kind='retired' THEN CASE WHEN winner_value='club' THEN 'j2' ELSE 'j1' END::live_match_winner ELSE NULL END,
    finished_at=coalesce(finished_at,now()),scored_by=auth.uid() WHERE id=m.id;
   UPDATE live_matches SET team_result_confirmed=true WHERE id=m.id;
  END IF;
  UPDATE team_match_lines SET gagnant=winner_value,score=score_value,sets=scores,result_kind=kind,confirmed_at=now() WHERE id=l.id RETURNING * INTO l;
 ELSIF p_operation='confirm' THEN
  IF r.revision IS DISTINCT FROM (p_data->>'revision')::integer THEN RAISE EXCEPTION 'La rencontre a changé. Vérifiez le récapitulatif.' USING ERRCODE='40001'; END IF;
  IF NOT team_rencontre_complete(r.id,spec) THEN
   RAISE EXCEPTION 'Tous les matchs prévus doivent avoir un résultat validé, WO compris. Seul un double sans enjeu peut ne pas être joué.'; END IF;
  UPDATE team_rencontres SET confirmed_at=now(),confirmed_by=auth.uid(),revision=revision+1 WHERE id=r.id;
 ELSE RAISE EXCEPTION 'Commande inconnue.';
 END IF;
 output:=jsonb_build_object('id',l.id,'live_match_id',coalesce(l.live_match_id,m.id),'rencontre_id',r.id);
 INSERT INTO team_match_commands(actor_id,request_id,club_id,rencontre_id,operation,payload,result)
 VALUES(auth.uid(),p_request_id,p_club,p_rencontre,p_operation,p_data,output);
 RETURN output;
END $$;

CREATE OR REPLACE FUNCTION public.team_tenup_apply(p_preview uuid,p_side integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE preview team_tenup_previews; r team_rencontres; l team_match_lines; m live_matches; comp team_competitions;
 item jsonb; aplayers jsonb; bplayers jsonb; scores jsonb; response jsonb; source_date date; opponent text;
 spec integer[]; imported integer:=0; source_club integer:=0; source_adv integer:=0;
 wins_a integer; wins_b integer; setrow jsonb; i integer; winner text; mode live_set3_format;
 expected_count integer; line_id uuid; retired text; forfeited text; played_date date; games smallint;
BEGIN
 SELECT * INTO preview FROM team_tenup_previews WHERE id=p_preview AND actor_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Aperçu introuvable.'; END IF;
 IF NOT team_can_score(preview.club_id) THEN RAISE EXCEPTION 'Accès membre requis.' USING ERRCODE='42501'; END IF;
 IF p_side IS NULL OR p_side NOT IN (0,1) THEN RAISE EXCEPTION 'Choisissez votre équipe.'; END IF;
 IF preview.result IS NOT NULL THEN
  IF preview.applied_side<>p_side THEN RAISE EXCEPTION 'Cet aperçu a déjà été validé pour une autre équipe.'; END IF;
  RETURN preview.result;
 END IF;
 IF preview.expires_at<now() OR preview.payload IS NULL THEN RAISE EXCEPTION 'Aperçu expiré ou indisponible. Relancez la synchronisation.'; END IF;
 -- Same order as team_match_command and live-score writes.
 PERFORM 1 FROM live_matches WHERE team_rencontre_id=preview.rencontre_id AND club_id=preview.club_id ORDER BY id FOR UPDATE;
 PERFORM 1 FROM team_match_lines WHERE rencontre_id=preview.rencontre_id AND club_id=preview.club_id ORDER BY id FOR UPDATE;
 SELECT * INTO r FROM team_rencontres WHERE id=preview.rencontre_id AND club_id=preview.club_id FOR UPDATE;
 IF NOT team_can_score(preview.club_id) THEN RAISE EXCEPTION 'Accès membre requis.' USING ERRCODE='42501'; END IF;
 IF r.revision IS DISTINCT FROM preview.revision THEN RAISE EXCEPTION 'La rencontre a changé. Relancez la synchronisation.' USING ERRCODE='PT409'; END IF;
 IF r.wo THEN RAISE EXCEPTION 'Cette rencontre est déclarée WO.'; END IF;
 IF r.tenup_url IS NOT NULL AND (r.tenup_url<>preview.source_url OR r.tenup_side IS DISTINCT FROM p_side) THEN
  RAISE EXCEPTION 'La feuille ou l’équipe ne correspond pas à la précédente synchronisation.'; END IF;
 source_date:=(preview.payload->>'date')::date;
 opponent:=nullif(btrim(preview.payload->'teams'->>(1-p_side)),'');
 IF source_date IS NULL OR opponent IS NULL THEN RAISE EXCEPTION 'La feuille Ten’Up est incomplète.'; END IF;
 SELECT c.* INTO comp FROM team_etapes e JOIN team_equipes t ON t.id=e.equipe_id AND t.club_id=e.club_id
 JOIN team_competitions c ON c.id=t.competition_id AND c.club_id=t.club_id WHERE e.id=r.etape_id AND e.club_id=r.club_id;
 spec:=team_format_spec(comp.format);
 -- Tous les simples ; un double sans enjeu peut manquer (non joué, absent de la feuille) :
 -- la confirmation vérifie que le résultat était acquis (team_rencontre_complete).
 IF spec IS NULL OR jsonb_typeof(preview.payload->'lines') IS DISTINCT FROM 'array'
  OR (SELECT count(*) FROM jsonb_array_elements(preview.payload->'lines') v WHERE v->>'match_type'='simple')<>spec[1]
  OR (SELECT count(*) FROM jsonb_array_elements(preview.payload->'lines') v WHERE v->>'match_type'='double')>spec[2] THEN
  RAISE EXCEPTION 'Le format Ten’Up ne correspond pas à la compétition.'; END IF;
 expected_count:=jsonb_array_length(preview.payload->'lines');
 IF (SELECT count(DISTINCT ((v->>'match_type')||':'||(v->>'slot'))) FROM jsonb_array_elements(preview.payload->'lines') v)<>expected_count THEN
  RAISE EXCEPTION 'La feuille contient des matchs en double.'; END IF;
 -- Adversaire officiel ; date officielle (heure de Paris conservée) sauf si le
 -- club a changé le jour de la rencontre (date_manuelle) : les capitaines
 -- s'accordent souvent sur une autre date sans mettre Ten'Up à jour.
 IF (NOT r.date_manuelle AND (r.date_heure AT TIME ZONE 'Europe/Paris')::date IS DISTINCT FROM source_date) OR r.club_adverse IS DISTINCT FROM opponent THEN
  PERFORM set_config('app.tenup_sync','on',true);
  UPDATE team_rencontres SET date_heure=CASE WHEN date_manuelle THEN date_heure
    ELSE (source_date+(date_heure AT TIME ZONE 'Europe/Paris')::time) AT TIME ZONE 'Europe/Paris' END,
   club_adverse=opponent WHERE id=r.id RETURNING * INTO r;
  PERFORM set_config('app.tenup_sync','',true);
 END IF;
 played_date:=(r.date_heure AT TIME ZONE 'Europe/Paris')::date;
 FOR item IN SELECT value FROM jsonb_array_elements(preview.payload->'lines') LOOP
  IF item->>'match_type' IS NULL OR item->>'match_type' NOT IN ('simple','double') OR (item->>'slot')::integer IS NULL OR
   (item->>'slot')::integer NOT BETWEEN 1 AND (CASE WHEN item->>'match_type'='simple' THEN spec[1] ELSE spec[2] END) THEN
   RAISE EXCEPTION 'Les places des matchs ne correspondent pas à la compétition.'; END IF;
  -- Abandon : côté (a/b) du joueur qui abandonne ; le dernier set peut être inachevé.
  retired:=item->>'retired';
  IF retired IS NOT NULL AND retired NOT IN ('a','b') THEN RAISE EXCEPTION 'Un résultat Ten’Up n’est pas reconnu.'; END IF;
  -- Forfait : côté (a/b) qui déclare forfait ; aucun jeu, ni abandon.
  forfeited:=item->>'forfeited';
  IF forfeited IS NOT NULL AND (forfeited NOT IN ('a','b') OR retired IS NOT NULL OR jsonb_array_length(item->'sets')<>0) THEN
   RAISE EXCEPTION 'Un résultat Ten’Up n’est pas reconnu.'; END IF;
  aplayers:=item->CASE WHEN p_side=0 THEN 'players_a' ELSE 'players_b' END;
  bplayers:=item->CASE WHEN p_side=0 THEN 'players_b' ELSE 'players_a' END;
  SELECT coalesce(jsonb_agg(jsonb_build_object('club',s->CASE WHEN p_side=0 THEN 'a' ELSE 'b' END,
   'adverse',s->CASE WHEN p_side=0 THEN 'b' ELSE 'a' END,
   'tb_club',s->CASE WHEN p_side=0 THEN 'tb_a' ELSE 'tb_b' END,
   'tb_adverse',s->CASE WHEN p_side=0 THEN 'tb_b' ELSE 'tb_a' END) ORDER BY ord),'[]') INTO scores
   FROM jsonb_array_elements(item->'sets') WITH ORDINALITY x(s,ord);
  mode:=CASE WHEN item->>'match_type'='double' THEN 'super_tiebreak'::live_set3_format ELSE comp.singles_set3_format END;
  games:=CASE WHEN item->>'match_type'='double' THEN comp.doubles_set_games ELSE comp.singles_set_games END;
  IF mode IS NULL THEN RAISE EXCEPTION 'Renseignez le troisième set des simples dans la compétition.'; END IF;
  wins_a:=0; wins_b:=0; i:=0;
  FOR setrow IN SELECT value FROM jsonb_array_elements(scores) LOOP
   winner:=team_set_winner((setrow->>'club')::integer,(setrow->>'adverse')::integer,i=2 AND mode='super_tiebreak',games);
   IF (winner IS NULL AND (retired IS NULL OR i<jsonb_array_length(scores)-1)) OR i>2 OR wins_a=2 OR wins_b=2 THEN RAISE EXCEPTION 'Un score Ten’Up est incomplet ou incompatible avec les règles de la compétition.'; END IF;
   IF winner='club' THEN wins_a:=wins_a+1; ELSIF winner='adverse' THEN wins_b:=wins_b+1; END IF; i:=i+1;
  END LOOP;
  IF forfeited IS NOT NULL THEN
   winner:=CASE WHEN (forfeited='a')=(p_side=0) THEN 'adverse' ELSE 'club' END;
  ELSIF retired IS NULL THEN
   IF wins_a<>2 AND wins_b<>2 THEN RAISE EXCEPTION 'La feuille Ten’Up contient un match non terminé.'; END IF;
   winner:=CASE WHEN wins_a=2 THEN 'club' ELSE 'adverse' END;
  ELSE
   IF wins_a=2 OR wins_b=2 THEN RAISE EXCEPTION 'Un score Ten’Up est incomplet ou incompatible avec les règles de la compétition.'; END IF;
   winner:=CASE WHEN (retired='a')=(p_side=0) THEN 'adverse' ELSE 'club' END;
  END IF;
  IF winner='club' THEN source_club:=source_club+CASE WHEN item->>'match_type'='double' THEN spec[3] ELSE 1 END;
  ELSE source_adv:=source_adv+CASE WHEN item->>'match_type'='double' THEN spec[3] ELSE 1 END; END IF;
  SELECT * INTO l FROM team_match_lines WHERE rencontre_id=r.id AND club_id=r.club_id AND match_type=item->>'match_type' AND slot=(item->>'slot')::integer;
  IF NOT FOUND THEN
   response:=team_match_command(r.club_id,r.id,'create',jsonb_build_object('match_type',item->>'match_type','slot',item->'slot','joueurs_club',aplayers,'joueurs_adverse',bplayers),gen_random_uuid());
   line_id:=(response->>'id')::uuid;
   SELECT * INTO l FROM team_match_lines WHERE id=line_id;
  ELSE
   -- Composition officielle ; le lien membre suit le même joueur.
   SELECT coalesce(jsonb_agg(p||coalesce((SELECT jsonb_build_object('member_id',q->'member_id') FROM jsonb_array_elements(l.joueurs_club) q
     WHERE q->>'member_id' IS NOT NULL AND team_tenup_players_key(jsonb_build_array(q))=team_tenup_players_key(jsonb_build_array(p)) LIMIT 1),'{}') ORDER BY ord),'[]')
    INTO aplayers FROM jsonb_array_elements(aplayers) WITH ORDINALITY x(p,ord);
   UPDATE team_match_lines SET joueurs_club=aplayers,joueurs_adverse=bplayers,set3_format=coalesce(set3_format,mode)
    WHERE id=l.id AND (joueurs_club IS DISTINCT FROM aplayers OR joueurs_adverse IS DISTINCT FROM bplayers OR set3_format IS NULL);
   IF l.live_match_id IS NOT NULL THEN
    UPDATE live_matches SET match_date=played_date,j2_club=opponent,
     j1_prenom=coalesce(aplayers->0->>'prenom',''),j1_nom=coalesce(aplayers->0->>'nom',''),j1_classement=coalesce(aplayers->0->>'classement','NC'),
     j2_prenom=coalesce(bplayers->0->>'prenom',''),j2_nom=coalesce(bplayers->0->>'nom',''),j2_classement=coalesce(bplayers->0->>'classement','NC'),
     j3_prenom=aplayers->1->>'prenom',j3_nom=aplayers->1->>'nom',j3_classement=aplayers->1->>'classement',
     j4_prenom=bplayers->1->>'prenom',j4_nom=bplayers->1->>'nom',j4_classement=bplayers->1->>'classement'
     WHERE id=l.live_match_id;
   END IF;
   -- Les mises à jour ci-dessus changent les révisions (ligne et live).
   SELECT * INTO l FROM team_match_lines WHERE id=l.id;
  END IF;
  IF l.set3_format IS DISTINCT FROM mode THEN RAISE EXCEPTION 'La règle conservée avec un match diffère de la compétition. Vérifiez ce match manuellement.'; END IF;
  IF l.set_games IS DISTINCT FROM games THEN RAISE EXCEPTION 'La longueur des sets conservée avec un match diffère de la compétition. Vérifiez ce match manuellement.'; END IF;
  IF l.live_match_id IS NOT NULL THEN SELECT * INTO m FROM live_matches WHERE id=l.live_match_id; END IF;
  PERFORM team_match_command(r.club_id,r.id,'result',jsonb_build_object('id',l.id,'revision',l.revision,'kind',CASE WHEN forfeited IS NOT NULL THEN 'wo' WHEN retired IS NOT NULL THEN 'retired' ELSE 'normal' END,'sets',scores)||
   CASE WHEN retired IS NOT NULL OR forfeited IS NOT NULL THEN jsonb_build_object('winner',winner) ELSE '{}' END||
   CASE WHEN l.live_match_id IS NOT NULL THEN jsonb_build_object('live_revision',m.revision) ELSE '{}' END,gen_random_uuid());
  imported:=imported+1;
 END LOOP;
 -- Double absent de la feuille (non joué) : la ligne saisie dans l'app disparaît, sauf si elle porte un live.
 IF EXISTS(SELECT 1 FROM team_match_lines x WHERE x.rencontre_id=r.id AND x.club_id=r.club_id AND x.live_match_id IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(preview.payload->'lines') v WHERE v->>'match_type'=x.match_type AND (v->>'slot')::integer=x.slot)) THEN
  RAISE EXCEPTION 'Un match suivi en direct dans l’app est absent de la feuille Ten’Up. Vérifiez-le manuellement.'; END IF;
 DELETE FROM team_match_lines x WHERE x.rencontre_id=r.id AND x.club_id=r.club_id
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(preview.payload->'lines') v WHERE v->>'match_type'=x.match_type AND (v->>'slot')::integer=x.slot);
 IF source_club IS DISTINCT FROM (preview.payload->'scores'->>p_side)::integer OR source_adv IS DISTINCT FROM (preview.payload->'scores'->>(1-p_side))::integer THEN
  RAISE EXCEPTION 'Le total Ten’Up ne correspond pas aux matchs ou au barème de la compétition.'; END IF;
 SELECT * INTO r FROM team_rencontres WHERE id=r.id;
 PERFORM team_match_command(r.club_id,r.id,'confirm',jsonb_build_object('revision',r.revision),gen_random_uuid());
 UPDATE team_rencontres SET tenup_url=preview.source_url,tenup_side=p_side,tenup_synced_at=now() WHERE id=r.id;
 response:=jsonb_build_object('imported',imported,'preserved',0,'notes','[]'::jsonb,'confirmed',true);
 UPDATE team_tenup_previews SET result=response,applied_side=p_side WHERE id=preview.id;
 RETURN response;
END $$;

REVOKE ALL ON FUNCTION public.team_match_command(uuid,uuid,text,jsonb,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.team_match_command(uuid,uuid,text,jsonb,uuid) TO authenticated;
COMMIT;
