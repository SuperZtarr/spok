/*
 * Zone de dépôt d'images et de fichiers, plusieurs à la fois (glisser-déposer, clic, Ctrl+V) — zone Contenus de la fiche.
 * Props : onUpload(files) reçoit tous les fichiers choisis ; isUploading bloque la zone pendant l'envoi.
 * Ne contrôle rien elle-même : tri image / fichier, formats et tailles = lib/bulkUpload (useBulkUpload), bilan affiché
 * par BulkUploadStatus. Ctrl+V : ignoré si le presse-papiers porte aussi du texte (collage dans un champ).
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, Loader2, FileText, ClipboardPaste } from 'lucide-react';
import { DOCUMENT_MAX_MB } from '../../lib/uploadRules';

interface FileUploadZoneProps {
  onUpload: (files: File[]) => void;
  isUploading?: boolean;
}

/** Une capture collée s'appelle toujours « image.png » : nom distinct pour la reconnaître ensuite */
function nameCapture(file: File): File {
  return file.name === 'image.png' ? new File([file], `capture-${Date.now()}.png`, { type: file.type }) : file;
}

export function FileUploadZone({ onUpload, isUploading = false }: FileUploadZoneProps) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const send = useCallback((files: File[]) => {
    if (!isUploading && files.length > 0) onUpload(files);
  }, [isUploading, onUpload]);

  const onDrag = (active: boolean) => (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(active && !isUploading);
  };

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      const files = Array.from(data?.files ?? []);
      if (files.length === 0 || data?.types.includes('text/plain')) return;
      e.preventDefault();
      send(files.map(nameCapture));
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [send]);

  return (
    <div>
      <div
        onDrop={(e) => { onDrag(false)(e); send(Array.from(e.dataTransfer.files)); }}
        onDragOver={onDrag(true)}
        onDragLeave={onDrag(false)}
        onClick={() => !isUploading && inputRef.current?.click()}
        className={`flex flex-col items-center justify-center gap-3 p-8 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
          dragActive
            ? 'border-primary bg-primary/5'
            : 'border-border hover:border-primary/50 hover:bg-muted/50'
        } ${isUploading ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        {isUploading ? (
          <>
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <span className="text-sm text-muted-foreground">Envoi en cours…</span>
          </>
        ) : (
          <>
            {dragActive ? <FileText className="w-8 h-8 text-primary" /> : <Upload className="w-8 h-8 text-muted-foreground" />}
            <div className="text-center">
              <span className="text-sm text-muted-foreground">
                Glissez des images ou des fichiers, <span className="text-primary font-medium">cliquez pour en choisir</span>
              </span>
              <p className="text-xs text-muted-foreground/70 mt-1 flex items-center justify-center gap-1">
                <ClipboardPaste className="w-3 h-3" /> ou Ctrl+V pour coller une capture
              </p>
              <p className="text-xs text-muted-foreground/70 mt-0.5">
                Plusieurs à la fois — images réduites automatiquement, {DOCUMENT_MAX_MB} Mo au plus par fichier
              </p>
            </div>
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        aria-label="Images et fichiers à joindre"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          send(files);
        }}
        className="hidden"
      />
    </div>
  );
}
