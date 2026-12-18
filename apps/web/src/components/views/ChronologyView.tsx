/*
 * Vue « Frise » (chronology) : frise chronologique horizontale des éléments datés de l'espace, pour lire l'histoire d'un
 * projet. Vue DISTINCTE du Gantt (TimelineView) — décision Thomas 2026-12-18, évolution cmxls0txg01297jqtbzywll4m ;
 * spec SPOK « Frise chronologique [ChronologyView] » (espace Espaces › Planification).
 * - Placement (point / segment, étages alternés au-dessus et au-dessous de l'axe, graduations) : chronology-utils.ts.
 * - Lecture seule : clic = fiche (onEdit), menu ⋮ habituel (buildItemMenuGroups) ; JAMAIS de glisser pour changer
 *   les dates (rôle du Gantt).
 * - Mode Aperçu (isHighlightMode de SpacePage) : les éléments hors filtre type / statut / recherche sont estompés.
 * - Couleur = type (getTypeHexSet + referentiels) ; élément d'un sous-espace = contour pointillé, espace dans l'infobulle.
 * - Barre de vue : zoom (CHRONOLOGY_ZOOMS), Aujourd'hui, nombre sans date, puis Tout voir / « ? » / Export.
 * Props : items (filtrés par la recherche, tous types), portalGroups (noms des sous-espaces), callbacks du menu d'élément
 * (ItemMenuCallbacks), surbrillance (highlightType / highlightStatus / searchMatchIds), referentiels, canEdit(Item).
 * Aide : help/chronology.help.ts (textes des infobulles de la barre via `hints`).
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { DEFAULT_REFERENTIELS, type Item, type SpaceReferentiels } from '@spok/shared';
import { SpaceExportButton } from '../SpaceExportButton';
import { ViewHelpButton } from '../ViewHelpButton';
import { FitViewButton } from '../ui/FitViewButton';
import { ItemActionMenu } from '../ui/ItemActionMenu';
import { HelpHint } from '../../help/HelpHint';
import { EmptyHelp } from '../../help/EmptyHelp';
import { getTypeHexSet, getTypeLabel } from '../../constants/ui';
import { matchesStatus, matchesType } from '../../lib/itemHighlight';
import { buildItemMenuGroups, canSplitItem, hasChildItems, type ItemMenuCallbacks } from '../../lib/itemMenuGroups';
import { help as chronologyHelp } from './help/chronology.help';
import {
  CHRONOLOGY_ZOOMS, CARD_WIDTH, EDGE_PADDING, chronologyTicks, formatDay, layoutChronology, xOf,
  type ChronologyEntry, type ChronologyZoom,
} from './chronology-utils';

interface PortalGroup { spaceId: string; spaceName: string; items: Item[] }

interface ChronologyViewProps extends ItemMenuCallbacks {
  items: Item[];
  currentSpaceId?: string;
  portalGroups?: PortalGroup[];
  onEdit: (id: string) => void;
  referentiels?: SpaceReferentiels;
  highlightType?: string[];
  highlightStatus?: string[];
  searchMatchIds?: Set<string>;
  canEdit?: boolean;
  canEditItem?: (item: Item) => boolean;
  onStartTour?: () => void;
  pulseHelp?: boolean;
  spaceName?: string;
  viewContainerRef?: React.RefObject<HTMLDivElement>;
}

const DAY_MS = 86_400_000;
const LEVEL_H = 40; // hauteur d'un étage (libellé + trait)
const AXIS_H = 28; // bande de l'axe (graduations)
const MARGIN = 16; // entre l'axe et le premier étage
const ZOOM_BTN = 'h-7 px-2 rounded text-xs font-medium transition-colors';
const ZOOM_ON = 'bg-accent text-foreground font-semibold';
const ZOOM_OFF = 'text-muted-foreground hover:bg-accent hover:text-foreground';
const NEUTRAL_BTN = 'inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors';

export function ChronologyView({
  items, currentSpaceId, portalGroups, onEdit, referentiels, highlightType, highlightStatus, searchMatchIds,
  canEdit = true, canEditItem, onStartTour, pulseHelp, spaceName, viewContainerRef, ...menu
}: ChronologyViewProps) {
  const [zoom, setZoom] = useState<ChronologyZoom>('month');
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<'today' | 'start' | null>('today');
  const today = useMemo(() => Date.now(), []);

  const layout = useMemo(() => layoutChronology(items, zoom, today), [items, zoom, today]);
  const ticks = useMemo(() => chronologyTicks(layout.rangeStart, layout.rangeEnd, zoom), [layout.rangeStart, layout.rangeEnd, zoom]);
  const statuses = referentiels?.statuses ?? DEFAULT_REFERENTIELS.statuses;
  const portalNames = useMemo(() => new Map((portalGroups ?? []).map((g) => [g.spaceId, g.spaceName])), [portalGroups]);

  const aboveH = layout.levelsAbove * LEVEL_H + MARGIN;
  const belowH = layout.levelsBelow * LEVEL_H + MARGIN;
  const axisY = aboveH; // haut de la bande de l'axe
  const height = aboveH + AXIS_H + belowH;
  const todayX = xOf(Math.floor(today / DAY_MS) * DAY_MS, layout.rangeStart, layout.pxPerDay);

  // Défilement demandé (ouverture, zoom, Aujourd'hui, Tout voir), appliqué une fois la frise mesurée
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !pendingScroll.current) return;
    el.scrollLeft = pendingScroll.current === 'today' ? Math.max(0, todayX - el.clientWidth / 2) : 0;
    pendingScroll.current = null;
  }, [layout, todayX]);

  // Changer de zoom garde la date du centre de l'écran au centre
  const centerDate = useRef<number | null>(null);
  const changeZoom = (z: ChronologyZoom) => {
    const el = scrollRef.current;
    if (el) centerDate.current = layout.rangeStart + ((el.scrollLeft + el.clientWidth / 2 - EDGE_PADDING) / layout.pxPerDay) * DAY_MS;
    setZoom(z);
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || centerDate.current === null) return;
    el.scrollLeft = Math.max(0, xOf(centerDate.current, layout.rangeStart, layout.pxPerDay) - el.clientWidth / 2);
    centerDate.current = null;
  }, [layout]);

  const goToday = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ left: Math.max(0, todayX - el.clientWidth / 2), behavior: 'smooth' });
  };

  // Tout voir : le zoom le plus détaillé qui fait tenir toute la frise dans la largeur visible
  const fitAll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const days = (layout.rangeEnd - layout.rangeStart) / DAY_MS;
    const fit = CHRONOLOGY_ZOOMS.find((z) => days * z.pxPerDay + 2 * EDGE_PADDING + CARD_WIDTH <= el.clientWidth)
      ?? CHRONOLOGY_ZOOMS[CHRONOLOGY_ZOOMS.length - 1];
    pendingScroll.current = 'start';
    if (fit.id === zoom) { el.scrollLeft = 0; pendingScroll.current = null; } else setZoom(fit.id);
  };

  const isDimmed = (item: Item) =>
    (highlightType ? !matchesType(highlightType, item.type) : false)
    || (highlightStatus ? !matchesStatus(highlightStatus, item.status) : false)
    || (searchMatchIds ? !searchMatchIds.has(item.id) : false);

  const tooltip = (e: ChronologyEntry) => {
    const { item, span } = e;
    const dates = span.isPoint ? formatDay(span.start) : `${formatDay(span.start)} → ${formatDay(span.end)}`;
    const status = item.status && item.status !== 'undefined' ? statuses.find((s) => s.id === item.status)?.label ?? item.status : null;
    const portal = currentSpaceId && item.spaceId && item.spaceId !== currentSpaceId ? portalNames.get(item.spaceId) : undefined;
    return [item.title, `${getTypeLabel(item.type, referentiels?.typeLabels)} · ${dates}`, status && `Statut : ${status}`, portal && `Espace : ${portal}`]
      .filter(Boolean).join('\n');
  };

  const renderEntry = (e: ChronologyEntry) => {
    const { item } = e;
    const colors = getTypeHexSet(item.type, referentiels?.typeLabels);
    const dim = isDimmed(item);
    const isPortal = !!(currentSpaceId && item.spaceId && item.spaceId !== currentSpaceId);
    const rowTop = e.side === 'above' ? axisY - MARGIN - (e.level + 1) * LEVEL_H : axisY + AXIS_H + MARGIN + e.level * LEVEL_H;
    const barW = Math.max(e.width, 6);
    const labelW = Math.max(e.width, CARD_WIDTH - 8);
    // Trait d'attache vers l'axe, au début de l'élément
    const stemTop = e.side === 'above' ? rowTop + LEVEL_H - 6 : axisY + AXIS_H / 2;
    const stemBottom = e.side === 'above' ? axisY + AXIS_H / 2 : rowTop + 6;
    return (
      <React.Fragment key={item.id}>
        <div className="absolute w-px" style={{ left: e.x, top: stemTop, height: Math.max(0, stemBottom - stemTop), background: colors.border, opacity: dim ? 0.2 : 0.5 }} />
        <div className="absolute w-2.5 h-2.5 rounded-full -translate-x-1/2 -translate-y-1/2 border-2 border-background"
          style={{ left: e.x, top: axisY + AXIS_H / 2, background: colors.border, opacity: dim ? 0.3 : 1 }} />
        <div
          data-tour="chronology-card"
          data-help-zone="chronology:carte"
          className={`group absolute flex ${e.side === 'above' ? 'flex-col' : 'flex-col-reverse'} justify-end gap-0.5 ${dim ? 'opacity-35' : ''}`}
          style={{ left: e.x, top: rowTop, height: LEVEL_H, width: labelW }}
        >
          <div className="flex items-center gap-0.5 min-w-0">
            <button
              type="button"
              onClick={() => onEdit(item.id)}
              title={tooltip(e)}
              className="min-w-0 truncate text-left text-xs font-medium rounded px-1 hover:underline"
              style={{ color: colors.text, background: colors.bg }}
            >
              {item.title}
            </button>
            <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
              <ItemActionMenu
                triggerClassName="p-0.5 rounded hover:bg-accent"
                groups={buildItemMenuGroups(item.id, {
                  ...menu,
                  onEdit,
                  onAbsorbChildren: hasChildItems(item) ? menu.onAbsorbChildren : undefined,
                  onSplitDescription: canSplitItem(item) ? menu.onSplitDescription : undefined,
                }, { item, canEdit: canEditItem ? canEditItem(item) : canEdit })}
              />
            </span>
          </div>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => onEdit(item.id)}
            className={`h-1.5 rounded-full flex-shrink-0 ${isPortal ? 'border border-dashed' : ''}`}
            style={{ width: barW, background: e.width > 0 ? colors.border : 'transparent', borderColor: colors.border }}
          />
        </div>
      </React.Fragment>
    );
  };

  return (
    <div className="flex flex-col h-full">
      <div id="view-header" data-devzone="contenu-barre-vue" data-compact="800" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        <div data-tour="chronology-zoom" role="group" aria-label="Zoom" className="flex items-center gap-0.5">
          {CHRONOLOGY_ZOOMS.map((z) => (
            <HelpHint key={z.id} text={chronologyHelp.hints?.zoom} className="inline-flex">
              <button type="button" aria-pressed={zoom === z.id} onClick={() => changeZoom(z.id)} className={`${ZOOM_BTN} ${zoom === z.id ? ZOOM_ON : ZOOM_OFF}`}>
                {z.label}
              </button>
            </HelpHint>
          ))}
        </div>
        <div className="h-4 w-px bg-border mx-1" />
        <HelpHint text={chronologyHelp.hints?.aujourdhui} className="inline-flex">
          <button type="button" data-tour="chronology-today" aria-label="Aujourd'hui" onClick={goToday} className={NEUTRAL_BTN}>
            <CalendarDays className="w-3.5 h-3.5" />
            <span className="vh-label">Aujourd'hui</span>
          </button>
        </HelpHint>
        {layout.undated.length > 0 && (
          <HelpHint text={chronologyHelp.hints?.['sans-date']} className="inline-flex">
            <span data-tour="chronology-undated" className="vh-info text-xs text-muted-foreground px-1">
              {layout.undated.length} sans date
            </span>
          </HelpHint>
        )}
        <div className="flex-1" />
        <FitViewButton onClick={fitAll} hint={chronologyHelp.hints?.['tout-voir']} data-tour="chronology-fit" disabled={layout.entries.length === 0} />
        <ViewHelpButton viewMode="chronology" onStartTour={onStartTour} pulse={pulseHelp} />
        {spaceName && viewContainerRef && (
          <SpaceExportButton items={items} spaceName={spaceName} viewMode="chronology" viewContainerRef={viewContainerRef} />
        )}
      </div>

      {layout.entries.length === 0 ? (
        <EmptyHelp mode="chronology" title="Aucun élément daté" banner />
      ) : (
        <div ref={scrollRef} data-help-zone="chronology:frise" className="flex-1 min-h-0 overflow-auto">
          <div className="relative" style={{ width: layout.width, height, minHeight: '100%' }}>
            {/* Axe : bande, graduations, repère d'aujourd'hui */}
            <div data-help-zone="chronology:axe" className="absolute left-0 right-0 border-y border-border bg-muted/40" style={{ top: axisY, height: AXIS_H }}>
              {ticks.map((t) => {
                const x = xOf(t.t, layout.rangeStart, layout.pxPerDay);
                return (
                  <div key={t.t} className="absolute top-0 h-full" style={{ left: x }}>
                    <div className={`absolute top-0 w-px ${t.major ? 'h-full bg-foreground/40' : 'h-2 bg-border'}`} />
                    <span className={`absolute top-1/2 -translate-y-1/2 left-1 whitespace-nowrap text-[10px] ${t.major ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                      {t.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="absolute w-0.5 bg-primary/70 pointer-events-none" style={{ left: todayX, top: 0, height }} aria-hidden />
            <span className="absolute text-[10px] font-semibold text-primary bg-background px-1 rounded -translate-x-1/2" style={{ left: todayX, top: 2 }}>
              Aujourd'hui
            </span>
            {layout.entries.map(renderEntry)}
          </div>
        </div>
      )}
    </div>
  );
}
