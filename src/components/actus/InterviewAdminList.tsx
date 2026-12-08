// Onglet « Interviews » de la page Actus (admins du club), brief interviews v4.
// - À publier (D6) : interviews envoyées par les joueurs, une carte par rencontre ; l'admin publie la
//   rencontre quand il le décide et choisit de notifier les membres.
// - Publiées : correction du texte d'une réponse (D5). Trace interne seulement : rien n'est signalé
//   dans l'app ni au joueur, et la carte du fil ne remonte pas.
import { useCallback, useEffect, useId, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../ui/useToast';
import type { AdminInterview, AdminInterviewContext, AdminInterviewGroup, AdminInterviewItem } from '../../types';

const PAGE_SIZE = 20;
const MAX = 1000;
const PARIS = 'Europe/Paris';

const day = (iso: string, month: 'short' | 'long' = 'short') =>
  new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month, year: 'numeric', timeZone: PARIS });

function contextTitle(c: AdminInterviewContext) {
  if (c.kind === 'rencontre') {
    const team = c.equipe != null ? `Équipe ${c.equipe}` : 'Rencontre';
    return c.club_adverse ? `${team} contre ${c.club_adverse}` : team;
  }
  if (c.event) return c.event;
  return c.match_date ? `Match du ${day(`${c.match_date}T12:00:00`)}` : 'Match';
}

function score(i: AdminInterview) {
  return i.sets
    .filter(([a, b]) => a !== null && b !== null && a + b > 0)
    .map(([a, b]) => (i.team === 'j1' ? `${a}-${b}` : `${b}-${a}`))
    .join(' ');
}

function Badge({ tone, children }: { tone: 'gray' | 'amber'; children: string }) {
  const tones = { gray: 'bg-gray-100 text-gray-700', amber: 'bg-amber-100 text-amber-900' };
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

type Editing = { interview: string; question: string } | null;
type Shared = { clubId: string; editing: Editing; setEditing: (e: Editing) => void };

export default function InterviewAdminList({ clubId }: { clubId: string }) {
  const [editing, setEditing] = useState<Editing>(null);
  // Une publication fait passer des interviews dans « Publiées » : la liste se recharge.
  const [published, setPublished] = useState(0);
  const shared = { clubId, editing, setEditing };
  return (
    <div className="flex flex-col gap-10">
      <PendingSection {...shared} onPublished={() => setPublished((n) => n + 1)} />
      <PublishedSection key={published} {...shared} />
    </div>
  );
}

function PendingSection({ clubId, editing, setEditing, onPublished }: Shared & { onPublished: () => void }) {
  const [groups, setGroups] = useState<AdminInterviewGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fetchPending = useCallback(() =>
    supabase.rpc('interview_admin_pending', { p_club: clubId }).then(({ data, error: rpcError }) => {
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      setError(null);
      setGroups((data ?? []) as AdminInterviewGroup[]);
    }), [clubId]);
  useEffect(() => {
    void fetchPending();
  }, [fetchPending]);

  const replace = (next: AdminInterview) => setGroups((prev) => prev?.map((g) => ({
    ...g, interviews: g.interviews.map((i) => (i.id === next.id ? next : i)),
  })) ?? null);

  return (
    <section aria-labelledby="interviews-pending" className="flex flex-col gap-4">
      <h2 id="interviews-pending" className="text-lg font-semibold">À publier</h2>
      {error ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Impossible de charger les interviews à publier : {error}{' '}
          <button className="font-semibold underline" onClick={() => void fetchPending()}>Réessayer</button>
        </p>
      ) : groups === null ? (
        <p className="text-sm text-muted-foreground">Chargement...</p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-sm text-muted-foreground">
          Aucune interview en attente. Les joueurs envoient leurs réponses après leurs matchs suivis en live ; elles
          apparaissent ici jusqu’à ce que vous les publiiez.
        </p>
      ) : (
        groups.map((g) => (
          <PendingGroup key={g.key} clubId={clubId} group={g} editing={editing} setEditing={setEditing} onSaved={replace}
            onPublished={() => {
              void fetchPending();
              onPublished();
            }} />
        ))
      )}
    </section>
  );
}

function PendingGroup({ clubId, group: g, editing, setEditing, onSaved, onPublished }: Shared & {
  group: AdminInterviewGroup;
  onSaved: (i: AdminInterview) => void;
  onPublished: () => void;
}) {
  const toast = useToast();
  const titleId = useId();
  // Une interview arrivée après la publication de la rencontre : pas de seconde notification par défaut.
  const [notify, setNotify] = useState(g.published_count === 0);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = g.interviews.length;

  const publish = async () => {
    setPublishing(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('interview_admin_publish', { p_club: clubId, p_group: g.key, p_notify: notify });
    setPublishing(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    const { published, notified } = data as { published: number; notified: number };
    toast.show({
      message: `${published > 1 ? `${published} interviews publiées` : 'Interview publiée'}${
        notify ? (notified ? ` · notification envoyée sur ${notified} appareil${notified > 1 ? 's' : ''}` : ' · aucun appareil à prévenir') : ''}`,
    });
    onPublished();
  };

  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
      <div>
        <h3 id={titleId} className="text-base font-semibold">{contextTitle(g.context)}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {n > 1 ? `${n} interviews envoyées` : '1 interview envoyée'}
          {g.published_count > 0 && ` · ${g.published_count} déjà publiée${g.published_count > 1 ? 's' : ''}`}
        </p>
      </div>
      {g.interviews.map((i) => (
        <InterviewCard key={i.id} interview={i} editing={editing} setEditing={setEditing} onSaved={onSaved} />
      ))}
      <div className="flex flex-col gap-3 border-t border-amber-200 pt-4">
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="h-5 w-5" checked={notify} disabled={publishing}
            onChange={(e) => setNotify(e.target.checked)} />
          Envoyer une notification aux membres du club
        </label>
        <p className="text-xs text-muted-foreground">
          Chaque joueur est prévenu de la publication de son interview, que la case soit cochée ou non.
        </p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="button" onClick={() => void publish()} disabled={publishing}
          className="min-h-11 self-start rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-50">
          {publishing ? 'Publication...' : n > 1 ? `Publier les ${n} interviews` : 'Publier l’interview'}
        </button>
      </div>
    </article>
  );
}

function PublishedSection({ clubId, editing, setEditing }: Shared) {
  const [list, setList] = useState<AdminInterview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const fetchPage = useCallback((after: AdminInterview | null) =>
    supabase.rpc('interview_admin_list', {
      p_club: clubId, p_before: after?.published_at ?? null, p_before_id: after?.id ?? null, p_limit: PAGE_SIZE,
    }).then(({ data, error: rpcError }) => {
      setLoading(false);
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      const page = (data ?? []) as AdminInterview[];
      setList((prev) => (after ? [...prev, ...page] : page));
      setHasMore(page.length === PAGE_SIZE);
    }), [clubId]);

  const load = (after: AdminInterview | null) => {
    setLoading(true);
    setError(null);
    void fetchPage(after);
  };

  useEffect(() => {
    void fetchPage(null);
  }, [fetchPage]);

  const replace = (next: AdminInterview) => setList((prev) => prev.map((i) => (i.id === next.id ? next : i)));

  const heading = <h2 id="interviews-published" className="text-lg font-semibold">Publiées</h2>;
  if (error && !list.length) {
    return (
      <section aria-labelledby="interviews-published" className="flex flex-col gap-4">
        {heading}
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          Impossible de charger les interviews : {error}{' '}
          <button className="font-semibold underline" onClick={() => void load(null)}>Réessayer</button>
        </div>
      </section>
    );
  }
  if (loading && !list.length) return <section aria-labelledby="interviews-published">{heading}<p className="py-6 text-sm text-muted-foreground">Chargement...</p></section>;
  if (!list.length) {
    return (
      <section aria-labelledby="interviews-published" className="flex flex-col gap-4">
        {heading}
        <p className="rounded-2xl border border-dashed border-border bg-card/50 p-6 text-sm text-muted-foreground">
          Aucune interview publiée pour l’instant.
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="interviews-published" className="flex flex-col gap-4">
      {heading}
      <p className="text-sm text-muted-foreground">
        Interviews publiées dans l’app. Vous pouvez corriger le texte d’une réponse (faute, nom mal écrit) :
        la correction n’est signalée ni dans l’app ni au joueur.
      </p>
      {list.map((i) => (
        <InterviewCard key={i.id} interview={i} editing={editing} setEditing={setEditing} onSaved={replace} />
      ))}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {hasMore && (
        <button
          className="self-center rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-medium shadow-sm transition hover:bg-muted disabled:opacity-50"
          disabled={loading}
          onClick={() => void load(list[list.length - 1])}
        >
          {loading ? 'Chargement...' : 'Voir plus'}
        </button>
      )}
    </section>
  );
}

function InterviewCard({ interview: i, editing, setEditing, onSaved }: {
  interview: AdminInterview;
  editing: Editing;
  setEditing: (e: Editing) => void;
  onSaved: (i: AdminInterview) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const edited = i.items.some((x) => x.edited);
  const result = i.result === 'win' ? 'victoire' : i.result === 'loss' ? 'défaite' : null;
  const when = i.published_at ? `publiée le ${day(i.published_at)}` : i.submitted_at ? `envoyée le ${day(i.submitted_at)}` : '';
  const pending = i.status === 'submitted';
  // Dans « À publier », la rencontre est le titre du groupe : on ne la répète pas.
  const meta = [pending ? '' : contextTitle(i.context), [result, score(i)].filter(Boolean).join(' '), when]
    .filter(Boolean).join(' · ');
  const Heading = pending ? 'h4' : 'h3';
  return (
    <article className="rounded-2xl border bg-card/90 p-6 shadow-sm">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          {/* h2 = section (À publier, Publiées), h3 = rencontre à publier. */}
          <Heading className="text-base font-semibold text-card-foreground">{i.player}</Heading>
          <p className="mt-1 text-sm text-muted-foreground">{meta}</p>
          {i.opponent && <p className="text-sm text-muted-foreground">Contre {i.opponent}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {i.members_only && <Badge tone="gray">Membres seulement</Badge>}
          {i.published_version === 'corrected' && <Badge tone="gray">Version corrigée</Badge>}
          {edited && <Badge tone="amber">Corrigée par le club</Badge>}
        </div>
      </div>
      {edited && i.edited_at && (
        <p className="mt-2 text-xs text-muted-foreground">
          Dernière correction{i.edited_by_name ? ` par ${i.edited_by_name}` : ''} le {day(i.edited_at, 'long')}
        </p>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen(!open);
          if (open && editing?.interview === i.id) setEditing(null);
        }}
        className="mt-4 min-h-11 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
      >
        {open ? 'Masquer les réponses' : `Afficher les réponses (${i.items.length})`}
      </button>
      {open && (
        <ol id={panelId} className="mt-4 flex flex-col divide-y divide-border">
          {i.items.map((item) => (
            <AnswerRow
              key={item.question_id}
              interviewId={i.id}
              item={item}
              editing={editing?.interview === i.id && editing.question === item.question_id}
              onEdit={() => setEditing({ interview: i.id, question: item.question_id })}
              onCancel={() => setEditing(null)}
              onSaved={(next) => {
                setEditing(null);
                onSaved(next);
              }}
            />
          ))}
        </ol>
      )}
    </article>
  );
}

function AnswerRow({ interviewId, item, editing, onEdit, onCancel, onSaved }: {
  interviewId: string;
  item: AdminInterviewItem;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSaved: (i: AdminInterview) => void;
}) {
  const toast = useToast();
  const [text, setText] = useState(item.answer);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counterId = useId();

  const trimmed = text.trim();
  const unchanged = trimmed === item.answer;

  const save = async () => {
    if (!trimmed) {
      setError('La réponse ne peut pas être vide. Pour retirer l’interview, passez par l’app.');
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('interview_admin_update_answer', {
      p_id: interviewId, p_question_id: item.question_id, p_texte: trimmed,
    });
    setSaving(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    onSaved(data as AdminInterview);
    toast.show({ message: 'Réponse corrigée' });
  };

  return (
    <li className="py-4 first:pt-0">
      <p className="text-sm font-semibold text-card-foreground">{item.question}</p>
      {editing ? (
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!unchanged && !saving) void save();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
        >
          <label className="sr-only" htmlFor={`${counterId}-field`}>Réponse corrigée</label>
          <textarea
            id={`${counterId}-field`}
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            value={text}
            maxLength={MAX}
            rows={Math.min(10, Math.max(3, Math.ceil(text.length / 80)))}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={counterId}
            disabled={saving}
            className="w-full rounded-lg border border-border bg-background p-3 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <p id={counterId} className="mt-1 text-right text-xs text-muted-foreground">{text.length} / {MAX}</p>
          {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={unchanged || saving}
              className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-50"
            >
              {saving ? 'Enregistrement...' : 'Enregistrer'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted"
            >
              Annuler
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-1 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="whitespace-pre-line text-sm leading-relaxed text-card-foreground [overflow-wrap:anywhere]">{item.answer}</p>
            {item.edited && (
              <details className="mt-1 text-xs text-muted-foreground">
                <summary className="cursor-pointer py-1">Corrigée par le club · Voir le texte du joueur</summary>
                <p className="mt-1 whitespace-pre-line rounded-lg bg-muted p-3 text-sm text-card-foreground [overflow-wrap:anywhere]">
                  {item.player_answer}
                </p>
              </details>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setText(item.answer);
              setError(null);
              onEdit();
            }}
            aria-label={`Modifier la réponse à « ${item.question} »`}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
          >
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            Modifier
          </button>
        </div>
      )}
    </li>
  );
}
