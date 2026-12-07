import { trackPasswordRecovery } from './passwordRecovery';
import { createClient } from '@supabase/supabase-js';
import { signupConfig } from './clubSignup';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const appEnv = (import.meta.env.VITE_ENV as string | undefined) ?? 'development';

// Garde-fou : le serveur de dev local ne doit jamais pointer sur la prod.
if (import.meta.env.DEV && appEnv === 'production') {
  console.error(
    '[ENV] ⚠️ Serveur de dev local connecté à la base de PRODUCTION (VITE_ENV=production). ' +
      'Vérifie ton .env.local — il doit pointer sur le projet Supabase de dev.',
  );
} else if (import.meta.env.DEV) {
  console.info(`[ENV] Environnement applicatif : ${appEnv}`);
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export const passwordRecovery = trackPasswordRecovery(supabase);

/** Recherche du club Ten'Up par ville dans les premiers pas (07/12/2026) : Edge publique du tunnel
 *  et clé Turnstile. Ici pour que les composants n'aient pas à lire `import.meta.env`. */
export const tenupLookupEndpoint = `${supabaseUrl}/functions/v1/tenup-lookup`;
export const turnstileSiteKey = signupConfig(import.meta.env).siteKey;
