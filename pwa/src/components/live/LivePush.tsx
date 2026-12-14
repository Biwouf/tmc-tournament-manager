import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { usePush } from '../../hooks/usePush';
import { useLiveFollows } from '../../hooks/useLiveFollows';
import { setLiveFollow } from '../../lib/liveFollows';
import PushSwitchRow from '../PushSwitchRow';
import { uiMessage } from '../../lib/uiMessage';
import { releaseSolicitationSlot, useSolicitationSlot } from '../../hooks/useSolicitationSlot';

const LIVE_TEXT = 'Soyez prévenu quand un match du club commence.';

// Ligne « Live » de la liste Notifications de Mon profil.
export function LivePushSettings({ clubId, userId }: { clubId: string; userId: string }) {
  const { supported, prefs, busy, error, set } = usePush(clubId, userId);
  const enabled = Boolean(prefs?.live);
  return (
    <PushSwitchRow title="Live"
      description="Début des matchs du club. Pour les fins de set et le fil, touchez « Fins de set + fil » sur la carte du match."
      checked={enabled} disabled={!supported || busy} onToggle={() => void set('live', !enabled)} error={error} />
  );
}

function laterKey(userId: string | null) {
  return `live-push-prompt:${userId ?? 'visitor'}`;
}
function askedLater(userId: string | null): boolean {
  try { return localStorage.getItem(laterKey(userId)) === '1'; } catch { return false; }
}
function rememberLater(userId: string | null) {
  try { localStorage.setItem(laterKey(userId), '1'); } catch { /* best effort */ }
}

const bannerClass = 'rounded-xl border border-border bg-card p-4 text-sm flex flex-col gap-3';
const primaryClass = 'min-h-11 rounded-lg bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-50';
const secondaryClass = 'min-h-11 rounded-lg border border-border px-4 font-medium text-foreground disabled:opacity-50';

function MemberBanner({ clubId, userId }: { clubId: string; userId: string }) {
  const { supported, prefs, busy, ready, error, set } = usePush(clubId, userId);
  const [hidden, setHidden] = useState(() => askedLater(userId)
    || (typeof Notification !== 'undefined' && Notification.permission === 'denied'));
  const [done, setDone] = useState(false);
  const shown = useSolicitationSlot('alerts', !(!supported || hidden || !ready || (prefs?.live && !done)));
  if (!shown) return null;
  if (done) {
    return (
      <div className={bannerClass} role="status">
        <p>Alertes Live activées. Vous pouvez les gérer depuis votre profil.</p>
        <button type="button" className={secondaryClass} onClick={() => setHidden(true)}>Fermer</button>
      </div>
    );
  }
  return (
    <div className={bannerClass}>
      <p><strong className="block text-foreground">Être prévenu des matchs en direct ?</strong>{LIVE_TEXT}</p>
      <div className="flex gap-2">
        <button type="button" className={secondaryClass} disabled={busy}
          onClick={() => { rememberLater(userId); setHidden(true); }}>Plus tard</button>
        {/* Called directly from the click: iOS only grants permission inside a user gesture. */}
        <button type="button" className={primaryClass} disabled={busy}
          onClick={() => void set('live', true).then((ok) => { if (ok) { setDone(true); releaseSolicitationSlot(); } })}>
          {busy ? 'En cours…' : 'Activer'}
        </button>
      </div>
      {error && <p className="text-red-600" role="alert">{error}</p>}
    </div>
  );
}

// Bandeau de l'accueil des live : activation pour un membre, connexion pour un visiteur.
export function LivePushBanner({ clubId, userId, isMember }: {
  clubId: string | null;
  userId: string | null;
  isMember: boolean;
}) {
  const [hidden, setHidden] = useState(() => !userId && askedLater(null));
  const shown = useSolicitationSlot('alerts', !!clubId && !userId && !hidden);
  if (!clubId) return null;
  if (userId) return isMember ? <MemberBanner clubId={clubId} userId={userId} /> : null;
  if (!shown) return null;
  return (
    <div className={bannerClass}>
      <p><strong className="block text-foreground">Être prévenu des matchs en direct ?</strong>
        Connectez-vous pour recevoir une alerte quand un match commence et suivre le score de vos matchs.</p>
      <div className="flex gap-2">
        <button type="button" className={secondaryClass}
          onClick={() => { rememberLater(null); setHidden(true); }}>Plus tard</button>
        <Link to="/login" state={{ from: '/matches' }} className={`${primaryClass} flex items-center`}>Se connecter</Link>
      </div>
    </div>
  );
}

function Bell({ on, size = 'h-4 w-4' }: { on: boolean; size?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={size} aria-hidden="true">
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}

// Suivi d'un match par le membre : abonne l'appareil au besoin, puis bascule le suivi.
function useLiveFollow(clubId: string, userId: string, matchId: string, onChange?: (following: boolean) => void) {
  const queryClient = useQueryClient();
  const push = usePush(clubId, userId);
  const follows = useLiveFollows(clubId, userId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const on = !!follows.data?.includes(matchId);
  async function toggle() {
    setSaving(true);
    setError('');
    try {
      // Subscribes the device first; the permission prompt must stay in the click.
      if (!on && !await push.ensure()) return;
      const next = await setLiveFollow(clubId, matchId, !on);
      queryClient.setQueryData<string[]>(['live-follows', clubId, userId], (ids = []) =>
        next ? [...new Set([...ids, matchId])] : ids.filter((id) => id !== matchId));
      onChange?.(next);
    } catch (e) {
      setError(uiMessage(e, 'Impossible de modifier le suivi de ce match.'));
    } finally {
      setSaving(false);
    }
  }
  return {
    push,
    on,
    busy: saving || push.busy || follows.isPending,
    error: error || push.error,
    toggle,
  };
}

// Bouton « Fins de set + fil » d'un match : fins de set, fin du match et publications du fil.
// short : libellé « Suivre » (en-tête du live, où la place manque). autoFocus : reprend le
// focus clavier après la carte de proposition. onChange : après un changement réussi.
export function LiveFollowButton({ clubId, userId, matchId, className = '', short = false, autoFocus = false, onChange }: {
  clubId: string;
  userId: string;
  matchId: string;
  className?: string;
  short?: boolean;
  autoFocus?: boolean;
  onChange?: (following: boolean) => void;
}) {
  const { push, on, busy, error, toggle } = useLiveFollow(clubId, userId, matchId, onChange);
  if (!push.supported) return null;
  return (
    <span className={`relative z-10 inline-flex flex-col items-end ${className}`}>
      <button
        type="button"
        aria-label={on
          ? 'Activé : ne plus recevoir les fins de set et le fil de ce match'
          : 'Recevoir les fins de set et le fil de ce match'}
        autoFocus={autoFocus}
        disabled={busy}
        onClick={() => void toggle()}
        className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold disabled:opacity-50 ${on ? 'border-primary-ink bg-primary/10 text-primary-ink' : 'border-border text-muted-foreground'}`}
      >
        <Bell on={on} />
        {on ? 'Activé' : short ? 'Suivre' : 'Fins de set + fil'}
      </button>
      {error && <span role="alert" className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}

// Carte sous le score du live : propose de suivre le match jusqu'au bout.
export function LiveFollowPrompt({ clubId, userId, matchId, onDecline, onChange }: {
  clubId: string;
  userId: string;
  matchId: string;
  onDecline: () => void;
  onChange?: (following: boolean) => void;
}) {
  const { busy, error, toggle } = useLiveFollow(clubId, userId, matchId, onChange);
  return (
    <section className="follow-prompt" aria-labelledby="follow-prompt-title">
      <p>
        <strong id="follow-prompt-title">Suivre ce match jusqu’au bout ?</strong>
        Activez pour recevoir chaque fin de set, la fin du match et les commentaires du fil.
      </p>
      <div className="follow-prompt-actions">
        <button type="button" className="follow-prompt-secondary" disabled={busy} onClick={onDecline}>Non merci</button>
        {/* Called directly from the click: iOS only grants permission inside a user gesture. */}
        <button type="button" className="follow-prompt-primary" disabled={busy} onClick={() => void toggle()}>
          {busy ? 'En cours…' : 'Activer'}
        </button>
      </div>
      {error && <p role="alert" className="follow-prompt-error">{error}</p>}
    </section>
  );
}
