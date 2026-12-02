import { useLocation } from 'react-router-dom';
import { useSite } from '../../contexts/SiteContext';

/**
 * Bandeau de l'aperçu éphémère du BO (brief admin du site, PR4). « Fermer l'aperçu » renvoie au
 * serveur un jeton vide : il efface le cookie et redirige vers la même page, publiée.
 */
export default function PreviewBanner() {
  const { preview } = useSite();
  const { pathname } = useLocation();
  if (!preview) return null;
  return (
    <div role="region" aria-label="Aperçu" className="border-b-2 border-amber-400 bg-[#2a2220] text-white">
      <p className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-[13px] font-semibold">
        <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-black">APERÇU — non publié</span>
        <span>Cette version n’est pas en ligne : seules les personnes qui ont le lien la voient, pendant 30 minutes au plus.</span>
        <a href={`${pathname}?preview=0`} className="underline underline-offset-2">Fermer l’aperçu</a>
      </p>
    </div>
  );
}
