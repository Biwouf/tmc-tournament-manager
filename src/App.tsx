import AdminEntry from './components/AdminEntry';
import PasswordRecoveryPage from './pages/PasswordRecoveryPage';
import CoursesPage from './pages/CoursesPage';
import CourseFormPage from './pages/CourseFormPage';
import CourseTypesPage from './pages/CourseTypesPage';
import CourseRegistrationsPage from './pages/CourseRegistrationsPage';
import { lazy, Suspense, useState, useEffect, type ReactElement } from 'react';
import { Routes, Route, Navigate, parsePath, useParams, useLocation } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { loginReturnPath } from './lib/magicLink';
import AppHomePage from './pages/AppHomePage';
import HomePage from './pages/HomePage';
import TournamentPage from './pages/TournamentPage';
import LoginPage from './pages/LoginPage';
import MediaGeneratorPage from './pages/MediaGeneratorPage';
import TournoisPage from './pages/TournoisPage';
import TournoiPage from './pages/TournoiPage';
import TournoiFormPage from './pages/TournoiFormPage';
import EventsPage from './pages/EventsPage';
import EventForm from './components/EventForm';
import EventRegistrationsPage from './pages/EventRegistrationsPage';
import LiveScorePage from './pages/LiveScorePage';
import LiveMatchPage from './pages/LiveMatchPage';
import LiveMatchForm from './components/LiveMatchForm';
import ActusPage from './pages/ActusPage';
import ActuGeneratePage from './pages/ActuGeneratePage';
import ActuForm from './components/ActuForm';
import MembersPage from './pages/MembersPage';
import SiteConfigPage from './pages/SiteConfigPage';
import SiteGroupPage from './pages/SiteGroupPage';
import SiteVerificationPage from './pages/SiteVerificationPage';
import SocialAccountsPage from './pages/SocialAccountsPage';
import ContactMessagesPage from './pages/ContactMessagesPage';
import AudiencePage from './pages/AudiencePage';
import AcceptInvitePage from './pages/AcceptInvitePage';
import SuperAdminPage from './pages/SuperAdminPage';
import FirstStepsGate from './components/firstSteps/FirstStepsGate';
import AdminInboxProvider from './components/layout/AdminInboxProvider';
import AdminLayout from './components/layout/AdminLayout';
import TenupSiteAutoApply from './components/siteConfig/TenupSiteAutoApply';
import TeamMatchesPage from './pages/TeamMatchesPage';
import TeamMatchesAdminPage from './pages/TeamMatchesAdminPage';
import TeamEquipePage from './pages/TeamEquipePage';
import TeamRencontrePage from './pages/TeamRencontrePage';
import TeamRencontreForm from './components/teamMatches/TeamRencontreForm';
import { ClubProvider, useClub, exitSupportClub } from './contexts/ClubContext';
import { ClubRoleProvider, useClubRole } from './contexts/ClubRoleContext';
import { useClubConfig } from './hooks/useClubConfig';
import { useClubTheme } from './hooks/useClubTheme';

// SaaS S5 — chunk à part : la librairie du QR code et la feuille des premiers pas ne pèsent pas
// sur le reste du BO.
const FirstStepsPage = lazy(() => import('./pages/FirstStepsPage'));

function RedirectTournament() {
  const { id } = useParams();
  return <Navigate to={`/tmc-planning/${id}`} replace />;
}

// PR4 — routes atteignables sans être membre du club courant : la session est
// valide, c'est le club qui ne l'est pas (cf. NoClubAccess).
const UNGUARDED_PATHS = ['/login', '/accept-invite', '/forgot-password', '/reset-password'];

// PR4 — un compte authentifié mais non membre du club résolu par le hostname
// n'obtient plus un BO monté aux listes vides (écritures rejetées par la RLS sans
// explication) : on refuse l'accès, avec de quoi se déconnecter.
function NoClubAccess({ clubName }: { clubName: string | null }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card/90 p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight text-card-foreground">
          Accès refusé
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Votre compte n’a pas accès au back-office
          {clubName ? ` de ${clubName}` : ''}. Demandez à un administrateur du club de
          vous inviter, ou connectez-vous avec un autre compte.
        </p>
        <button
          onClick={() => supabase.auth.signOut()}
          className="mt-6 w-full min-h-11 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted"
        >
          Se déconnecter
        </button>
      </div>
    </div>
  );
}

// PR5 §7 — le club affiché vient de l'override de support, pas du hostname. Bandeau
// permanent : sans lui, on croit être dans son club et on y publie une actu.
function SupportBanner({ clubName, suspended }: { clubName: string; suspended: boolean }) {
  return (
    <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-sm text-amber-900">
      <span>
        <span className="font-semibold">Support</span> — vous consultez{' '}
        <span className="font-medium">{clubName}</span>
        {suspended ? ' (suspendu)' : ''}.
      </span>
      <button
        onClick={exitSupportClub}
        className="rounded-lg border border-amber-600/40 bg-amber-50/60 px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
      >
        Quitter
      </button>
    </div>
  );
}

function AppRoutes() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const { loading: clubLoading } = useClub();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  if (user === undefined || clubLoading) return null;

  // Le provider de rôle est monté ici : après résolution de l'auth ET du club,
  // une seule fois pour toute l'app (MULTI_TENANT.md §4).
  return (
    <ClubRoleProvider>
      <GuardedRoutes user={user} />
    </ClubRoleProvider>
  );
}

function GuardedRoutes({ user }: { user: User | null }) {
  const { club, isSupport } = useClub();
  const { role, isMember, isSuperAdmin, loading: roleLoading } = useClubRole();
  const { pathname, search, hash, state } = useLocation();

  if (user && roleLoading) return null;

  if (user && !isMember && !isSuperAdmin && !UNGUARDED_PATHS.includes(pathname)) {
    return <NoClubAccess clubName={club?.name ?? null} />;
  }

  // Onboarding P0 : la requête (`?inscription`) suit jusqu'à `/login` (mode lien), et le chemin
  // demandé est rouvert après la connexion — avec son ancre : un ancien lien
  // `/admin/site#panneau-home` doit encore mener à l'écran « Accueil du site » (brief admin du site).
  const auth = (el: ReactElement) => user ? el : <Navigate to={{ pathname: '/login', search }} state={{ from: pathname + hash }} replace />;
  // Un super-admin non membre entre en support avec le rôle effectif 'admin'.
  const adminOnly = (el: ReactElement) =>
    isSuperAdmin || role === 'admin' ? el : <Navigate to="/" replace />;
  // La console est une surface PLATEFORME : `isSuperAdmin` seul, jamais role === 'admin'
  // (le super-admin n'est pas un rôle de club). L'URL est devinable, carte masquée ou non.
  const superAdminOnly = (el: ReactElement) =>
    isSuperAdmin ? el : <Navigate to="/" replace />;

  return (
    <>
      {isSupport && user && club && (
        <SupportBanner clubName={club.name} suspended={club.status !== 'active'} />
      )}
      {/* Brief SITE_AUTO_TENUP : proposition Ten'Up appliquée d'office (nouveau club self-serve). */}
      {user && <TenupSiteAutoApply />}
      <Routes>
          <Route path="/forgot-password" element={<PasswordRecoveryPage key="forgot" />} />
          <Route path="/reset-password" element={<PasswordRecoveryPage key="reset" reset />} />
        <Route path="/login" element={user ? <Navigate to={{ ...parsePath(loginReturnPath(state)), search }} replace /> : <LoginPage />} />
        <Route path="/premiers-pas" element={auth(<Suspense fallback={null}><FirstStepsPage /></Suspense>)} />
        {/* PR-BO1 — barre latérale + `<Outlet/>` autour de toutes les pages protégées. Hors layout :
            connexion, mots de passe, invitation, premiers pas (plein écran). */}
        <Route element={user ? <AdminInboxProvider><AdminLayout user={user} /></AdminInboxProvider> : auth(<></>)}>
          <Route path="/" element={auth(<FirstStepsGate><AppHomePage user={user!} /></FirstStepsGate>)} />
          <Route path="/tmc-planning" element={auth(<HomePage user={user!} />)} />
          <Route path="/tmc-planning/:id" element={auth(<TournamentPage user={user!} />)} />
          <Route path="/tournament/:id" element={<RedirectTournament />} />
          <Route path="/tournois" element={auth(<TournoisPage />)} />
          <Route path="/tournois/new" element={auth(<TournoiFormPage key="new" />)} />
          <Route path="/tournois/:id" element={auth(<TournoiPage key="programme" tab="programme" />)} />
          <Route path="/tournois/:id/live" element={auth(<TournoiPage key="live" tab="live" />)} />
          <Route path="/tournois/:id/edit" element={auth(<TournoiFormPage />)} />
          <Route path="/medias" element={auth(<MediaGeneratorPage />)} />
          <Route path="/programmation-image" element={<Navigate to="/medias?type=tournoi" replace />} />
          <Route path="/events" element={auth(<EventsPage />)} />
          <Route path="/events/new" element={auth(<EventForm />)} />
          <Route path="/events/:id/edit" element={auth(<EventForm />)} />
          <Route path="/events/:id/registrations" element={auth(<EventRegistrationsPage />)} />
          <Route path="/live-score" element={auth(<LiveScorePage />)} />
          <Route path="/live-score/new" element={auth(<LiveMatchForm />)} />
          <Route path="/live-score/:id" element={auth(<LiveMatchPage />)} />
          <Route path="/actus" element={auth(<ActusPage />)} />
          <Route path="/actus/new" element={auth(<ActuForm />)} />
          <Route path="/actus/generer" element={auth(adminOnly(<ActuGeneratePage />))} />
          <Route path="/actus/:id/edit" element={auth(<ActuForm />)} />
          <Route path="/team-matches" element={auth(<TeamMatchesPage />)} />
          <Route path="/team-matches/admin" element={auth(<TeamMatchesAdminPage />)} />
          <Route path="/team-matches/equipe/:id" element={auth(<TeamEquipePage />)} />
          <Route path="/team-matches/rencontre/new" element={auth(<TeamRencontreForm />)} />
          <Route path="/team-matches/rencontre/:id" element={auth(<TeamRencontrePage />)} />
          <Route path="/team-matches/rencontre/:id/edit" element={auth(<TeamRencontreForm />)} />
          <Route path="/courses" element={auth(adminOnly(<CoursesPage />))} />
          <Route path="/courses/new" element={auth(adminOnly(<CourseFormPage key="new" />))} />
          <Route path="/courses/types" element={auth(adminOnly(<CourseTypesPage />))} />
          <Route path="/courses/:id/edit" element={auth(adminOnly(<CourseFormPage />))} />
          <Route path="/courses/:id/registrations" element={auth(adminOnly(<CourseRegistrationsPage />))} />
          <Route path="/admin/members" element={auth(adminOnly(<MembersPage />))} />
          <Route path="/admin/site" element={auth(adminOnly(<SiteConfigPage />))} />
          <Route path="/admin/site/accueil" element={auth(adminOnly(<SiteGroupPage key="home" screen="home" />))} />
          <Route path="/admin/site/tarifs" element={auth(adminOnly(<SiteGroupPage key="pricing" screen="pricing" />))} />
          <Route path="/admin/site/partenaires" element={auth(adminOnly(<SiteGroupPage key="partners" screen="partners" />))} />
          <Route path="/admin/site/verification" element={auth(adminOnly(<SiteVerificationPage />))} />
          <Route path="/admin/social" element={auth(adminOnly(<SocialAccountsPage />))} />
          <Route path="/admin/messages" element={auth(adminOnly(<ContactMessagesPage />))} />
          <Route path="/admin/audience" element={auth(adminOnly(<AudiencePage />))} />
          {/* PR5-bis — l'écran Membres absorbe l'ancienne page d'invitation ; l'URL est
              documentée dans le README et peut traîner dans un favori. */}
          <Route path="/admin/invite" element={<Navigate to="/admin/members" replace />} />
          <Route path="/super-admin" element={auth(superAdminOnly(<SuperAdminPage />))} />
        </Route>
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
      </Routes>
    </>
  );
}

// Identité visuelle du club appliquée au DOCUMENT (couleurs + favicon). Monté au-dessus du
// garde d'auth, pour que l'écran « Accès refusé » de PR4 et tout écran rendu hors des routes en
// bénéficient. Un seul composant, donc UNE seule lecture de `club_settings` : `useClubConfig`
// n'est pas un provider, deux composants frères en feraient deux.
//
// ⚠️ `club_settings` n'est lisible que par un compte authentifié : l'écran de LOGIN garde donc
// les valeurs d'`index.css` et le favicon d'`index.html`, et l'identité arrive à la connexion
// (le hook relit sur `onAuthStateChange`). Même limite que le logo et le nom du club depuis
// PR7-bis.
function ClubIdentity() {
  const { config } = useClubConfig();
  const logo = config.brand.logo;

  useClubTheme(config);

  // Le favicon est REMPLACÉ, pas modifié : changer `href` en place laisse Safari sur l'icône
  // déjà en cache. `type` saute avec — rien n'impose que le logo du club soit un PNG, et une
  // annonce fausse vaut moins que l'absence d'annonce, le navigateur sachant renifler.
  // ⚠️ Même geste dans `pwa/src/App.tsx`, qui en fait autant pour `apple-touch-icon`.
  useEffect(() => {
    if (!logo) return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) return;
    const next = link.cloneNode() as HTMLLinkElement;
    next.removeAttribute('type');
    next.href = logo;
    link.replaceWith(next);
  }, [logo]);

  return null;
}

function App() {
  return (
    <AdminEntry>{(club, support) => <ClubProvider key={club?.id} initialClub={club} support={support}>
      <ClubIdentity />
      <AppRoutes />
    </ClubProvider>}</AdminEntry>
  );
}

export default App;
