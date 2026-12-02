/*
 * Suite commune d'une connexion réussie (mot de passe ou Google) : vide le cache des requêtes, promeut la dernière
 * page en « Retourner à » si la session avait expiré (spok_session_expired → spok_resume, lu par GlobalNavBar),
 * enregistre la session (setAuth — le refresh proactif du store reste le seul mécanisme de renouvellement), puis
 * ouvre l'invitation en attente ou l'accueil. Ne redirige jamais vers la page d'avant : toujours `/` (ou l'invitation).
 * Usage : `const completeLogin = useCompleteLogin(); … onSuccess: (data) => completeLogin(data)`.
 */
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthResponse } from '@spok/shared';
import { useAuthStore } from '../../stores/auth';

export function useCompleteLogin() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((state) => state.setAuth);

  return useCallback((data: AuthResponse) => {
    queryClient.clear();
    if (sessionStorage.getItem('spok_session_expired')) {
      const lastLocation = sessionStorage.getItem('spok_last_location');
      if (lastLocation) sessionStorage.setItem('spok_resume', lastLocation);
      sessionStorage.removeItem('spok_session_expired');
    }
    const pendingToken = localStorage.getItem('spok_pending_invitation_token');
    setAuth(data.user, data.tokens.accessToken, data.tokens.refreshToken);
    if (pendingToken) {
      localStorage.removeItem('spok_pending_invitation_token');
      navigate(`/invitation?token=${pendingToken}`);
    } else {
      navigate('/');
    }
  }, [navigate, queryClient, setAuth]);
}
