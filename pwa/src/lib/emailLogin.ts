// Brief accueil §1 : connexion par code à 6 chiffres reçu par e-mail, mode par défaut de la PWA.
// Le code se tape dans l'app elle-même (pas de lien magique : sur iPhone, un lien reçu s'ouvre dans
// Safari, hors de l'app installée). Vérification : `verifyEmailCode` de `shared/emailCode`.
import { returnPath } from '../components/layout/headerConfig';

export type CodeRequest = 'sent' | 'rate_limited' | 'failed';

type OtpClient = {
  auth: {
    signInWithOtp: (params: { email: string; options: { shouldCreateUser: boolean; emailRedirectTo: string } }) =>
      Promise<{ error: { status?: number; code?: string } | null }>;
  };
};

export const CODE_REQUEST_MESSAGES: Record<Exclude<CodeRequest, 'sent'>, string> = {
  rate_limited: 'Trop de demandes. Patientez quelques minutes avant de réessayer.',
  failed: 'Connexion impossible. Vérifiez votre connexion internet puis réessayez.',
};

/**
 * Envoie un code de connexion, sans créer de compte (`shouldCreateUser: false`, comme le BO).
 * Réponse identique que l'adresse ait un compte ou non (GoTrue refuse une adresse inconnue en 4xx) :
 * pas d'énumération des comptes ; seuls la limite de débit et une panne sont signalées.
 */
export async function requestEmailCode(client: OtpClient, email: string, origin: string): Promise<CodeRequest> {
  try {
    const { error } = await client.auth.signInWithOtp({
      email: email.trim(),
      // L'e-mail porte aussi un bouton : il ramène dans l'app du club, pas au back office.
      options: { shouldCreateUser: false, emailRedirectTo: `${origin}/actu` },
    });
    if (!error) return 'sent';
    // Identifiants seulement : jamais l'adresse ni la réponse brute.
    console.warn('[email-code] Request failed', { status: error.status, code: error.code });
    if (error.status === 429) return 'rate_limited';
    return error.status && error.status < 500 ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/**
 * Chemin de retour après la connexion : `state.from` du routeur, puis `?suite=` (lien venu d'ailleurs),
 * puis `?returnTo=` (survit à un rechargement). Chemin interne seulement, sinon `/actu` ;
 * `/profil` est un retour normal après une connexion.
 */
export function loginReturnPath(from: string | null | undefined, suite: string | null, returnTo: string | null): string {
  const requested = from ?? suite ?? returnTo;
  if (requested && /^\/profil(?:\?|$)/.test(requested)) return requested;
  return returnPath(requested) ?? '/actu';
}
