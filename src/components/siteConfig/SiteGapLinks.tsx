import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { siteGapLink } from '../../lib/siteScreens';

/** « la page d'accueil, les tarifs et l'adresse », chaque manque menant à l'écran qui le comble. */
export default function SiteGapLinks({ gaps }: { gaps: string[] }) {
  const links = gaps.map(siteGapLink);
  return <>
    {links.map((link, index) => (
      <Fragment key={link.gap}>
        {index > 0 && (index === links.length - 1 ? ' et ' : ', ')}
        <Link to={link.path} className="font-medium text-primary underline-offset-2 hover:underline">{link.label}</Link>
      </Fragment>
    ))}
  </>;
}
