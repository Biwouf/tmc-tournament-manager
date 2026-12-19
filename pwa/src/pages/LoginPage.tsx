import PasswordInput from '../components/PasswordInput';
import { Link, useSearchParams } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useClub } from '../contexts/ClubContext';
import { useClubConfig } from '../hooks/useClubConfig';
import { isRencontrePath, loginError, signupReturnTo } from '../lib/signup';
import { CODE_REQUEST_MESSAGES, loginReturnPath, requestEmailCode } from '../lib/emailLogin';
import { CODE_MESSAGES, MAX_CODE_TRIES, resendAnnouncement, resendWait, sentNow, verifyEmailCode } from '../../../shared/emailCode';
import OtpCodeInput from '../../../shared/OtpCodeInput';
import { COMPO_COPY } from '../../../shared/teamCompoCopy.mjs';
import { formatClubName } from '../../../shared/formatClubName';

// Champs de 48 px, texte 16 px : pas de zoom automatique d'iOS au focus.
const inputClass = 'min-h-12 w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground outline-none transition focus:border-primary-ink focus:ring-2 focus:ring-primary-ink/20';
const primaryButton = 'min-h-12 w-full rounded-xl bg-primary text-base font-bold text-primary-foreground shadow-sm transition hover:brightness-95 disabled:opacity-60';
const textLink = 'flex min-h-11 w-full items-center justify-center text-center text-sm font-semibold text-primary-ink underline underline-offset-2 disabled:no-underline disabled:opacity-60';

interface LocationState {
  from?: string;
  /** « CAC – TC Grisolles 1, dimanche 22 novembre », posé par la section Compo. */
  compoContext?: string;
}

/**
 * Connexion (brief accueil §1) : le code à 6 chiffres reçu par e-mail est le mode par défaut, sans
 * mot de passe à retenir ; « Utiliser mon mot de passe » ouvre l'écran classique.
 */
export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { club } = useClub();
  const { config } = useClubConfig();
  const [params] = useSearchParams();
  const state = location.state as LocationState | undefined;
  const fromPath = loginReturnPath(state?.from, params.get('suite'), params.get('returnTo'));
  const toRencontre = isRencontrePath(fromPath);
  const signupReturn = signupReturnTo(fromPath);

  const [mode, setMode] = useState<'code' | 'password'>('code');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Écran 2 du mode code : l'heure du dernier envoi (null tant qu'aucun code n'est parti).
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [tries, setTries] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const codeInput = useRef<HTMLInputElement>(null);
  const codeStep = mode === 'code' && sentAt !== null;
  const wait = codeStep ? resendWait(sentAt, now) : 0;
  const announcement = codeStep ? resendAnnouncement(wait) : null;
  useEffect(() => { if (codeStep) codeInput.current?.focus(); }, [codeStep]);
  useEffect(() => {
    if (wait === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [wait, now]);

  const done = () => navigate(fromPath, { replace: true, state: toRencontre ? { welcome: 'compo' } : undefined });

  async function sendCode() {
    setError(null); setLoading(true);
    const result = await requestEmailCode(supabase, email, window.location.origin);
    setLoading(false);
    if (result !== 'sent') { setError(CODE_REQUEST_MESSAGES[result]); return; }
    const at = sentNow();
    setSentAt(at); setNow(at); setCode(''); setTries(0);
    codeInput.current?.focus(); // Renvoi : le champ est déjà là ; premier envoi : l'effet ci-dessus.
  }

  /** GoTrue refuse un second envoi avant 60 s : le message ne promet pas un renvoi encore bloqué. */
  const exhaustedMessage = () => resendWait(sentAt) > 0
    ? 'Trop d’essais avec ce code. Vous pourrez en demander un nouveau à la fin du décompte.'
    : CODE_MESSAGES.exhausted;

  /** Vérifie dès le 6ᵉ chiffre ; le champ n'est jamais désactivé et garde le focus. */
  async function checkCode(value: string) {
    if (loading) return;
    if (value.length !== 6) { setError('Saisissez les 6 chiffres du code.'); codeInput.current?.focus(); return; }
    if (tries >= MAX_CODE_TRIES) { setError(exhaustedMessage()); setCode(''); codeInput.current?.focus(); return; }
    setLoading(true); setError(null);
    const result = await verifyEmailCode(supabase, email, value, sentAt);
    setLoading(false);
    if (result === 'ok') { done(); return; }
    const refused = tries + (result === 'wrong' ? 1 : 0);
    setTries(refused);
    setError(result === 'expired' ? 'Ce code a expiré. Demandez-en un nouveau.'
      : result === 'wrong' && refused >= MAX_CODE_TRIES ? exhaustedMessage() : CODE_MESSAGES[result]);
    if (result !== 'failed') setCode('');
    codeInput.current?.focus();
  }

  async function signInWithPassword() {
    setError(null); setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) { setError(loginError(error)); return; }
    done();
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (mode === 'password') void signInWithPassword();
    else if (codeStep) void checkCode(code);
    else void sendCode();
  };
  const switchMode = (next: 'code' | 'password') => { setMode(next); setError(null); setSentAt(null); setCode(''); setTries(0); };
  const editEmail = () => { setSentAt(null); setCode(''); setError(null); setTries(0); };

  const errorBox = error && (
    <div id="login-error" role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </div>
  );
  const emailField = (
    <div>
      <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold text-foreground">Email</label>
      <input id="login-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)}
        className={inputClass} required autoComplete="email" autoCapitalize="none" spellCheck={false} />
    </div>
  );
  const tagline = (
    <p className="mb-2 text-sm text-foreground">
      {/^\/(?:cours|profil)/.test(fromPath) ? 'Retrouvez les cours et vos inscriptions avec votre compte membre.' : 'Retrouvez les actualités, les scores et les cours de votre club.'}
    </p>
  );
  const signupLink = (
    <Link to={`/inscription${signupReturn !== '/actu' ? `?returnTo=${encodeURIComponent(signupReturn)}` : ''}`} className={textLink}>Pas encore de compte ? Créer un compte</Link>
  );

  return (
    <div className="flex flex-col items-center px-4 pb-8 pt-6">
      {config.brand.logo && <img src={config.brand.logo} alt="" className="h-20 w-20 object-contain" />}
      {club?.name && <p className="mt-2 text-[15px] font-bold">{formatClubName(club.name)}</p>}
      <div className="mt-5 w-full max-w-sm rounded-2xl border bg-card p-5 shadow-sm">
        <h1 className="mb-1 text-2xl font-bold tracking-tight text-foreground">
          Connexion
        </h1>
        {toRencontre && <p className="mb-4 flex gap-2 rounded-xl border border-border bg-background p-3 text-sm">
          <svg viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" /></svg>
          {COMPO_COPY.loginContext(state?.compoContext)}
        </p>}

        {mode === 'password' ? (
          <>
            {tagline}
            <p className="mb-6 text-sm text-muted-foreground">Connectez-vous avec votre adresse e-mail et votre mot de passe.</p>
            <form onSubmit={handleSubmit} className="space-y-4" aria-busy={loading || undefined}>
              {errorBox}
              {emailField}
              <div>
                <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold text-foreground">Mot de passe</label>
                <PasswordInput id="login-password" value={password} onChange={(e) => setPassword(e.target.value)}
                  className={inputClass} required autoComplete="current-password" />
              </div>
              <button type="submit" disabled={loading} className={primaryButton}>
                {loading ? 'Connexion…' : 'Se connecter'}
              </button>
            </form>
            <Link to="/forgot-password" className={`mt-3 ${textLink}`}>Mot de passe oublié ?</Link>
            <button type="button" onClick={() => switchMode('code')} className={textLink}>Recevoir un code par e-mail</button>
            {signupLink}
          </>
        ) : codeStep ? (
          <>
            <p className="mb-4 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{email.trim()}</span>
              <button type="button" onClick={editEmail} className="min-h-11 font-semibold text-primary-ink underline underline-offset-2">Modifier</button>
            </p>
            <form onSubmit={handleSubmit} noValidate className="space-y-4" aria-busy={loading || undefined}>
              {errorBox}
              <div>
                <label htmlFor="login-code" className="mb-1.5 block text-sm font-semibold text-foreground">Code à 6 chiffres</label>
                <OtpCodeInput ref={codeInput} id="login-code" value={code} busy={loading} invalid={Boolean(error)}
                  describedBy={error ? 'login-error login-code-hint' : 'login-code-hint'} onChange={setCode} onComplete={(value) => void checkCode(value)}
                  boxClassName="flex h-14 items-center justify-center rounded-xl border border-border bg-background text-2xl font-bold tabular-nums text-foreground data-[active]:border-primary-ink data-[active]:ring-2 data-[active]:ring-primary-ink/20 data-[invalid]:border-red-400" />
                <p id="login-code-hint" className="mt-2 text-sm text-muted-foreground">Code envoyé à {email.trim()}. Valable 10 minutes.</p>
              </div>
              <button type="submit" disabled={loading} className={primaryButton}>
                {loading ? 'Vérification…' : 'Se connecter'}
              </button>
            </form>
            <button type="button" disabled={loading || wait > 0} onClick={() => void sendCode()} className={`mt-3 ${textLink}`}>
              {wait > 0 ? `Renvoyer le code (${wait} s)` : 'Renvoyer le code'}
            </button>
            <p role="status" className="sr-only">{announcement}</p>
            <button type="button" onClick={() => switchMode('password')} className={textLink}>Utiliser mon mot de passe</button>
          </>
        ) : (
          <>
            {tagline}
            <p className="mb-6 text-sm text-muted-foreground">Recevez un code à 6 chiffres par e-mail. Pas de mot de passe à retenir.</p>
            <form onSubmit={handleSubmit} className="space-y-4" aria-busy={loading || undefined}>
              {errorBox}
              {emailField}
              <button type="submit" disabled={loading} className={primaryButton}>
                {loading ? 'Envoi…' : 'Recevoir un code'}
              </button>
            </form>
            <button type="button" onClick={() => switchMode('password')} className={`mt-3 ${textLink}`}>Utiliser mon mot de passe</button>
            {signupLink}
          </>
        )}
      </div>
    </div>
  );
}
