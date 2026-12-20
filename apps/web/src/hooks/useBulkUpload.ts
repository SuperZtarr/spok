/*
 * Envoi de plusieurs fichiers à la fois. Deux usages :
 * - vues Images / Documents (sans itemId) : un élément « Élément » (type UNDEFINED) créé par fichier, à la racine de
 *   l'espace, titré du nom du fichier sans extension (lot 3a, décision Thomas 2026-11-08) ;
 * - fiche (avec itemId, ItemContentsSection, Thomas 2026-12-20) : tous les fichiers vont dans cet élément, l'un après
 *   l'autre (l'API calcule la place de chaque contenu d'après les précédents) ; rien n'est créé ni supprimé.
 * Params : spaceId, kind ('image' = images seulement ; 'document' = tout fichier, images reconnues), itemId.
 * Branche runBulkUpload (lib/bulkUpload) sur itemsApi et itemContentsApi ; les images sont réduites dans le navigateur
 * (lib/imageResize). start renvoie le bilan. À la fin, relit une seule fois les listes, le compteur de l'espace et,
 * avec itemId, la fiche.
 */
import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { itemsApi, itemContentsApi } from '../lib/api';
import { runBulkUpload, type BulkUploadResult } from '../lib/bulkUpload';
import { resizeImageFile } from '../lib/imageResize';
import type { UploadKind } from '../lib/uploadRules';

export interface BulkUploadProgress {
  done: number;
  total: number;
}

export function useBulkUpload(spaceId: string | undefined, kind: UploadKind, itemId?: string) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<BulkUploadProgress | null>(null);
  const [result, setResult] = useState<BulkUploadResult | null>(null);

  const start = useCallback(async (files: File[]): Promise<BulkUploadResult | null> => {
    if (!spaceId || files.length === 0) return null;
    setResult(null);
    setProgress({ done: 0, total: files.length });
    try {
      const res = await runBulkUpload(files, kind, {
        prepare: resizeImageFile,
        createItem: async (title) => itemId ?? (await itemsApi.create(spaceId, { type: 'UNDEFINED', title })).id,
        upload: async (id, file, sort) => {
          await itemContentsApi.upload(spaceId, id, sort === 'image' ? 'image' : 'file', file);
        },
        // Fiche : l'élément existait avant l'envoi, un échec ne doit jamais le supprimer
        deleteItem: async (id) => { if (!itemId) await itemsApi.delete(spaceId, id); },
      }, {
        concurrency: itemId ? 1 : undefined,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setResult(res);
      return res;
    } finally {
      setProgress(null);
      if (itemId) queryClient.invalidateQueries({ queryKey: ['item', spaceId, itemId] });
      queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
      queryClient.invalidateQueries({ queryKey: ['space', spaceId] });
    }
  }, [spaceId, kind, itemId, queryClient]);

  const dismissResult = useCallback(() => setResult(null), []);

  return { start, progress, result, dismissResult, running: progress !== null };
}
