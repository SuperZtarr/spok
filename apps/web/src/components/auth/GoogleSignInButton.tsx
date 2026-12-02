/*
 * Bouton officiel « Continuer avec Google » (Google Identity Services), sous les formulaires de connexion et
 * d'inscription. Google authentifie la personne et renvoie une attestation (ID token) ; POST /auth/google la vérifie,
 * retrouve le compte (lié, ou de même adresse certifiée), sinon le crée, et renvoie les jetons SPOK habituels —
 * la suite est celle d'un login (useCompleteLogin). Rien de propre à Google n'est conservé côté web.
 * Props : pageKey — fiche d'aide de la page (« login » ou « register ») : zone `<fiche>:google` et rappel en ligne
 * (fields.google), lu avant d'agir car le bouton Google (iframe) ne porte pas d'infobulle.
 * Sans identifiant client côté API (GET /auth/google/config → null) : ne rend rien. Ne pas l'utiliser hors des pages
 * publiques d'authentification.
 */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { authApi, ApiError } from '../../lib/api';
import { FieldHelp } from '../../help/FieldHelp';
import { useCompleteLogin } from './useCompleteLogin';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

// Repères d'aide écrits en clair (help/coverage.test.ts les cherche littéralement dans le code)
const HELP_MARKS = {
  login: { 'data-help-zone': 'login:google', 'data-tour': 'login-google' },
  register: { 'data-help-zone': 'register:google', 'data-tour': 'register-google' },
} as const;

interface GoogleIdApi {
  initialize: (config: { client_id: string; callback: (response: { credential?: string }) => void; ux_mode?: 'popup' }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
}
declare global {
  interface Window { google?: { accounts: { id: GoogleIdApi } } }
}

// Script Google chargé une seule fois pour toute l'application
let gsiPromise: Promise<void> | null = null;
function loadGsi(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GSI_SRC;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => { gsiPromise = null; reject(new Error('Google indisponible')); };
      document.head.appendChild(script);
    });
  }
  return gsiPromise;
}

export function GoogleSignInButton({ pageKey }: { pageKey: 'login' | 'register' }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const completeLogin = useCompleteLogin();

  const { data: config } = useQuery({
    queryKey: ['auth', 'google-config'],
    queryFn: authApi.googleConfig,
    staleTime: Infinity,
    retry: false,
  });
  const clientId = config?.clientId ?? null;

  const googleMutation = useMutation({
    mutationFn: authApi.google,
    onSuccess: (data) => completeLogin(data),
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Connexion Google impossible, veuillez réessayer'),
  });
  // Le rappel Google est enregistré une fois : il passe par une référence pour toujours viser la mutation courante
  const mutateRef = useRef(googleMutation.mutate);
  mutateRef.current = googleMutation.mutate;

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    loadGsi().then(() => {
      const el = containerRef.current;
      if (cancelled || !el || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        ux_mode: 'popup',
        callback: (response) => {
          setError('');
          if (response.credential) mutateRef.current(response.credential);
          else setError('Connexion Google annulée');
        },
      });
      window.google.accounts.id.renderButton(el, {
        type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular',
        locale: 'fr', width: Math.min(400, Math.max(200, el.offsetWidth)),
      });
    }).catch(() => { if (!cancelled) setError('Le service Google ne répond pas'); });
    return () => { cancelled = true; };
  }, [clientId]);

  if (!clientId) return null;

  return (
    <div className="space-y-2" {...HELP_MARKS[pageKey]}>
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" />
      </div>
      <div ref={containerRef} className="flex justify-center min-h-[40px]" aria-busy={googleMutation.isPending} />
      {googleMutation.isPending && <p className="text-center text-xs text-muted-foreground">Connexion…</p>}
      {error && <p className="p-2 text-sm text-destructive bg-destructive/10 rounded-md">{error}</p>}
      <FieldHelp page={pageKey} field="google" className="text-center text-xs text-muted-foreground" />
    </div>
  );
}
