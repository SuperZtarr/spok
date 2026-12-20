/*
 * Vue « Contenus » d'un espace (2026-12-20, demande Thomas) : TOUS les contenus portés par les éléments, quel que soit
 * leur type — une section par sorte (ordre et libellés du registre ITEM_CONTENT_KIND_DEFS), une VIGNETTE par contenu
 * (demande Thomas : jamais de présentation en liste). TileVisual remplit la vignette : image, 1re page, icône du site.
 * Les vues Images, Documents et Liens restent : elles ajoutent le zoom, l'envoi en masse et le rangement par glisser.
 * - Entrées : allContentEntries (lib/itemContentEntries) ; un schéma sans aperçu et une coordonnée y figurent aussi.
 *   Les données sécurisées (mots de passe, codes) n'en font jamais partie : elles ne sont pas dans item.contents.
 * - Clic sur la vignette : fiche de l'élément (onEdit). Bouton posé en haut à gauche, à côté du menu ⋮ : le contenu lui-même (ouvrir, télécharger, appeler…).
 * - Barre : un interrupteur par sorte présente (ViewToggle, activé = affichée), choix non retenu au rechargement.
 * Props : items (déjà filtrés par SpacePage), portalGroups (sous-espaces affichés : leurs contenus rejoignent les
 * sections, avec le nom de l'espace), callbacks du menu ⋮ comme les autres vues. Lecture seule : ne modifie rien.
 * Aide : components/views/help/contents.help.ts. Règle : businessRules « item-contents-all-view ».
 */
import { useMemo, useState } from 'react';
import { Download, ExternalLink, Files } from 'lucide-react';
import { DEFAULT_REFERENTIELS, ITEM_CONTENT_KIND_DEFS, type Item, type ItemContentKind, type SpaceReferentiels } from '@spok/shared';
import { ITEM_CONTENT_ICONS } from '../../constants/itemContentIcons';
import { getFileIcon } from '../../constants/ui';
import { safeHref } from '../../lib/sanitizeHtml';
import { useUrlMeta } from '../../hooks/useUrlMeta';
import { allContentEntries, fileExtension, type AnyContentEntry } from '../../lib/itemContentEntries';
import { hostOf } from '../../lib/itemFace';
import { buildItemMenuGroups, canSplitItem, hasChildItems, type ItemMenuCallbacks } from '../../lib/itemMenuGroups';
import { EmptyHelp } from '../../help/EmptyHelp';
import { HelpHint } from '../../help/HelpHint';
import { SpaceExportButton } from '../SpaceExportButton';
import { ViewHelpButton } from '../ViewHelpButton';
import { ItemActionMenu } from '../ui/ItemActionMenu';
import { ViewToggle } from '../ui/ViewToggle';
import { help as contentsHelp } from './help/contents.help';

const CH = contentsHelp.hints!;

interface ContentsViewProps extends ItemMenuCallbacks {
  items: Item[] | undefined;
  portalGroups?: { spaceId: string; spaceName: string; items: Item[] }[];
  referentiels?: SpaceReferentiels;
  canEdit?: boolean;
  canEditItem?: (item: { createdById?: string }) => boolean;
  spaceName?: string;
  viewContainerRef?: React.RefObject<HTMLDivElement>;
  onStartTour?: () => void;
  pulseHelp?: boolean;
}

/** Image de la vignette : l'image, la 1re page du fichier, l'aperçu du schéma, l'icône du site ; sinon une grande icône */
function TileVisual({ entry }: { entry: AnyContentEntry }) {
  const [failed, setFailed] = useState(false);
  const { content, href } = entry;
  const { data: meta } = useUrlMeta(content.kind === 'LINK' ? href : null);

  // Image illisible (failed) : l'icône de la sorte ou du format prend la place, jamais une vignette vide
  const image = content.kind === 'FILE' ? safeHref(content.previewUrl) : content.kind === 'IMAGE' || content.kind === 'DIAGRAM' ? href : null;
  if (image && !failed) {
    return (
      <img src={image} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)}
        className={`h-full w-full bg-white dark:bg-gray-900 ${content.kind === 'DIAGRAM' ? 'object-contain p-1' : content.kind === 'FILE' ? 'object-cover object-top' : 'object-cover'}`} />
    );
  }

  const ext = content.kind === 'FILE' ? fileExtension({ name: entry.name, url: content.url ?? '' }) : '';
  const Icon = ext ? getFileIcon(`fichier.${ext.toLowerCase()}`) : ITEM_CONTENT_ICONS[content.kind];
  const favicon = content.kind === 'LINK' && !failed ? safeHref(meta?.favicon) : null;
  const caption = content.kind === 'LINK' ? hostOf(href) : ext;
  return (
    <span className="h-full w-full flex flex-col items-center justify-center gap-2 px-2 bg-muted">
      {favicon
        ? <img src={favicon} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} className="w-12 h-12 object-contain" />
        : <Icon className="w-12 h-12 text-muted-foreground" strokeWidth={1.25} />}
      {caption && <span className="max-w-full truncate text-xs text-muted-foreground">{caption}</span>}
    </span>
  );
}

/** Action directe sur le contenu : ouvrir, télécharger, appeler, écrire, situer */
function EntryAction({ entry }: { entry: AnyContentEntry }) {
  const { kind } = entry.content;
  if (!entry.href) return null;
  const Icon = kind === 'FILE' ? Download : kind === 'PHONE' || kind === 'EMAIL' || kind === 'ADDRESS' ? ITEM_CONTENT_ICONS[kind] : ExternalLink;
  const inPlace = kind === 'PHONE' || kind === 'EMAIL';
  const label = CH[`open-${kind}`];
  return (
    <HelpHint text={label} className="inline-flex flex-shrink-0">
      <a href={entry.href} aria-label={`${label} : ${entry.name}`} data-tour="contents-open"
        {...(inPlace ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
        className="p-1 rounded text-muted-foreground hover:bg-accent hover:text-foreground transition-colors">
        <Icon className="w-4 h-4" />
      </a>
    </HelpHint>
  );
}

export function ContentsView({ items, portalGroups, referentiels, canEdit = true, canEditItem, spaceName, viewContainerRef, onStartTour, pulseHelp, ...callbacks }: ContentsViewProps) {
  const [hidden, setHidden] = useState<ReadonlySet<ItemContentKind>>(new Set());

  const spaceOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of portalGroups ?? []) for (const i of g.items) map.set(i.id, g.spaceName);
    return map;
  }, [portalGroups]);

  const sections = useMemo(() => {
    const entries = allContentEntries([...(items ?? []), ...(portalGroups ?? []).flatMap((g) => g.items)]);
    return ITEM_CONTENT_KIND_DEFS
      .map((def) => ({ def, entries: entries.filter((e) => e.content.kind === def.id) }))
      .filter((s) => s.entries.length > 0);
  }, [items, portalGroups]);
  const shown = sections.filter((s) => !hidden.has(s.def.id));

  const statusOptions = useMemo(
    () => (referentiels?.statuses ?? DEFAULT_REFERENTIELS.statuses).filter((s) => s.visible).sort((a, b) => a.order - b.order),
    [referentiels],
  );

  const toggle = (kind: ItemContentKind, show: boolean) => setHidden((prev) => {
    const next = new Set(prev);
    if (show) next.delete(kind); else next.add(kind);
    return next;
  });

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div id="view-header" data-devzone="contenu-barre-vue" data-compact="1000" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        {sections.length > 1 && (
          <div className="flex items-center gap-1" data-help-zone="contents:sortes">
            {sections.map(({ def }) => (
              <ViewToggle key={def.id} checked={!hidden.has(def.id)} onChange={(show) => toggle(def.id, show)}
                label={def.label} icon={ITEM_CONTENT_ICONS[def.id]} hint={CH.sortes} />
            ))}
          </div>
        )}
        <div className="flex-1" />
        <ViewHelpButton viewMode="contents" onStartTour={onStartTour} pulse={pulseHelp} />
        {spaceName && viewContainerRef && (
          <SpaceExportButton items={items ?? []} spaceName={spaceName} viewMode="contents" viewContainerRef={viewContainerRef} />
        )}
      </div>

      {sections.length === 0 ? (
        <EmptyHelp mode="contents" title="Aucun contenu" icon={Files} />
      ) : (
        <div className="flex-1 min-h-0 overflow-auto p-4 space-y-6">
          {shown.length === 0 && <p className="text-sm text-muted-foreground">{CH.allHidden}</p>}
          {shown.map(({ def, entries }) => {
            const SectionIcon = ITEM_CONTENT_ICONS[def.id];
            return (
              <section key={def.id} aria-label={def.label} data-help-zone="contents:section">
                <h3 className="flex items-center gap-2 mb-2 text-base font-semibold">
                  <SectionIcon className="w-4 h-4 text-muted-foreground" />
                  {def.label}
                  <span className="text-xs font-normal text-muted-foreground">{entries.length}</span>
                </h3>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
                  {entries.map((entry) => {
                    const { item } = entry;
                    const portal = spaceOf.get(item.id);
                    return (
                      <div key={entry.key} data-help-zone="contents:carte" data-tour="contents-card"
                        className="relative rounded-lg border bg-card overflow-hidden hover:shadow-md hover:border-primary/30 transition-all min-w-0">
                        <button type="button" onClick={() => callbacks.onEdit?.(item.id)} className="block w-full text-left">
                          <span className="block aspect-[4/3] overflow-hidden border-b"><TileVisual entry={entry} /></span>
                          <span className="block px-2.5 py-2">
                            <span className="block text-sm font-medium truncate">{entry.name}</span>
                            {entry.detail && <span className="block text-xs truncate">{entry.detail}</span>}
                            <span className="block text-xs text-muted-foreground truncate">{item.title || 'Sans titre'}{portal ? ` · ${portal}` : ''}</span>
                          </span>
                        </button>
                        <div className="absolute left-1.5 top-1.5 flex items-center rounded-md border bg-background/90 shadow-sm">
                          <EntryAction entry={entry} />
                          <ItemActionMenu
                            groups={buildItemMenuGroups(item.id, {
                              ...callbacks,
                              onAbsorbChildren: hasChildItems(item) ? callbacks.onAbsorbChildren : undefined,
                              onSplitDescription: canSplitItem(item) ? callbacks.onSplitDescription : undefined,
                            }, { item, canEdit: canEditItem ? canEditItem(item) : canEdit, statusOptions, currentStatusId: item.status || undefined })}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
