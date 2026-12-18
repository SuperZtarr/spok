/*
 * Vue « Vue d'ensemble » d'un espace (viewMode 'spaceDashboard', 2026-12-18) : synthèse en cartes — chiffres clés,
 * à traiter (retards puis P1/P2), répartitions (statut, type, assigné), avancement des projets, activité récente,
 * prochains rendez-vous. Lecture seule : un clic sur un élément ouvre sa fiche (onEdit), aucun glisser ni menu ⋮.
 * Props : items = éléments déjà filtrés par SpacePage (barre d'espace) ; referentiels = statuts et libellés de types
 * de la communauté ; spaceName / viewContainerRef pour l'export ; onStartTour / pulseHelp pour le « ? ».
 * Calculs : lib/spaceDashboard.ts uniquement (ne rien recalculer ici). Couleurs : teinte du type (getTypeHex), du
 * statut (getStatusHex), de la priorité (PRIORITIES) — jamais une classe de couleur recopiée (spok-dev § 1 ter).
 * Textes d'aide : help/spaceDashboard.help.ts ; zones du mode Aide data-help-zone="spaceDashboard:<clé>".
 * Suivi des tâches (2026-12-18) en tête du Pilotage : à faire maintenant, en cours, à valider, bloquées, prêtes,
 * semaine à venir, charge par personne (computeTaskTracking) ; couleurs de la charge = statut de chaque catégorie.
 * « Mes tâches » (ViewToggle) restreint TOUT le tableau de bord aux éléments assignés à l'utilisateur connecté.
 * Deux sections sur une seule page (décision Thomas 2026-12-18, pas d'onglets) : « Pilotage » (ci-dessus) puis « Contenu »
 * (ContentSection : composition, complétude, fraîcheur, auteurs, tags, structure, isolés, discussions, questions,
 * sous-espaces — calculs computeSpaceContent). Sous-espaces : liste des espaces de la communauté (même requête que
 * SpaceOverviewPage, queryKey ['spaces', communityId]), props spaceId / communityId.
 * À ne pas confondre avec MyDashboardView (tableau de bord personnel, toutes communautés, page /dashboard).
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, ChevronRight, CircleDot, FolderOpen, Layers, UserCheck } from 'lucide-react';
import { DEFAULT_STATUSES, PRIORITY_LEVELS, statusIdsIn, type Item, type SpaceReferentiels, type StatusCategory } from '@spok/shared';
import {
  computeSpaceContent, computeSpaceDashboard, computeTaskTracking, DASHBOARD_ACTIVITY_WEEKS, DASHBOARD_LIST_SIZE,
  DASHBOARD_SOON_DAYS, type DashboardCount, type DashboardItem, type NowReason,
} from '../../lib/spaceDashboard';
import { useAuthStore } from '../../stores/auth';
import { ViewToggle } from '../ui/ViewToggle';
import { help as spaceDashboardHelp } from './help/spaceDashboard.help';
import { spacesApi } from '../../lib/api';
import { TagBadge } from '../ui/TagBadge';
import { NO_ASSIGNEE } from '../../lib/itemHighlight';
import { getPriorityConfig, getStatusHex, getTypeHex, getTypeIcon, getTypeLabel, getTypeTextColor } from '../../constants/ui';
import { SpaceExportButton } from '../SpaceExportButton';
import { ViewHelpButton } from '../ViewHelpButton';
import { EmptyHelp } from '../../help/EmptyHelp';

interface PortalGroup { spaceId: string; spaceName: string; items: Item[] }

interface DashboardViewProps {
  items: Item[];
  portalGroups?: PortalGroup[];
  onEdit: (id: string) => void;
  referentiels?: SpaceReferentiels;
  /** Espace et communauté : sous-espaces de la section Contenu */
  spaceId?: string;
  communityId?: string | null;
  spaceName?: string;
  viewContainerRef?: React.RefObject<HTMLDivElement>;
  onStartTour?: () => void;
  pulseHelp?: boolean;
}

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
function shortDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : dateFmt.format(d);
}

/** Carte : largeur fixe (30rem), double si `wide` ; les cartes se rangent à gauche et passent à la ligne (demande
 *  Thomas 2026-12-18 : pas d'étirement sur grand écran). max-w-full : jamais plus large que la vue. */
function Card({ title, children, wide, ...zone }: { 'data-help-zone': string; title: string; children: ReactNode; wide?: boolean }) {
  return (
    <section {...zone} className={`rounded-lg border border-border bg-card p-4 flex flex-col gap-3 min-w-0 max-w-full ${wide ? 'w-full xl:w-[61rem]' : 'w-full md:w-[30rem]'}`}>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Layers; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5">
      <Icon className="w-4 h-4 text-muted-foreground flex-shrink-0" />
      <span className="text-lg font-semibold leading-none tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground whitespace-nowrap">{label}</span>
    </div>
  );
}

function ItemRow({ item, meta, onEdit, referentiels }: { item: Item; meta?: ReactNode; onEdit: (id: string) => void; referentiels?: SpaceReferentiels }) {
  const Icon = getTypeIcon(item.type);
  return (
    <li>
      <button
        type="button"
        onClick={() => onEdit(item.id)}
        className="w-full flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent transition-colors"
      >
        <Icon className={`w-4 h-4 flex-shrink-0 ${getTypeTextColor(item.type, referentiels?.typeLabels)}`} />
        <span className="flex-1 min-w-0 truncate">{item.title}</span>
        {meta && <span className="text-xs text-muted-foreground flex-shrink-0">{meta}</span>}
      </button>
    </li>
  );
}

function ItemList({ items, empty, meta, onEdit, referentiels }: {
  items: Item[]; empty: string; meta: (i: Item) => ReactNode; onEdit: (id: string) => void; referentiels?: SpaceReferentiels;
}) {
  if (items.length === 0) return <p className="text-xs text-muted-foreground px-2">{empty}</p>;
  return (
    <ul className="flex flex-col">
      {items.map((i) => <ItemRow key={i.id} item={i} meta={meta(i)} onEdit={onEdit} referentiels={referentiels} />)}
    </ul>
  );
}

function PriorityMeta({ item, noDate }: { item: Item; noDate?: boolean }) {
  const p = getPriorityConfig(item.priority);
  const due = noDate ? null : shortDate(item.dueDate);
  return (
    <>
      {p && <span className={`font-bold ${p.textColor}`}>{p.shortLabel}</span>}
      {due && <span className="ml-2">{due}</span>}
    </>
  );
}

function Bars({ title, rows, total, colorOf, labelOf }: {
  title: string; rows: DashboardCount[]; total: number; colorOf: (key: string) => string; labelOf: (row: DashboardCount) => string;
}) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</h4>
      {rows.length === 0 && <p className="text-xs text-muted-foreground">Aucun élément</p>}
      {rows.map((row) => (
        <div key={row.key} className="flex items-center gap-2 text-xs min-w-0">
          <span className="w-28 truncate flex-shrink-0" title={labelOf(row)}>{labelOf(row)}</span>
          <div className="flex-1 h-2 rounded bg-accent overflow-hidden">
            <div className="h-full rounded" style={{ width: `${total ? (row.count / total) * 100 : 0}%`, backgroundColor: colorOf(row.key) }} />
          </div>
          <span className="w-8 text-right tabular-nums text-muted-foreground">{row.count}</span>
        </div>
      ))}
    </div>
  );
}

export function DashboardView({ items, portalGroups, onEdit, referentiels, spaceId, communityId, spaceName, viewContainerRef, onStartTour, pulseHelp }: DashboardViewProps) {
  const userId = useAuthStore((s) => s.user?.id);
  // « Mes tâches » : tout le tableau de bord restreint aux éléments assignés à l'utilisateur connecté
  const [mineOnly, setMineOnly] = useState(false);
  const allItems = useMemo(() => {
    const merged = portalGroups?.length ? [...items, ...portalGroups.flatMap((g) => g.items)] : items;
    return mineOnly && userId ? merged.filter((i) => i.assignedToId === userId) : merged;
  }, [items, portalGroups, mineOnly, userId]);
  const statuses = referentiels?.statuses;
  const data = useMemo(() => computeSpaceDashboard(allItems, statuses), [allItems, statuses]);
  const tasks = useMemo(() => computeTaskTracking(allItems as DashboardItem[], statuses), [allItems, statuses]);

  const statusLabel = (id: string) =>
    (statuses ?? DEFAULT_STATUSES).find((s) => s.id === id)?.label ?? DEFAULT_STATUSES.find((s) => s.id === id)?.label ?? id;
  const categoryHex = (category: StatusCategory) => getStatusHex(statusIdsIn([category], statuses)[0], statuses);
  const doneHex = categoryHex('done');
  const openTotal = data.byAssignee.reduce((sum, r) => sum + r.count, 0);
  const maxLoad = Math.max(1, ...tasks.workload.map((w) => w.active + w.todo + w.late));
  // Tranches de la barre de charge : clés des champs de tasks.workload (pas des statuts) — déclarées à part pour que le
  // garde typeRegistry.guard ne les prenne pas pour une liste de statuts écrits en dur
  const lateLoad = { key: 'late' as const, label: 'En retard', color: categoryHex('late') };
  const activeLoad = { key: 'active' as const, label: 'En cours', color: categoryHex('active') };
  const todoLoad = { key: 'todo' as const, label: 'À faire', color: categoryHex('open') };
  const loadParts = [lateLoad, activeLoad, todoLoad];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div id="view-header" data-devzone="contenu-barre-vue" className="flex items-center gap-1 px-2 py-1 border-b border-border bg-background flex-shrink-0">
        {userId && (
          <ViewToggle
            checked={mineOnly}
            onChange={setMineOnly}
            label="Mes tâches"
            icon={UserCheck}
            hint={spaceDashboardHelp.hints?.['mes-taches']}
            data-tour="spaceDashboard-mine"
          />
        )}
        <div className="flex-1" />
        <ViewHelpButton viewMode="spaceDashboard" onStartTour={onStartTour} pulse={pulseHelp} />
        {spaceName && viewContainerRef && (
          <SpaceExportButton items={items} spaceName={spaceName} viewMode="spaceDashboard" viewContainerRef={viewContainerRef} />
        )}
      </div>
      {allItems.length === 0 ? (
        <EmptyHelp mode="spaceDashboard" title={mineOnly ? 'Aucun élément ne vous est assigné' : 'Aucun élément'} banner />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="flex flex-wrap items-start gap-4">
            {/* Titre « Pilotage » et chiffres clés sur la même ligne (demande Thomas 2026-12-18) */}
            <div className="w-full flex flex-wrap items-center gap-x-6 gap-y-3">
              <h2 className="text-base font-semibold text-foreground">Pilotage</h2>
              <div data-help-zone="spaceDashboard:chiffres" className="flex flex-wrap gap-2">
                <Stat icon={Layers} label="Éléments" value={data.total} />
                <Stat icon={CircleDot} label="Ouverts" value={data.open} />
                <Stat icon={CheckCircle2} label="Terminés" value={data.done} />
                <Stat icon={AlertTriangle} label="En retard" value={data.overdue} />
                <Stat icon={CalendarClock} label={`Échéance sous ${DASHBOARD_SOON_DAYS} jours`} value={data.dueSoon} />
              </div>
            </div>

            <Card data-help-zone="spaceDashboard:maintenant" title="À faire maintenant">
              <ItemList
                items={tasks.now.map((x) => x.item)}
                empty="Rien d'urgent : aucune tâche en retard, à échéance proche ni en P1 / P2."
                meta={(i) => <ReasonMeta reason={tasks.now.find((x) => x.item.id === i.id)!.reason} />}
                onEdit={onEdit}
                referentiels={referentiels}
              />
              {tasks.unassignedNow.length > 0 && (
                <p className="text-xs text-muted-foreground px-2">
                  Dont {tasks.unassignedNow.length} sans assigné : personne ne s'en occupe.
                </p>
              )}
            </Card>

            <Card data-help-zone="spaceDashboard:en-cours" title={`En cours (${tasks.inProgress.length})`}>
              <ItemList
                items={tasks.inProgress.map((x) => x.item)}
                empty="Aucune tâche en cours."
                meta={(i) => {
                  const x = tasks.inProgress.find((p) => p.item.id === i.id)!;
                  return x.stalled
                    ? <span className="font-semibold text-foreground">au point mort · {x.idleDays} j</span>
                    : x.idleDays === 0 ? "modifiée aujourd'hui" : `modifiée il y a ${x.idleDays} j`;
                }}
                onEdit={onEdit}
                referentiels={referentiels}
              />
            </Card>

            <Card data-help-zone="spaceDashboard:a-valider" title={`À valider (${tasks.toValidate.length})`}>
              <ItemList items={tasks.toValidate.slice(0, DASHBOARD_LIST_SIZE)} empty="Rien à valider." meta={(i) => shortDate(i.updatedAt)} onEdit={onEdit} referentiels={referentiels} />
            </Card>

            <Card data-help-zone="spaceDashboard:bloquees" title={`Bloquées (${tasks.blocked.length})`}>
              <ItemList
                items={tasks.blocked.slice(0, DASHBOARD_LIST_SIZE).map((b) => b.item)}
                empty="Aucune tâche bloquée."
                meta={(i) => {
                  const b = tasks.blocked.find((x) => x.item.id === i.id)!;
                  return <span className="truncate max-w-[12rem] inline-block align-bottom">par {b.blockers.map((x) => x.title).join(', ')}</span>;
                }}
                onEdit={onEdit}
                referentiels={referentiels}
              />
            </Card>

            <Card data-help-zone="spaceDashboard:pretes" title="Prêtes à démarrer">
              <ItemList items={tasks.ready} empty="Aucune autre tâche à démarrer." meta={(i) => <PriorityMeta item={i} />} onEdit={onEdit} referentiels={referentiels} />
            </Card>

            <Card data-help-zone="spaceDashboard:semaine" title="Semaine à venir">
              {tasks.week.every((d) => d.items.length === 0) ? (
                <p className="text-xs text-muted-foreground px-2">Aucune échéance dans les {DASHBOARD_SOON_DAYS} prochains jours.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {tasks.week.filter((d) => d.items.length > 0).map(({ date, items: dayItems }) => (
                    <li key={date.toISOString()} className="flex flex-col">
                      <span className="text-xs font-medium text-muted-foreground px-2">{capitalize(dayFmt.format(date))} · {dayItems.length}</span>
                      <ItemList items={dayItems} empty="" meta={(i) => <PriorityMeta item={i} noDate />} onEdit={onEdit} referentiels={referentiels} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card data-help-zone="spaceDashboard:charge" title="Charge par personne" wide>
              <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground px-2">
                {loadParts.map((p) => (
                  <span key={p.key} className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ backgroundColor: p.color }} />{p.label}</span>
                ))}
              </div>
              {tasks.workload.length === 0 ? (
                <p className="text-xs text-muted-foreground px-2">Aucune tâche ouverte.</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {tasks.workload.map((w) => (
                    <li key={w.key} className="flex items-center gap-2 text-xs min-w-0">
                      <span className="w-36 truncate flex-shrink-0">{w.key === NO_ASSIGNEE ? 'Non assigné' : w.label ?? w.key}</span>
                      <div className="flex-1 h-2.5 flex rounded overflow-hidden bg-accent" title={loadParts.map((p) => `${p.label} : ${w[p.key]}`).join(' · ')}>
                        {loadParts.map((p) => (
                          <div key={p.key} className="h-full" style={{ width: `${(w[p.key] / maxLoad) * 100}%`, backgroundColor: p.color }} />
                        ))}
                      </div>
                      <span className="w-24 text-right tabular-nums text-muted-foreground">{loadParts.map((p) => w[p.key]).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card data-help-zone="spaceDashboard:projets" title="Avancement des projets">
              {data.projects.length === 0 ? (
                <p className="text-xs text-muted-foreground px-2">Aucun projet dans l'espace.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {data.projects.map(({ item, done, total }) => {
                    const pct = total ? Math.round((done / total) * 100) : 0;
                    return (
                      <li key={item.id}>
                        <button type="button" onClick={() => onEdit(item.id)} className="w-full flex flex-col gap-1 rounded px-2 py-1.5 text-left hover:bg-accent transition-colors">
                          <span className="flex items-center gap-2 text-sm min-w-0">
                            <span className="flex-1 truncate">{item.title}</span>
                            <span className="text-xs text-muted-foreground tabular-nums flex-shrink-0">
                              {total ? `${done} / ${total} · ${pct} %` : 'Aucun élément enfant'}
                            </span>
                          </span>
                          <span className="h-1.5 rounded bg-accent overflow-hidden">
                            <span className="block h-full rounded" style={{ width: `${pct}%`, backgroundColor: doneHex }} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card data-help-zone="spaceDashboard:rendez-vous" title="Prochains rendez-vous">
              <ItemList
                items={data.upcoming}
                empty="Aucune réunion ni période à venir."
                meta={(i) => shortDate(i.startDate ?? i.dueDate)}
                onEdit={onEdit}
                referentiels={referentiels}
              />
            </Card>

            <Card data-help-zone="spaceDashboard:repartitions" title="Répartitions" wide>
              <div className="grid gap-6 grid-cols-1 md:grid-cols-3">
                <Bars title="Par statut" rows={data.byStatus} total={data.total} colorOf={(k) => getStatusHex(k, statuses)} labelOf={(r) => statusLabel(r.key)} />
                <Bars title="Par type" rows={data.byType} total={data.total} colorOf={(k) => getTypeHex(k, referentiels?.typeLabels)} labelOf={(r) => getTypeLabel(r.key, referentiels?.typeLabels)} />
                <Bars
                  title="Ouverts par assigné"
                  rows={data.byAssignee}
                  total={openTotal}
                  colorOf={() => 'hsl(var(--muted-foreground))'}
                  labelOf={(r) => (r.key === NO_ASSIGNEE ? 'Non assigné' : r.label ?? r.key)}
                />
              </div>
            </Card>

            <Card data-help-zone="spaceDashboard:activite" title="Activité récente" wide>
              <ItemList items={data.recent} empty="Aucune activité." meta={(i) => shortDate(i.updatedAt)} onEdit={onEdit} referentiels={referentiels} />
            </Card>

            <SectionTitle>Contenu</SectionTitle>
            <ContentSection items={allItems as DashboardItem[]} onEdit={onEdit} referentiels={referentiels} spaceId={spaceId} communityId={communityId} />
          </div>
        </div>
      )}
    </div>
  );
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Raison du rang d'une tâche dans « À faire maintenant » */
function ReasonMeta({ reason }: { reason: NowReason }) {
  switch (reason.kind) {
    case 'overdue':
      return <span className="font-semibold text-foreground">{reason.days ? `en retard de ${reason.days} j` : 'en retard'}</span>;
    case 'today':
      return <span className="font-semibold text-foreground">aujourd'hui</span>;
    case 'p1':
    case 'p2': {
      const p = getPriorityConfig(reason.kind === 'p1' ? PRIORITY_LEVELS.URGENT : PRIORITY_LEVELS.HIGH);
      return <span className={`font-bold ${p?.textColor ?? ''}`}>{p?.shortLabel}</span>;
    }
    case 'week':
      return <>{weekdayFmt.format(new Date(reason.due))}</>;
  }
}

// ---------------------------------------------------------------------------
// Section Contenu (supervision du contenu)
// ---------------------------------------------------------------------------

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="w-full text-base font-semibold text-foreground mt-2 first:mt-0">{children}</h2>;
}

/** Compteur dépliable : un clic montre les éléments concernés (DASHBOARD_LIST_SIZE au plus) */
function ExpandableCount({ label, items, onEdit, referentiels, meta }: {
  label: string; items: DashboardItem[]; onEdit: (id: string) => void; referentiels?: SpaceReferentiels; meta?: (i: Item) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        type="button"
        disabled={items.length === 0}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent disabled:hover:bg-transparent disabled:text-muted-foreground transition-colors"
      >
        <Chevron className={`w-3.5 h-3.5 flex-shrink-0 ${items.length === 0 ? 'invisible' : 'text-muted-foreground'}`} />
        <span className="flex-1 truncate">{label}</span>
        <span className="tabular-nums font-semibold">{items.length}</span>
      </button>
      {open && (
        <div className="pl-5">
          <ItemList items={items.slice(0, DASHBOARD_LIST_SIZE)} empty="" meta={meta ?? (() => null)} onEdit={onEdit} referentiels={referentiels} />
          {items.length > DASHBOARD_LIST_SIZE && (
            <p className="text-xs text-muted-foreground px-2">… et {items.length - DASHBOARD_LIST_SIZE} autres</p>
          )}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-2 text-sm">
      <span className="text-muted-foreground truncate">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

const weekFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

function ContentSection({ items, onEdit, referentiels, spaceId, communityId }: {
  items: DashboardItem[]; onEdit: (id: string) => void; referentiels?: SpaceReferentiels; spaceId?: string; communityId?: string | null;
}) {
  const statuses = referentiels?.statuses;
  const c = useMemo(() => computeSpaceContent(items, statuses), [items, statuses]);

  const { data: communitySpaces } = useQuery({
    queryKey: ['spaces', communityId],
    queryFn: () => spacesApi.list(communityId!),
    enabled: !!communityId,
  });
  const childSpaces = useMemo(
    () => (communitySpaces ?? []).filter((s) => s.parentId === spaceId).sort((a, b) => (b.itemCount ?? 0) - (a.itemCount ?? 0)),
    [communitySpaces, spaceId],
  );

  const maxContent = Math.max(1, ...c.contentKinds.map((k) => k.count));
  const maxWeek = Math.max(1, ...c.activity.map((w) => Math.max(w.created, w.updated)));
  const pct = (n: number) => (items.length ? Math.round((n / items.length) * 100) : 0);
  const updatedMeta = (i: Item) => shortDate(i.updatedAt);

  return (
    <>
      <Card data-help-zone="spaceDashboard:composition" title="Composition">
        <MiniStat label="Éléments avec au moins un contenu" value={`${c.withContent} · ${pct(c.withContent)} %`} />
        {c.contentKinds.length === 0 && <p className="text-xs text-muted-foreground px-2">Aucun contenu posé.</p>}
        {c.contentKinds.length > 0 && <Bars
          title="Contenus par sorte"
          rows={c.contentKinds.map((k) => ({ key: k.kind, label: k.label, count: k.count }))}
          total={maxContent}
          colorOf={() => 'hsl(var(--muted-foreground))'}
          labelOf={(r) => r.label ?? r.key}
        />}
      </Card>

      <Card data-help-zone="spaceDashboard:completude" title="Complétude">
        {c.completeness.map((check) => (
          <ExpandableCount key={check.key} label={check.label} items={check.items} onEdit={onEdit} referentiels={referentiels} />
        ))}
      </Card>

      <Card data-help-zone="spaceDashboard:fraicheur" title="Fraîcheur" wide>
        <div className="grid gap-4 grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="flex flex-col">
            {c.dormant.map((d) => (
              <ExpandableCount key={d.months} label={`Sans modification depuis ${d.months} mois`} items={d.items} onEdit={onEdit} referentiels={referentiels} meta={updatedMeta} />
            ))}
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Activité des {DASHBOARD_ACTIVITY_WEEKS} dernières semaines
            </h4>
            <div className="flex items-end gap-1 h-24" role="img" aria-label="Créations et modifications par semaine">
              {c.activity.map((w) => (
                <div key={w.start.toISOString()} className="flex-1 flex items-end justify-center gap-px h-full" title={`Semaine du ${weekFmt.format(w.start)} : ${w.created} créé(s), ${w.updated} modifié(s)`}>
                  <div className="w-1/2 rounded-t bg-foreground/70" style={{ height: `${(w.created / maxWeek) * 100}%` }} />
                  <div className="w-1/2 rounded-t bg-muted-foreground/40" style={{ height: `${(w.updated / maxWeek) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>{weekFmt.format(c.activity[0].start)}</span>
              <span className="flex gap-3">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-foreground/70" />Créés</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-muted-foreground/40" />Modifiés</span>
              </span>
              <span>Cette semaine</span>
            </div>
          </div>
        </div>
      </Card>

      <Card data-help-zone="spaceDashboard:auteurs" title="Auteurs">
        <Bars
          title="Éléments créés par"
          rows={c.authors.slice(0, DASHBOARD_LIST_SIZE)}
          total={items.length}
          colorOf={() => 'hsl(var(--muted-foreground))'}
          labelOf={(r) => r.label ?? r.key}
        />
      </Card>

      <Card data-help-zone="spaceDashboard:tags" title="Tags">
        {c.tags.length === 0 ? (
          <p className="text-xs text-muted-foreground px-2">Aucun tag posé.</p>
        ) : (
          <>
            <ul className="flex flex-wrap gap-1.5 px-2">
              {c.tags.map(({ tag, count }) => (
                <li key={tag.id} className="flex items-center gap-1">
                  <TagBadge tag={tag} size="sm" />
                  <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                </li>
              ))}
            </ul>
            <div className="px-2">
              <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Utilisés une seule fois ({c.singleUseTags.length})</h4>
              {c.singleUseTags.length === 0 ? (
                <p className="text-xs text-muted-foreground">Aucun.</p>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {c.singleUseTags.map((tag) => <li key={tag.id}><TagBadge tag={tag} size="sm" /></li>)}
                </ul>
              )}
            </div>
          </>
        )}
      </Card>

      <Card data-help-zone="spaceDashboard:structure" title="Structure">
        <MiniStat label="Éléments à la racine" value={c.roots} />
        <MiniStat label="Éléments rangés sous un parent" value={c.nested} />
        <MiniStat label="Profondeur maximale" value={c.maxDepth} />
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mt-1">Les plus gros éléments</h4>
        <ItemList
          items={c.biggest.map((b) => b.item)}
          empty="Aucun élément n'a d'enfant."
          meta={(i) => `${c.biggest.find((b) => b.item.id === i.id)?.children ?? 0} enfant(s)`}
          onEdit={onEdit}
          referentiels={referentiels}
        />
      </Card>

      <Card data-help-zone="spaceDashboard:isoles" title="Éléments isolés">
        <ExpandableCount label="Sans parent, sans enfant, sans relation" items={c.isolated} onEdit={onEdit} referentiels={referentiels} meta={updatedMeta} />
      </Card>

      <Card data-help-zone="spaceDashboard:discussions" title="Discussions">
        <MiniStat label="Contributions dans l'espace" value={c.contributions} />
        <ItemList
          items={c.mostDiscussed}
          empty="Aucune contribution."
          meta={(i) => `${(i as DashboardItem).contributionCount ?? 0}`}
          onEdit={onEdit}
          referentiels={referentiels}
        />
      </Card>

      <Card data-help-zone="spaceDashboard:questions" title="Questions">
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2">Ouvertes</h4>
        <ItemList items={c.openQuestions} empty="Aucune question ouverte." meta={updatedMeta} onEdit={onEdit} referentiels={referentiels} />
        <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mt-1">Décidées récemment</h4>
        <ItemList items={c.decidedQuestions} empty="Aucune question décidée." meta={updatedMeta} onEdit={onEdit} referentiels={referentiels} />
      </Card>

      <Card data-help-zone="spaceDashboard:sous-espaces" title="Sous-espaces">
        {childSpaces.length === 0 ? (
          <p className="text-xs text-muted-foreground px-2">Aucun sous-espace.</p>
        ) : (
          <ul className="flex flex-col">
            {childSpaces.map((s) => (
              <li key={s.id}>
                <Link to={`/spaces/${s.id}`} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-accent transition-colors">
                  <FolderOpen className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                  <span className="flex-1 truncate">{s.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{s.itemCount ?? 0} élément{(s.itemCount ?? 0) > 1 ? 's' : ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
