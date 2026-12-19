import { matchPath } from 'react-router-dom';

export type HeaderAction =
  | { kind: 'text'; label: string; onClick: () => void; accent?: boolean }
  | { kind: 'icon'; label: string; onClick: () => void; icon?: 'more' | 'share' };

export type HeaderConfig = {
  mode: 'root' | 'sub';
  title: string;
  backTo?: string;
  backLabel?: string;
};

const ROUTES: Array<[string, HeaderConfig]> = [
  ['/inscription', { mode: 'sub', title: 'Créer un compte', backTo: '/login', backLabel: 'Connexion' }],
  ['/inscription/confirmee', { mode: 'sub', title: 'Mon inscription', backTo: '/login', backLabel: 'Connexion' }],
  ['/cours', { mode: 'root', title: 'Cours' }],
  ['/profil', { mode: 'sub', title: 'Mon compte', backTo: '/actu', backLabel: 'Retour' }],
  ['/actu',               { mode: 'root', title: 'Actualités' }],
  ['/actus/:id',          { mode: 'sub',  title: 'Actualité',
                            backTo: '/actu?tab=actus',  backLabel: 'Actualités' }],
  ['/evenements/:id',     { mode: 'sub',  title: 'Événement',
                            backTo: '/actu?tab=events', backLabel: 'Actualités' }],
  ['/matches-equipes/:id', { mode: 'sub', title: 'Rencontre', backTo: '/matches-equipes', backLabel: 'Équipes' }],
  ['/matches-equipes',    { mode: 'root', title: 'Matchs équipes' }],
  ['/matches',            { mode: 'root', title: 'Live' }],
  ['/matches/new',        { mode: 'sub',  title: 'Nouveau match',
                            backTo: '/matches', backLabel: 'Live' }],
  ['/matches/:id/score',  { mode: 'sub',  title: 'Live',
                            backTo: '/matches', backLabel: 'Live' }],
  // Page d'article : pas de titre au centre, le h1 de l'interview suffit. Retour selon l'origine.
  ['/interviews/:id',     { mode: 'sub',  title: '',
                            backTo: '/actu?tab=actus', backLabel: 'Actualités' }],
  ['/login',              { mode: 'sub',  title: 'Connexion',
                            backTo: '/actu', backLabel: 'Actualités' }],
];

export function resolveHeader(pathname: string): HeaderConfig {
  for (const [pattern, cfg] of ROUTES) {
    if (matchPath(pattern, pathname)) return cfg;
  }
  return { mode: 'root', title: 'CAC Tennis' };
}

// Internal page to come back to after login or the profile; never the page itself or another origin.
export function returnPath(value: string | null | undefined): string | null {
  // Le navigateur lit `\` comme `/` et ignore tabulations et sauts de ligne : `/\t/evil.test` vaut `//evil.test`.
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[\\\t\n\r]/.test(value)) return null;
  return /^\/(?:login|profil)(?:[/?#]|$)/.test(value) ? null : value;
}
