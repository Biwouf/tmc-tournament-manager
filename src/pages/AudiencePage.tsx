// Audience de la PWA (brief docs/briefs/pwa_audience.md) : par jour, membres connectés
// distincts et appareils sans session, lus par la RPC admin `pwa_audience`
// (migration 2026120801). Le site vitrine reste mesuré par Vercel Web Analytics.
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import PageHeader from '../components/layout/PageHeader';
import SectionTitle from '../components/layout/SectionTitle';

const DAYS = 30;

interface Audience {
  days: { day: string; members: number; anonymous: number }[];
  members_period: number;
  member_count: number;
}

const dayFormatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
// `day` est une date sans heure : midi évite qu'un fuseau la fasse glisser d'un jour.
const formatDay = (day: string) => dayFormatter.format(new Date(`${day}T12:00:00`));
// Rapporté au nombre de membres d'aujourd'hui : pas d'historique des inscriptions.
const share = (members: number, total: number) => (total > 0 ? `${Math.round((members / total) * 100)} %` : '—');

export default function AudiencePage() {
  const { clubId } = useClub();
  const [audience, setAudience] = useState<Audience | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clubId) return;
    let active = true;
    void supabase.rpc('pwa_audience', { p_club: clubId, p_days: DAYS }).then(({ data, error: rpcErr }) => {
      if (!active) return;
      if (rpcErr) setError(`Chargement de l'audience impossible. ${rpcErr.message}`);
      else setAudience(data as Audience);
    });
    return () => { active = false; };
  }, [clubId]);

  const today = audience?.days[0];
  const max = Math.max(1, ...(audience?.days ?? []).map((d) => d.members + d.anonymous));

  return (
    <div className="min-h-screen">
      <PageHeader
        title="Audience de l'app"
        description="Visiteurs distincts de l'application du club, jour par jour. Un membre connecté sur deux appareils compte une fois ; un visiteur non connecté compte une fois par appareil."
      />

      <main className="container mx-auto flex flex-col gap-10 px-4 py-12">
        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>
        )}
        {!audience && !error && <p className="text-sm text-muted-foreground">Chargement…</p>}

        {audience && today && (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <Stat label="Membres connectés aujourd'hui" value={today.members} />
              <Stat label="Non connectés aujourd'hui" value={today.anonymous} />
              <Stat label={`Membres venus sur ${DAYS} jours`} value={audience.members_period} suffix={` / ${audience.member_count}`} />
            </section>

            <section aria-labelledby="section-days">
              <SectionTitle id="section-days" title={`${DAYS} derniers jours`} />
              <div className="mb-3 flex gap-4 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" />Membres connectés</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary/30" />Non connectés</span>
              </div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 font-medium">Jour</th>
                    <th className="py-2 text-right font-medium">Connectés</th>
                    <th className="py-2 text-right font-medium" title="Part des membres inscrits sur l'app">% des membres</th>
                    <th className="py-2 text-right font-medium">Non connectés</th>
                    <th className="w-1/2 py-2" aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {audience.days.map((d) => (
                    <tr key={d.day} className="border-t">
                      <td className="py-1.5">{formatDay(d.day)}</td>
                      <td className="py-1.5 text-right tabular-nums">{d.members}</td>
                      <td className="py-1.5 text-right tabular-nums text-muted-foreground">{share(d.members, audience.member_count)}</td>
                      <td className="py-1.5 text-right tabular-nums">{d.anonymous}</td>
                      <td className="py-1.5 pl-4" aria-hidden>
                        <div className="flex h-2.5 gap-px">
                          {d.members > 0 && <div className="rounded-sm bg-primary" style={{ width: `${(d.members / max) * 100}%` }} />}
                          {d.anonymous > 0 && <div className="rounded-sm bg-primary/30" style={{ width: `${(d.anonymous / max) * 100}%` }} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function Stat({ label, value, suffix }: { label: string; value: number; suffix?: string }) {
  return (
    <div className="rounded-2xl border bg-card/90 p-5 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">
        {value}
        {suffix && <span className="text-base font-normal text-muted-foreground">{suffix}</span>}
      </p>
    </div>
  );
}
