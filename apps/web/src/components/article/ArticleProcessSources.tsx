/*
 * ArticleProcessSources — processus de l'espace parcouru, sous l'arbre de la modale « Ajouter d'un autre espace » d'un
 * article (AddItemsDialog, prop browse.extra — 2026-12-10, reprend l'onglet « Processus » de l'ancien ArticleBrowser).
 * Pour chaque élément Process non vide de cet espace : « Tout le process (n) » ou un de ses couloirs →
 * onAddProcess({ kind: 'process', processId, laneId? }) (aperçu puis confirmation : ArticleComposer.startBatch).
 * Source : articlesApi.browseSpaces(…, 'all') (espaces lisibles hors mode admin, avec leurs processus). Rien n'est
 * rendu si l'espace n'a pas de processus. Texte : pages/help/article.help.ts (hint addProcess).
 */
import { useQuery } from '@tanstack/react-query';
import type { ArticleBatchSource } from '@spok/shared';
import { articlesApi } from '../../lib/api';
import { pageHint } from '../../help/pageHint';

type ProcessSource = Extract<ArticleBatchSource, { kind: 'process' }>;

export function ArticleProcessSources({ spaceId, articleId, browsedSpaceId, onAddProcess }: {
  spaceId: string;
  articleId: string;
  browsedSpaceId: string;
  onAddProcess: (source: ProcessSource) => void;
}) {
  const { data } = useQuery({
    queryKey: ['article-browse-spaces', spaceId, articleId, 'all'],
    queryFn: () => articlesApi.browseSpaces(spaceId, articleId, 'all'),
  });
  const processes = data?.find((s) => s.spaceId === browsedSpaceId)?.processes ?? [];
  if (!processes.length) return null;

  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-muted-foreground">{pageHint('article', 'addProcess')}</p>
      {processes.map((p) => (
        <div key={p.id} className="space-y-1">
          <p className="text-sm font-medium truncate">{p.title || 'Sans titre'}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => onAddProcess({ kind: 'process', processId: p.id })} className="text-xs px-2 py-1 rounded border border-primary/60 text-primary hover:bg-primary/10">
              Tout le process ({p.nodeCount})
            </button>
            {p.lanes.map((l) => (
              <button key={l.id} type="button" onClick={() => onAddProcess({ kind: 'process', processId: p.id, laneId: l.id })} className="text-xs px-2 py-1 rounded border border-border hover:bg-accent truncate max-w-[16rem]">
                {l.title}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
