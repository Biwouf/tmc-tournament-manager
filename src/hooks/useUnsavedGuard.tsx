// Garde des modifications non publiées (brief admin du site, D7).
//
// Deux sorties à couvrir : la navigation DANS l'app (menu, bouton Retour) — `useBlocker`, qui
// exige le routeur de données de `main.tsx` — et la fermeture ou le rechargement de l'onglet —
// `beforeunload`, où le navigateur affiche sa propre fenêtre (texte non personnalisable).
//
// Changer seulement de `#fragment` ou de `?requête` sur la même page ne bloque pas : on reste
// sur l'écran, rien n'est perdu.
import { useEffect, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import ConfirmDialog from '../components/ui/ConfirmDialog';

/** Renvoie la fenêtre « Quitter sans publier ? » à rendre dans l'écran (ou `null`). */
export function useUnsavedGuard(dirty: boolean): ReactNode {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Requis par les navigateurs plus anciens pour afficher la fenêtre.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  if (blocker.state !== 'blocked') return null;
  return (
    <ConfirmDialog
      title="Quitter sans publier ?"
      description="Vos modifications n’ont pas été publiées. Si vous quittez cette page, elles seront perdues."
      confirmLabel="Quitter sans publier"
      cancelLabel="Rester sur la page"
      destructive
      onConfirm={() => blocker.proceed()}
      onCancel={() => blocker.reset()}
    />
  );
}
