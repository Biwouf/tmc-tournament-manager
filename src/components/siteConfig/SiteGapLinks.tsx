import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { siteGapLink } from '../../lib/siteScreens';
import { withReturn as returnPath } from '../../lib/siteCompletion';

const link = 'font-medium text-primary-ink underline-offset-2 hover:underline';

/**
 * « {lead} la page d'accueil, les tarifs et l'adresse. », chaque manque menant à l'écran qui le
 * comble (avec `?retour=site` si `withReturn`). Dès `sm`, une phrase ; en dessous, une liste de liens de 44 px (revue PR #301, I6).
 * Rend un bloc : à placer hors d'un `<p>`.
 */
export default function SiteGapLinks({ gaps, lead, className = '', withReturn = false }: { gaps: string[]; lead: string; className?: string; /** Liens ouverts depuis « Compléter votre site » (`?retour=site`). */ withReturn?: boolean }) {
  const links = gaps.map(siteGapLink).map((item) => (withReturn ? { ...item, path: returnPath(item.path) } : item));
  return (
    <div className={className}>
      <p className="m-0 hidden sm:block">
        {lead}{' '}
        {links.map((item, index) => (
          <Fragment key={item.gap}>
            {index > 0 && (index === links.length - 1 ? ' et ' : ', ')}
            <Link to={item.path} className={link}>{item.label}</Link>
          </Fragment>
        ))}
        .
      </p>
      <div className="sm:hidden">
        <p className="m-0">{lead} :</p>
        <ul className="m-0 list-none p-0">
          {links.map((item) => (
            <li key={item.gap}>
              <Link to={item.path} className={`${link} inline-flex min-h-11 items-center`}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
