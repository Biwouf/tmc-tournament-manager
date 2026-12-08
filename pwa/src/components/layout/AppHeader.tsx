import { useLocation, useNavigate } from 'react-router-dom';
import { resolveHeader, type HeaderAction } from './headerConfig';
import { useHeaderActionState, useHeaderSlot } from './HeaderActionContext';
import { useClub } from '../../contexts/ClubContext';
import { useClubConfig } from '../../hooks/useClubConfig';
import { useAuth } from '../../hooks/useAuth';
import { useCourseContext } from '../../hooks/useCourses';
import { usePendingInterviews } from '../../hooks/usePendingInterviews';
import Avatar from '../Avatar';
import { useAvatarUrls } from '../../hooks/useAvatarUrls';
import { isMinor } from '../../lib/minor';
import { sessionPerson } from '../../lib/account';
import { returnPath } from './headerConfig';
import { formatClubName } from '../../../../shared/formatClubName';
import { originLabel, useBackOrigin, useGoBack } from './useGoBack';

const isIOS = () =>
  typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

function ActionButton({ action }: { action: HeaderAction }) {
  if (action.kind === 'icon' && action.icon === 'share') {
    return (
      <button
        type="button"
        onClick={action.onClick}
        aria-label={action.label}
        className="flex h-11 w-11 items-center justify-center rounded-full text-foreground active:opacity-70"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" className="h-[22px] w-[22px]" aria-hidden="true">
          <path d="M12 3v12M8 7l4-4 4 4" />
          <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
        </svg>
      </button>
    );
  }

  if (action.kind === 'icon') {
    return (
      <button
        type="button"
        onClick={action.onClick}
        aria-label={action.label}
        className="flex h-8 w-8 items-center justify-center rounded-full text-foreground active:opacity-70"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <circle cx="12" cy="5"  r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="12" cy="19" r="1.75" />
        </svg>
      </button>
    );
  }

  if (action.accent) {
    return (
      <button
        type="button"
        onClick={action.onClick}
        className="h-9 rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground shadow-sm transition active:brightness-95"
      >
        {action.label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={action.onClick}
      className="h-9 px-3 text-sm font-bold text-primary-ink active:opacity-70"
    >
      {action.label}
    </button>
  );
}

// Default action of the root pages: the profile when signed in, otherwise sign-in.
function AccountButton() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  // Même requête que SignupNotice (cache partagé) : pas d'appel en plus.
  const context = useCourseContext();
  // Photo du compte (§5.5) : chemin lu dans le même contexte ; initiales pendant le chargement.
  // Mineur (photo d'avant une correction d'année) : initiales, comme dans le hub.
  const profile = user ? context.data?.profile : null;
  const avatarPath = profile && isMinor(profile.birth_year) !== true ? profile.avatar_path : null;
  const photos = useAvatarUrls([avatarPath], 32);
  // Pastille : interview d'après-match en attente (membres seulement, cache partagé avec la carte du Live).
  const { clubId } = useClub();
  const interviews = usePendingInterviews(clubId, user?.id ?? null, !!context.data?.is_member);
  const waiting = interviews.data?.length ?? 0;
  if (loading) return null;
  const here = `${location.pathname}${location.search}`;
  if (!user) {
    return <ActionButton action={{ kind: 'text', label: 'Connexion',
      onClick: () => navigate('/login', { state: { from: here } }) }} />;
  }
  const person = sessionPerson(user, context.data?.profile, !context.isPending);
  return (
    <button
      type="button"
      onClick={() => navigate(`/profil?returnTo=${encodeURIComponent(here)}`)}
      aria-label={waiting ? `Mon compte, ${waiting > 1 ? `${waiting} interviews` : 'une interview'} en attente` : 'Mon compte'}
      className="relative flex h-11 w-11 items-center justify-center rounded-full active:opacity-70"
    >
      <Avatar size={32} person={person} src={avatarPath ? photos.get(avatarPath) : undefined} />
      {waiting > 0 && (
        <span aria-hidden="true" className="absolute right-1 top-1 h-3 w-3 rounded-full bg-primary ring-2 ring-background" />
      )}
    </button>
  );
}

export default function AppHeader() {
  const location = useLocation();
  const navigate = useNavigate();
  const cfg = resolveHeader(location.pathname);
  const action = useHeaderActionState();
  const { setSlot } = useHeaderSlot();
  const { club } = useClub();
  const { config } = useClubConfig();
  const clubName = club?.name ? formatClubName(club.name) : cfg.title;

  const origin = useBackOrigin();
  const goBack = useGoBack(cfg.backTo ?? '/actu');
  const backLabel = originLabel(origin) ?? cfg.backLabel;
  const handleBack = () => {
    const from = (location.state as { from?: string } | null)?.from;
    const profileReturn = new URLSearchParams(location.search).get('returnTo');
    // Login and profile can be reached through a replaced entry (auth redirect): go to the
    // origin itself rather than one step back.
    if (location.pathname === '/login' && returnPath(from)) navigate(returnPath(from)!);
    else if (location.pathname === '/profil' && returnPath(profileReturn)) navigate(returnPath(profileReturn)!);
    else goBack();
  };

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 h-14 bg-card border-b border-border/60 flex items-center gap-2"
      style={{ paddingLeft: 12, paddingRight: 8 }}
    >
      {cfg.mode === 'root' ? (
        <>
          {!config.brand.logo ? <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary-ink font-bold" aria-hidden="true">{clubName[0]}</span> : <img
            src={config.brand.logo}
            alt={clubName}
            className="h-8 w-8 rounded-full object-contain shrink-0"
          />}
          <h1
            className="flex-1 truncate text-foreground tracking-tight"
            style={{ fontSize: 17, fontWeight: 800 }}
          >
            {cfg.title === 'CAC Tennis' ? clubName : cfg.title}
          </h1>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={handleBack}
            aria-label={`Retour à ${backLabel ?? 'précédent'}`}
            className="flex min-h-11 min-w-11 items-center gap-1 -ml-2 px-2 text-primary-ink active:opacity-70"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5 shrink-0"
              aria-hidden="true"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            {isIOS() && backLabel && (
              <span className="truncate text-[15px] font-medium" style={{ maxWidth: 80 }}>
                {backLabel}
              </span>
            )}
          </button>
          {cfg.title ? (
            <h2
              className="flex-1 truncate text-foreground tracking-tight"
              style={{ fontSize: 16, fontWeight: 700 }}
            >
              {cfg.title}
            </h2>
          ) : <span className="flex-1" />}
        </>
      )}

      {cfg.mode === 'root' && <div ref={setSlot} className="contents" />}
      {action ? <ActionButton action={action} /> : cfg.mode === 'root' && <AccountButton />}
    </header>
  );
}
