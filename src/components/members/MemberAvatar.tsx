import { useState } from 'react';
import { avatarTone, initials } from '../../../shared/accountCopy.mjs';

// Mêmes paires fond / texte que le rond de la PWA (`pwa/src/components/Avatar.tsx`, brief §5.4).
const TONES: Record<number, { background: string; color: string }> = {
  1: { background: '#F3E1DC', color: '#7A2E22' },
  2: { background: '#E0ECDF', color: '#2D5A2B' },
  3: { background: '#DCE7F3', color: '#23466E' },
  4: { background: '#EDE3F4', color: '#57307A' },
  5: { background: '#F5EBD3', color: '#6B4A0E' },
  6: { background: '#DDEFEF', color: '#1F5E5E' },
};

/** Rond d'un membre dans le BO : photo (URL signée) posée sur les initiales une fois chargée. Décoratif. */
export default function MemberAvatar({ userId, prenom, nom, src, size = 48 }: {
  userId: string; prenom: string; nom: string; src?: string; size?: number;
}) {
  const [loaded, setLoaded] = useState<string | null>(null);
  return (
    <span aria-hidden="true" className="relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-bold"
      style={{ ...TONES[avatarTone(userId)], width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {initials(prenom, nom)}
      {src && <img src={src} alt="" loading="lazy" decoding="async" onLoad={() => setLoaded(src)} onError={() => setLoaded(null)}
        className={`absolute inset-0 h-full w-full object-cover ${loaded === src ? '' : 'opacity-0'}`} />}
    </span>
  );
}
