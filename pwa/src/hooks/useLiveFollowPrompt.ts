import { useState } from 'react';
import { coursePushSupported } from '../lib/coursePush';
import { useLiveFollows } from './useLiveFollows';

// « Non merci » : masque la carte pour ce match ; après deux refus, plus de carte pour ce compte.
const PROMPT_MAX_DECLINES = 2;
function promptKey(userId: string, matchId?: string) {
  return matchId ? `live-follow-prompt:${userId}:${matchId}` : `live-follow-prompt:${userId}`;
}
function promptDeclined(userId: string, matchId: string): boolean {
  try {
    return localStorage.getItem(promptKey(userId, matchId)) === '1'
      || Number(localStorage.getItem(promptKey(userId))) >= PROMPT_MAX_DECLINES;
  } catch { return false; }
}
function rememberPromptDeclined(userId: string, matchId: string) {
  try {
    if (localStorage.getItem(promptKey(userId, matchId)) === '1') return;
    localStorage.setItem(promptKey(userId, matchId), '1');
    localStorage.setItem(promptKey(userId), String(Number(localStorage.getItem(promptKey(userId))) + 1));
  } catch { /* best effort */ }
}

// La carte de proposition est-elle à afficher ? enabled : membre, match non terminé.
// Tant qu'elle l'est, la page masque le bouton de l'en-tête.
export function useLiveFollowPrompt(clubId: string | null, userId: string | null, matchId: string | undefined, enabled: boolean) {
  const follows = useLiveFollows(enabled ? clubId : null, enabled ? userId : null);
  const [declined, setDeclined] = useState(() => !!userId && !!matchId && promptDeclined(userId, matchId));
  const visible = enabled && !!userId && !!matchId && !declined && coursePushSupported()
    && !(typeof Notification !== 'undefined' && Notification.permission === 'denied')
    && follows.isSuccess && !follows.data.includes(matchId);
  return {
    visible,
    decline: () => {
      if (userId && matchId) rememberPromptDeclined(userId, matchId);
      setDeclined(true);
    },
  };
}
