/*
 * Modale de choix, partie par partie, avant « Éclater en sous-éléments » ou « Absorber les enfants »
 * (demande Thomas 2026-11-26 : confirmer partie par partie au lieu d'une exécution immédiate).
 * - mode 'split' (arbre H1 › H2 › H3, H1 ajouté 2026-12-02) : sections lues par splitDescriptionSections
 *   (@spok/shared, même découpage que l'API ; premier niveau = titre le plus haut présent).
 *   · une ligne par titre de premier niveau, cochée à l'ouverture : cochée = sous-élément, décochée = reste dans la
 *     description ; le niveau du titre (H1, H2, H3) est affiché devant ;
 *   · sous chaque titre, ses sous-titres en retrait, décochés à l'ouverture : coché = sous-élément du plus proche titre
 *     coché au-dessus (sinon de l'élément), décoché = reste dans le texte. Chaque titre se coche seul (2026-12-04, bug
 *     cmx87dzvc00gq12q4tdnkcm2c : imposer le parent vidait la description quand elle n'avait qu'un H1) ;
 *   · bloc Contenus (si l'élément en a, même sans aucun titre) : par contenu, « Reste sur l'élément » par défaut,
 *     « Nouveau sous-élément » (créé à son nom, NEW_ITEM_TARGET → contentItems) ou l'un des sous-éléments cochés ; une
 *     destination devenue décochée revient à « Reste ». Données sécurisées : jamais listées.
 * - mode 'absorb' : une ligne par enfant direct (childItems, déjà triés) ; les enfants non cochés restent enfants.
 * Le bouton de confirmation est désactivé si rien n'est coché.
 * Props : mode, itemId + itemSpaceId (fiche relue pour la description et les contenus), itemTitle, childItems (absorb),
 * onConfirm(DescriptionSplitRequest | ids d'enfants), isPending. L'appel API reste dans useSpaceActions.
 * Aide : fiche components/help/item-parts-pick.help.ts (« ? », zones liste / tout / sous-titres / contenus, rappels pageHint).
 */
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DescriptionSection, DescriptionSplitRequest, Item } from '@spok/shared';
import { splitDescriptionSections, descriptionPathKey, sortItemContents, itemContentKindDef } from '@spok/shared';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { itemsApi } from '../lib/api';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { pageHint } from '../help/pageHint';

export type ItemPartsMode = 'split' | 'absorb';

/** Destination d'un contenu : nouveau sous-élément à son nom (envoyé dans contentItems). */
const NEW_ITEM_TARGET = '__new__';

interface ItemPartsPickModalProps {
  mode: ItemPartsMode | null;
  itemId: string | null;
  itemSpaceId: string;
  itemTitle?: string;
  /** Enfants directs de l'élément, dans l'ordre (mode absorb). */
  childItems: Item[];
  onClose: () => void;
  /** split : H2 / H3 cochés et destination des contenus ; absorb : ids des enfants cochés. */
  onConfirm: (selection: DescriptionSplitRequest | string[]) => void;
  isPending?: boolean;
}

/** Début du texte d'une partie, sans balises, pour reconnaître la section ou l'enfant. */
function textPreview(html?: string | null): string {
  const text = (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

/** Arbre de titres aplati dans l'ordre d'affichage ; clé = chemin (« 0 », « 0.1 »…), '' = reste sur l'élément (contenus). */
function flattenSections(sections: DescriptionSection[], parent: number[] = []): { key: string; path: number[]; section: DescriptionSection }[] {
  return sections.flatMap((section, i) => {
    const path = [...parent, i];
    return [{ key: descriptionPathKey(path), path, section }, ...flattenSections(section.subsections, path)];
  });
}

export function ItemPartsPickModal({
  mode, itemId, itemSpaceId, itemTitle, childItems, onClose, onConfirm, isPending,
}: ItemPartsPickModalProps) {
  const isOpen = !!mode && !!itemId;
  const isSplit = mode === 'split';

  const { data: item, isLoading } = useQuery({
    queryKey: ['item', itemSpaceId, itemId],
    queryFn: () => itemsApi.get(itemSpaceId, itemId!),
    enabled: isOpen && isSplit,
    refetchOnMount: 'always',
    staleTime: 0,
  });

  // ── Éclater : arbre de titres, contenus ──
  const sections = useMemo(() => splitDescriptionSections(item?.description).sections, [item?.description]);
  const rows = useMemo(() => flattenSections(sections), [sections]);
  const contents = useMemo(() => sortItemContents(item?.contents ?? []), [item?.contents]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Record<string, string>>({});
  const splitKey = `${item?.id}|${item?.description}`;
  // Ouverture ou fiche relue : tout le premier niveau, aucun sous-titre, contenus laissés sur l'élément
  useEffect(() => {
    setPicked(new Set(sections.map((_, i) => descriptionPathKey([i]))));
    setTargets({});
  }, [splitKey, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleIn = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    return next;
  };
  /** Titres éclatés : chacun se coche seul, un parent décoché reste dans le texte. */
  const activeRows = rows.filter((r) => picked.has(r.key));
  /** Destinations proposées aux contenus : sous-éléments qui seront créés, dans l'ordre. */
  const destinations = activeRows.map((r) => ({ key: r.key, label: `${'— '.repeat(r.path.length - 1)}${r.section.title || 'Sans titre'}` }));
  const destinationKeys = new Set(destinations.map((d) => d.key));
  const effectiveTarget = (contentId: string) => {
    const t = targets[contentId] ?? '';
    return t === NEW_ITEM_TARGET || destinationKeys.has(t) ? t : '';
  };
  /** Tous les sous-titres (bouton « Éclater tous les sous-titres »). */
  const allSubKeys = rows.filter((r) => r.path.length > 1).map((r) => r.key);
  const allSubChecked = allSubKeys.length > 0 && allSubKeys.every((k) => picked.has(k));
  const topKeys = sections.map((_, i) => descriptionPathKey([i]));

  const confirmSplit = () => {
    const movedContents = contents.flatMap((c) => {
      const target = effectiveTarget(c.id);
      return target && target !== NEW_ITEM_TARGET ? [{ contentId: c.id, path: target.split('.').map(Number) }] : [];
    });
    const contentItems = contents.filter((c) => effectiveTarget(c.id) === NEW_ITEM_TARGET).map((c) => c.id);
    onConfirm({ paths: activeRows.map((r) => r.path), contents: movedContents, contentItems });
  };

  // ── Absorber : enfants directs ──
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const childKeys = childItems.map((c) => c.id).join('|');
  useEffect(() => { setChecked(new Set(childItems.map((c) => c.id))); }, [childKeys, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const allChildrenChecked = childItems.length > 0 && checked.size === childItems.length;

  // ── Pied commun ──
  const newFromContents = isSplit ? contents.filter((c) => effectiveTarget(c.id) === NEW_ITEM_TARGET).length : 0;
  const count = isSplit ? activeRows.length + newFromContents : childItems.filter((c) => checked.has(c.id)).length;
  const movedCount = isSplit ? contents.filter((c) => effectiveTarget(c.id) && effectiveTarget(c.id) !== NEW_ITEM_TARGET).length : 0;
  const confirmLabel = isSplit
    ? `Éclater : ${count} sous-élément${count > 1 ? 's' : ''}${movedCount > 0 ? `, ${movedCount} contenu${movedCount > 1 ? 's' : ''} déplacé${movedCount > 1 ? 's' : ''}` : ''}`
    : `Absorber ${count} sous-élément${count > 1 ? 's' : ''}`;
  const rowCount = isSplit ? sections.length : childItems.length;
  const allChecked = isSplit ? topKeys.length > 0 && topKeys.every((k) => picked.has(k)) : allChildrenChecked;
  const toggleAll = () => {
    if (isSplit) setPicked((prev) => {
      const next = new Set(prev);
      topKeys.forEach((k) => (allChecked ? next.delete(k) : next.add(k)));
      return next;
    });
    else setChecked(allChecked ? new Set() : new Set(childItems.map((c) => c.id)));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSplit ? 'Éclater en sous-éléments' : 'Absorber les sous-éléments'}
      devName="ItemPartsPickModal"
    >
      <div className="flex justify-end -mt-2 mb-1"><PageHelpButton pageKey="item-parts-pick" /></div>
      <div className="space-y-3">
        {itemTitle && <div className="p-3 bg-muted rounded-md font-semibold truncate">{itemTitle}</div>}
        <p className="text-sm text-muted-foreground">
          {pageHint('item-parts-pick', isSplit ? 'introSplit' : 'introAbsorb')}
        </p>

        <div className="flex justify-end gap-4">
          {isSplit && allSubKeys.length > 0 && (
            <HelpHint text={pageHint('item-parts-pick', 'subsectionsSplit')}>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                data-help-zone="item-parts-pick:sous-titres"
                onClick={() => setPicked((prev) => {
                  const next = new Set(prev);
                  allSubKeys.forEach((k) => (allSubChecked ? next.delete(k) : next.add(k)));
                  return next;
                })}
              >
                {allSubChecked ? 'Garder les sous-titres dans le texte' : 'Éclater tous les sous-titres'}
              </button>
            </HelpHint>
          )}
          <button
            type="button"
            className="text-xs text-primary hover:underline disabled:opacity-50"
            data-help-zone="item-parts-pick:tout"
            disabled={rowCount === 0}
            onClick={toggleAll}
          >
            {allChecked ? 'Tout décocher' : 'Tout cocher'}
          </button>
        </div>

        <div className="max-h-[400px] overflow-y-auto border rounded-md divide-y" data-help-zone="item-parts-pick:liste">
          {isSplit && isLoading ? (
            <p className="p-3 text-sm text-muted-foreground">Chargement…</p>
          ) : rowCount === 0 && isSplit && contents.length > 0 ? (
            <p className="p-3 text-sm text-muted-foreground">{pageHint('item-parts-pick', 'contentsOnlySplit')}</p>
          ) : rowCount === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              {pageHint('item-parts-pick', isSplit ? 'emptySplit' : 'emptyAbsorb')}
            </p>
          ) : isSplit ? rows.map((r) => {
            const depth = r.path.length - 1;
            return (
              <label
                key={r.key}
                className={`flex items-start gap-3 ${depth === 0 ? 'p-3' : 'py-2 pr-3'} cursor-pointer hover:bg-muted/50`}
                style={depth > 0 ? { paddingLeft: `${0.75 + depth * 1.75}rem` } : undefined}
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={picked.has(r.key)}
                  onChange={() => setPicked((prev) => toggleIn(prev, r.key))}
                />
                <span className="min-w-0">
                  <span className={`block truncate ${depth === 0 ? 'font-medium' : 'text-sm'}`}>
                    <span className="text-xs text-primary mr-1.5">H{r.section.level}</span>{r.section.title || 'Sans titre'}
                  </span>
                  {textPreview(r.section.intro) && (
                    <span className={`block text-xs text-muted-foreground ${depth === 0 ? 'line-clamp-2' : 'line-clamp-1'}`}>{textPreview(r.section.intro)}</span>
                  )}
                </span>
              </label>
            );
          }) : childItems.map((c) => (
            <label key={c.id} className="flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/50">
              <input type="checkbox" className="mt-1" checked={checked.has(c.id)} onChange={() => setChecked((prev) => toggleIn(prev, c.id))} />
              <span className="min-w-0">
                <span className="block font-medium truncate">{c.title || 'Sans titre'}</span>
                {textPreview(c.description) && <span className="block text-xs text-muted-foreground line-clamp-2">{textPreview(c.description)}</span>}
              </span>
            </label>
          ))}
        </div>

        {isSplit && contents.length > 0 && (
          <div className="space-y-2" data-help-zone="item-parts-pick:contenus">
            <p className="text-sm font-medium">Contenus</p>
            <p className="text-xs text-muted-foreground">{pageHint('item-parts-pick', 'contentsSplit')}</p>
            <div className="max-h-[200px] overflow-y-auto border rounded-md divide-y">
              {contents.map((c) => (
                <div key={c.id} className="flex items-center gap-3 p-2">
                  <span className="min-w-0 flex-1 text-sm truncate">
                    <span className="text-muted-foreground">{itemContentKindDef(c.kind)?.singular ?? c.kind} · </span>
                    {c.name || c.url || c.value || 'Sans nom'}
                  </span>
                  <select
                    className="text-sm border rounded-md px-2 py-1 bg-background max-w-[45%]"
                    value={effectiveTarget(c.id)}
                    onChange={(e) => setTargets((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  >
                    <option value="">Reste sur l'élément</option>
                    <option value={NEW_ITEM_TARGET}>Nouveau sous-élément</option>
                    {destinations.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="bordered" onClick={onClose}>Annuler</Button>
          <HelpHint text={pageHint('item-parts-pick', isSplit ? 'confirmSplit' : 'confirmAbsorb')}>
            <Button
              onClick={isSplit ? confirmSplit : () => onConfirm(childItems.filter((c) => checked.has(c.id)).map((c) => c.id))}
              disabled={count === 0 || !!isPending}
            >
              {confirmLabel}
            </Button>
          </HelpHint>
        </div>
      </div>
    </Modal>
  );
}
