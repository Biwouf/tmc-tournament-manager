-- Interview d'après-match : le contexte de la rencontre par équipes transmis à Claude est le
-- score au moment où le match s'est terminé, avec ses points en jeu (docs/specs/INTERVIEWS.md §3).
-- Avant : le score final de la rencontre, lu à l'ouverture de l'interview → « point décisif »
-- pour le premier match terminé d'une rencontre gagnée 5-0.
-- Les autres clés de facts sont inchangées ; score_club/score_adverse disparaissent de team.

CREATE OR REPLACE FUNCTION public.interview_gen_begin(p_id uuid,p_global_daily_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i live_interviews; m live_matches; team jsonb; line team_match_lines; spec integer[]; w integer; line_at timestamptz; history jsonb; team_lines jsonb; previous jsonb;
BEGIN
  SELECT * INTO i FROM live_interviews WHERE id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Interview introuvable.' USING ERRCODE='P0002'; END IF;
  IF i.member_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Cette interview ne t''est pas destinée.' USING ERRCODE='42501';
  END IF;
  IF i.status='ready' THEN RETURN jsonb_build_object('status','ready','questions',i.questions); END IF;
  IF i.status<>'pending' OR i.expires_at<=now()
     OR NOT EXISTS(SELECT 1 FROM clubs WHERE id=i.club_id AND status='active') THEN
    RAISE EXCEPTION 'Cette interview n''est plus disponible.' USING ERRCODE='P0002';
  END IF;
  IF i.gen_attempts>=3 THEN
    RAISE EXCEPTION 'Les questions n''ont pas pu être préparées. Réessaie plus tard.' USING ERRCODE='PT429';
  END IF;
  IF (SELECT count(*) FROM live_interviews WHERE generated_at>now()-interval '1 day')
     >=greatest(coalesce(p_global_daily_limit,0),0) THEN
    RAISE EXCEPTION 'Les interviews sont momentanément indisponibles. Réessaie demain.' USING ERRCODE='PT429';
  END IF;
  UPDATE live_interviews SET gen_attempts=gen_attempts+1 WHERE id=p_id;
  SELECT * INTO m FROM live_matches WHERE id=i.live_match_id;

  -- Rencontre par équipes : le score AU MOMENT où ce match s'est terminé (lignes confirmées
  -- avant la sienne), pas le score final, inconnu du joueur et parfois déjà différent quand il
  -- ouvre l'interview. Points pondérés comme refresh_team_result (double = spec[3]).
  IF m.team_rencontre_id IS NOT NULL THEN
    SELECT * INTO line FROM team_match_lines WHERE id=m.team_match_line_id AND rencontre_id=m.team_rencontre_id;
    line_at:=coalesce(line.confirmed_at,m.finished_at,now());
    SELECT team_format_spec(c.format),jsonb_build_object('club_adverse',r.club_adverse,'competition',c.nom,'equipe',q.numero)
    INTO spec,team FROM team_rencontres r
      LEFT JOIN team_etapes e ON e.id=r.etape_id LEFT JOIN team_equipes q ON q.id=e.equipe_id
      LEFT JOIN team_competitions c ON c.id=q.competition_id
    WHERE r.id=m.team_rencontre_id AND r.club_id=i.club_id;
    w:=coalesce(spec[3],1);
    SELECT team||jsonb_build_object(
      'points_total',spec[1]+spec[2]*spec[3],
      'matchs_avant',count(*),
      'club_avant',coalesce(sum(CASE WHEN x.match_type='double' THEN w ELSE 1 END) FILTER(WHERE x.gagnant='club'),0),
      'adverse_avant',coalesce(sum(CASE WHEN x.match_type='double' THEN w ELSE 1 END) FILTER(WHERE x.gagnant='adverse'),0),
      'ligne_gagnant',line.gagnant,
      'ligne_points',CASE WHEN line.match_type='double' THEN w ELSE 1 END)
    INTO team FROM team_match_lines x
    WHERE x.rencontre_id=m.team_rencontre_id AND x.id IS DISTINCT FROM line.id
      AND x.gagnant IS NOT NULL AND x.confirmed_at IS NOT NULL AND x.confirmed_at<line_at;
  END IF;

  SELECT coalesce(jsonb_agg(h.item ORDER BY h.at DESC),'[]'::jsonb) INTO history FROM (
    SELECT live_interview_past(lm,mm.side) item,coalesce(lm.finished_at,lm.match_date::timestamptz) at
    FROM live_match_members mm JOIN live_matches lm ON lm.id=mm.live_match_id
    WHERE mm.club_id=i.club_id AND mm.member_id=i.member_id AND lm.id<>m.id AND lm.status='finished'
      AND coalesce(lm.finished_at,lm.match_date::timestamptz)<=coalesce(m.finished_at,now())
    ORDER BY at DESC LIMIT 20) h;

  SELECT coalesce(jsonb_agg(t.item ORDER BY t.at DESC),'[]'::jsonb) INTO team_lines FROM (
    SELECT jsonb_build_object('source','team','date',r.date_heure,'match_type',l.match_type,
      'joueurs_adverse',l.joueurs_adverse,'score',l.score,'gagnant',l.gagnant,'result_kind',l.result_kind,
      'club_adverse',r.club_adverse) item,r.date_heure at
    FROM team_match_lines l JOIN team_rencontres r ON r.id=l.rencontre_id
    WHERE l.club_id=i.club_id AND l.live_match_id IS NULL AND l.gagnant IS NOT NULL
      AND l.joueurs_club @> jsonb_build_array(jsonb_build_object('member_id',i.member_id))
      AND r.date_heure<=coalesce(m.finished_at,now())
    ORDER BY r.date_heure DESC LIMIT 20) t;

  SELECT coalesce(jsonb_agg(p.item ORDER BY p.at DESC),'[]'::jsonb) INTO previous FROM (
    SELECT jsonb_build_object('date',pi.published_at,'questions',pi.questions,'answers',pi.answers,
      'opponent',live_interview_side_label(pm,CASE WHEN live_interview_team(pi.side)='j1' THEN 'j2' ELSE 'j1' END)) item,
      pi.published_at at
    FROM live_interviews pi JOIN live_matches pm ON pm.id=pi.live_match_id
    WHERE pi.club_id=i.club_id AND pi.member_id=i.member_id AND pi.status='published' AND pi.id<>i.id
    ORDER BY pi.published_at DESC LIMIT 2) p;

  RETURN jsonb_build_object('status','pending','facts',jsonb_build_object(
    'side',i.side,
    'player',(SELECT jsonb_build_object('prenom',prenom,'nom',nom) FROM profiles WHERE id=i.member_id),
    'match',live_interview_past(m,i.side)||jsonb_build_object('court',m.court,'first_server',m.first_server,
      'started_at',m.started_at,'finished_at',m.finished_at,'set1_ended_at',m.set1_ended_at,'set2_ended_at',m.set2_ended_at),
    'recap',live_match_recap(m.id,m.club_id),
    'event',(SELECT jsonb_build_object('titre',e.titre) FROM events e WHERE e.id=m.event_id),
    'team',team,
    'history',history,
    'team_history',team_lines,
    'previous_interviews',previous));
END $$;
