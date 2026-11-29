// Écran d'erreur de rendu du routeur (`errorElement` de `main.tsx`).
//
// Sans lui, le routeur de données affiche sa page par défaut : la pile d'appels, y compris en
// production, et aucune sortie. Ici : un message sobre, de quoi recharger ou revenir à
// l'accueil ; l'erreur reste dans la console. Lien `<a>` et non `<Link>` : on repart d'un
// document neuf plutôt que de rester dans l'application qui vient d'échouer.
import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';

export default function RouteErrorPage() {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-sm">
        <h1 className="text-lg font-semibold">Une erreur est survenue</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Cette page n’a pas pu s’afficher. Rechargez-la ; si le problème continue, revenez à l’accueil.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            Recharger la page
          </button>
          <a href="/" className="inline-flex min-h-10 items-center rounded-lg border border-border px-4 text-sm font-medium transition hover:bg-muted">
            Retour à l’accueil
          </a>
        </div>
      </div>
    </main>
  );
}
