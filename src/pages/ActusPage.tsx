import { useState, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import { useClubRole } from '../contexts/ClubRoleContext';
import type { Actu } from '../types';
import { STORAGE_BUCKETS, extractStoragePath } from '../lib/storage';
import PageHeader from '../components/layout/PageHeader';
import InterviewAdminList from '../components/actus/InterviewAdminList';

const STORAGE_BUCKET = STORAGE_BUCKETS.actuImages;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { dateStyle: 'medium' });
}

export default function ActusPage() {
  const { clubId } = useClub();
  const { role, isSuperAdmin } = useClubRole();
  const [actus, setActus] = useState<Actu[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const isAdmin = isSuperAdmin || role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = isAdmin && searchParams.get('tab') === 'interviews' ? 'interviews' : 'articles';
  const setTab = (next: Tab) =>
    setSearchParams(next === 'interviews' ? { tab: 'interviews' } : {}, { replace: true });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    supabase
      .from('actus')
      .select('*')
      .eq('club_id', clubId)
      .order('created_at', { ascending: false })
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) console.error(error);
        if (data) setActus(data as Actu[]);
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [reloadKey, clubId]);

  const reload = () => setReloadKey((k) => k + 1);

  const handlePublish = async (a: Actu) => {
    const payload: Partial<Actu> = { published: true };
    if (!a.published_at) payload.published_at = new Date().toISOString();
    const { error } = await supabase.from('actus').update(payload).eq('id', a.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur publication : ${error.message}`);
      return;
    }
    reload();
  };

  const handleUnpublish = async (a: Actu) => {
    const { error } = await supabase.from('actus').update({ published: false }).eq('id', a.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur dépublication : ${error.message}`);
      return;
    }
    reload();
  };

  const handleDelete = async (a: Actu) => {
    if (!window.confirm(`Supprimer l'actu "${a.titre}" ?`)) return;
    if (a.image_urls.length > 0) {
      const paths = a.image_urls
        .map((url) => extractStoragePath(STORAGE_BUCKET, url))
        .filter((p): p is string => p !== null);
      if (paths.length > 0) await supabase.storage.from(STORAGE_BUCKET).remove(paths);
    }
    const { error } = await supabase.from('actus').delete().eq('id', a.id).eq('club_id', clubId);
    if (error) {
      alert(`Erreur suppression : ${error.message}`);
      return;
    }
    reload();
  };


  return (
    <div className="min-h-screen">
      <PageHeader title="Actus" description="Rédiger et publier les actualités du club." />

      <main className="container mx-auto px-4 py-8">
        {isAdmin && <Tabs tab={tab} onChange={setTab} />}

        {tab === 'interviews' ? (
          <div role="tabpanel" id="actus-panel-interviews" aria-labelledby="actus-tab-interviews">
            {clubId && <InterviewAdminList clubId={clubId} />}
          </div>
        ) : (
        <div role={isAdmin ? 'tabpanel' : undefined} id="actus-panel-articles" aria-labelledby={isAdmin ? 'actus-tab-articles' : undefined}>
        <div className="mb-6 flex flex-wrap justify-end gap-2">
          {isAdmin && (
            <Link
              to="/actus/generer"
              className="rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-medium shadow-sm transition hover:bg-muted"
            >
              Générer depuis des rencontres
            </Link>
          )}
          <Link
            to="/actus/new"
            className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95"
          >
            Créer une actu
          </Link>
        </div>

        {loading ? (
          <div className="text-center text-muted-foreground py-12">Chargement...</div>
        ) : actus.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center text-muted-foreground">
            Aucune actu pour le moment.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {actus.map((a) => (
              <ActuCard
                key={a.id}
                actu={a}
                onPublish={() => handlePublish(a)}
                onUnpublish={() => handleUnpublish(a)}
                onDelete={() => handleDelete(a)}
              />
            ))}
          </div>
        )}
        </div>
        )}
      </main>
    </div>
  );
}

type Tab = 'articles' | 'interviews';
const TABS: { id: Tab; label: string }[] = [
  { id: 'articles', label: 'Articles' },
  { id: 'interviews', label: 'Interviews' },
];

function Tabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const move = (delta: number) => {
    const index = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(index + delta + TABS.length) % TABS.length].id;
    onChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label="Contenus" className="mb-6 flex gap-1 border-b border-border">
      {TABS.map((t) => {
        const selected = t.id === tab;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[t.id] = el; }}
            id={`actus-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`actus-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
              if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
            }}
            className={`-mb-px min-h-11 border-b-2 px-4 py-2 text-sm font-medium transition ${
              selected ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

interface CardProps {
  actu: Actu;
  onPublish: () => void;
  onUnpublish: () => void;
  onDelete: () => void;
}

function ActuCard({ actu, onPublish, onUnpublish, onDelete }: CardProps) {
  const badgeClass = actu.published
    ? 'bg-emerald-100 text-emerald-800'
    : 'bg-gray-100 text-gray-700';
  const badgeLabel = actu.published ? 'Publié' : 'Brouillon';

  return (
    <div className="flex flex-col rounded-2xl border bg-card/90 p-6 shadow-sm transition hover:shadow-md">
      <div className="mb-3 flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeClass}`}>
          {badgeLabel}
        </span>
        {actu.image_urls.length > 0 && (
          <span className="ml-auto text-xs text-muted-foreground">
            {actu.image_urls.length} image{actu.image_urls.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* `h2` : la page Actus n'a pas de titre de section, h1 → h2 sans saut. */}
      <h2 className="text-base font-semibold text-card-foreground">{actu.titre}</h2>
      <p className="mt-2 text-sm text-muted-foreground">Créée le {formatDate(actu.created_at)}</p>

      <div className="mt-4 flex flex-wrap gap-2 pt-2">
        <Link
          to={`/actus/${actu.id}/edit`}
          className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
        >
          Modifier
        </Link>
        {actu.published ? (
          <button
            onClick={onUnpublish}
            className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
          >
            Dépublier
          </button>
        ) : (
          <button
            onClick={onPublish}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
          >
            Publier
          </button>
        )}
        <button
          onClick={onDelete}
          className="ml-auto rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 transition hover:bg-red-100"
        >
          Supprimer
        </button>
      </div>
    </div>
  );
}
