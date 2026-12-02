// Brief SITE_AUTO_TENUP (PR B) — ouvert depuis « Compléter votre site » (`?retour=site`), un écran
// d'édition du site garde en tête, collé en haut, le chemin du retour : le club ne perd plus le fil.
import { Link, useLocation } from 'react-router-dom';
import { SITE_COMPLETION_PATH, isReturnSearch } from '../../lib/siteCompletion';

export default function SiteReturnLink() {
  const { search } = useLocation();
  if (!isReturnSearch(search)) return null;
  return (
    <nav aria-label="Retour" className="sticky top-2 z-20 rounded-xl border border-primary-ink/30 bg-background/95 px-4 py-1 shadow-sm backdrop-blur">
      <Link to={SITE_COMPLETION_PATH} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary-ink underline-offset-2 hover:underline">
        <span aria-hidden>←&nbsp;</span>Revenir à « Compléter votre site »
      </Link>
    </nav>
  );
}
