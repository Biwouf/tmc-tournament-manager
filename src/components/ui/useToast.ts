// Contrat des messages brefs du BO : cf. `Toast.tsx` pour le rendu (`ToastProvider`).
import { createContext, useContext } from 'react';

export const TOAST_DURATION_MS = 8000;
export const TOAST_MAX = 3;

export type ToastOptions = {
  message: string;
  /** Libellé de l'action (« Annuler », « Rétablir »). Sans `onAction`, pas de bouton. */
  actionLabel?: string;
  onAction?: () => void;
  duration?: number;
};

export type ToastApi = {
  /** Affiche un message ; renvoie son identifiant (pour `dismiss`). */
  show: (options: ToastOptions) => number;
  dismiss: (id: number) => void;
};

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast doit être utilisé sous <ToastProvider>.');
  return api;
}
