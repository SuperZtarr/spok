/*
 * Métadonnées d'une adresse (titre, description, icône du site) par GET /url-meta, pour illustrer un lien (2026-12-20,
 * vignettes de la vue Contenus). Param : url, null = aucune requête. Même clé de cache ['url-meta', url] que LinksView
 * et GlobalLinksPage, qui ont encore leur propre requête : tout nouvel usage passe par ce hook.
 */
import { useQuery } from '@tanstack/react-query';

const API_URL = import.meta.env.VITE_API_URL || '';

export interface UrlMeta {
  title: string | null;
  description: string | null;
  favicon: string | null;
}

export function useUrlMeta(url: string | null) {
  return useQuery<UrlMeta>({
    queryKey: ['url-meta', url],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`${API_URL}/url-meta?url=${encodeURIComponent(url!)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return { title: null, description: null, favicon: null };
      return res.json();
    },
    enabled: !!url,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });
}
