/*
 * Orchestration de l'envoi de plusieurs fichiers, indépendante de React et de l'API. Utilisée par les vues Images et
 * Documents (un fichier = un élément créé) et par la fiche (tous les fichiers dans le même élément) : voir useBulkUpload.
 * Pour chaque fichier : classifyUpload (image ou fichier, réduction d'image) → validateUploadFile → createItem (titre =
 * nom sans extension) → upload ; si l'envoi échoue, l'item créé est supprimé pour ne pas laisser d'item vide.
 * kind : 'image' = images seulement, le reste est refusé ; 'document' = tout fichier, les images étant reconnues et
 * envoyées comme images (Thomas 2026-12-20). upload reçoit la sorte retenue ; result.images compte les images reconnues.
 * Parallélisme borné (concurrency, 3 par défaut) ; onProgress(done, total) après chaque fichier, réussi ou non.
 * Les dépendances (deps) sont injectées : useBulkUpload les branche sur l'API, les tests sur des simulacres.
 */
import { IMAGE_ACCEPTED_TYPES, validateUploadFile, titleFromFileName, type UploadKind } from './uploadRules';

export interface BulkUploadDeps {
  /** Réduction d'une image avant envoi (lib/imageResize) ; jamais appelée pour un autre fichier */
  prepare: (file: File) => Promise<File>;
  createItem: (title: string) => Promise<string>;
  upload: (itemId: string, file: File, kind: UploadKind) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
}

export interface BulkUploadFailure {
  name: string;
  reason: string;
}

export interface BulkUploadResult {
  succeeded: number;
  /** Parmi les réussis, ceux envoyés comme images */
  images: number;
  failures: BulkUploadFailure[];
}

export interface BulkUploadOptions {
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : 'Erreur inconnue';
}

/** Sorte retenue pour un fichier et fichier à envoyer. Une image refusée comme image (GIF trop lourd…) reste un fichier, intacte. */
export async function classifyUpload(
  original: File, kind: UploadKind, prepare: BulkUploadDeps['prepare'],
): Promise<{ kind: UploadKind; file: File }> {
  if (!IMAGE_ACCEPTED_TYPES.includes(original.type)) return { kind, file: original };
  const file = await prepare(original);
  if (kind === 'document' && validateUploadFile(file, 'image')) return { kind: 'document', file: original };
  return { kind: 'image', file };
}

export async function runBulkUpload(
  files: File[],
  kind: UploadKind,
  deps: BulkUploadDeps,
  { concurrency = 3, onProgress }: BulkUploadOptions = {},
): Promise<BulkUploadResult> {
  const failures: BulkUploadFailure[] = [];
  let succeeded = 0;
  let images = 0;
  let done = 0;
  let next = 0;

  const processOne = async (original: File) => {
    let itemId: string | null = null;
    try {
      const { kind: sort, file } = await classifyUpload(original, kind, deps.prepare);
      const invalid = validateUploadFile(file, sort);
      if (invalid) {
        failures.push({ name: original.name, reason: invalid });
        return;
      }
      itemId = await deps.createItem(titleFromFileName(original.name));
      await deps.upload(itemId, file, sort);
      succeeded++;
      if (sort === 'image') images++;
    } catch (err) {
      failures.push({ name: original.name, reason: errorMessage(err) });
      if (itemId) await deps.deleteItem(itemId).catch(() => {});
    } finally {
      done++;
      onProgress?.(done, files.length);
    }
  };

  const worker = async () => {
    while (next < files.length) {
      const file = files[next++];
      await processOne(file);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  return { succeeded, images, failures };
}
