// Garde des modifications non publiées (brief admin du site, D7).
//
// Deux sorties à couvrir : la navigation DANS l'app (menu, bouton Retour) — `useBlocker`, qui
// exige le routeur de données de `main.tsx` — et la fermeture ou le rechargement de l'onglet —
// `beforeunload`, où le navigateur affiche sa propre fenêtre (texte non personnalisable).
//
// Changer seulement de `#fragment` ou de `?requête` sur la même page ne bloque pas : on reste
// sur l'écran, rien n'est perdu.
//
// `release()` désarme la garde tout de suite. À appeler juste avant un `navigate()` lancé dans le
// même geste que la publication : à cet instant le rendu n'a pas encore vu `dirty = false`, et la
// garde demanderait « Quitter sans publier ? » alors que tout vient d'être publié. Elle se réarme
// dès que `dirty` change de nouveau.
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { useBlocker } from 'react-router-dom';
import ConfirmDialog from '../components/ui/ConfirmDialog';

export function useUnsavedGuard(dirty: boolean): { dialog: ReactNode; release: () => void } {
  const released = useRef(false);
  useEffect(() => {
    released.current = false;
  }, [dirty]);
  const release = useCallback(() => {
    released.current = true;
  }, []);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !released.current && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (released.current) return;
      event.preventDefault();
      // Requis par les navigateurs plus anciens pour afficher la fenêtre.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const dialog =
    blocker.state === 'blocked' ? (
      <ConfirmDialog
        title="Quitter sans publier ?"
        description="Vos modifications n’ont pas été publiées. Si vous quittez cette page, elles seront perdues."
        confirmLabel="Quitter sans publier"
        cancelLabel="Rester sur la page"
        destructive
        onConfirm={() => blocker.proceed()}
        onCancel={() => blocker.reset()}
      />
    ) : null;

  return { dialog, release };
}
