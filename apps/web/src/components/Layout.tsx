/*
 * Layout principal connecté : header (row 1 : séances live en cours (LiveSessionsButton), notifications, mode admin/dev compact, déconnexion,
 * "Retourner à", vignette profil, boutons d'option du mode d'interface Forum/Projet/Loisirs/Documentation/Exploration/Tous à côté du
 * titre ; row 2 : GlobalNavBar) + zone de contenu. Seul appelant de interfaceMode.applyContextMode.
 * Zone fragile (cf. CLAUDE.md) : pas d'overflow-hidden sur le header (clippe les dropdowns absolus).
 * Row 1 : le bloc titre est flex-1 min-w-0 (tronque) et le bloc droit flex-shrink-0 — jamais
 * l'inverse, sinon l'avatar sort de l'écran sur mobile (2026-10-10).
 * Sidebar : chaque communauté affiche sa visibilité et le statut non membre via CommunityBadge. Liens d'espace par
 * spaceHref (lib/spaceDefaultView.ts) : ?view= = vue de l'espace, sinon celle du contexte de sa communauté (2026-10-24).
 * Monte DevZoneInspector (zones de dev), HelpModeOverlay (mode Aide, qui réutilise les mêmes data-devzone) et
 * TouchHelpCard (première visite sur écran tactile, hors fenêtre de bienvenue), NewFeatureOverlay (zone allumée d'une nouveauté).
 * Actions d'espace dans la sidebar (2026-10-16) : au survol d'une ligne d'espace, « + » (nouveau sous-espace) et
 * menu ⋯ (ItemActionMenu : nouveau sous-espace, paramètres, déplacer, supprimer) ; « + » (nouvel espace) sur
 * l'en-tête de communauté, global et immersif. Droits et modales centralisés dans Layout (SidebarSpaceActionsContext) :
 * les modales sont rendues HORS de l'<aside> (Modal n'a pas de portail, la sidebar a un transform).
 * Indicateur process (icône après le nom d'un espace) : retiré le 2026-11-27, Process étant un type d'élément.
 * Grille de navigation mobile : sections hors catégories de vues d'espace (SPACE_VIEW_SECTION_IDS partagé, 2026-11-13).
 * Référentiels (2026-11-13) : icônes via getNavIcon (constants/viewIcons, plus de NAV_ICONS local) ; boutons de mode
 * dérivés de MODE_REGISTRY (@spok/shared), infobulles générées (lib/modeTexts).
 * Titre de l'onglet (2026-11-04) : élément ouvert (useOpenItemStore, jamais l'adresse : ?item= n'y reste pas) = icône de
 * son type (TYPE_EMOJI), titre de l'élément, espace, communauté ; l'icône précède le préfixe [DEV].
 * Administration (2026-11-19) : bouton Mode admin/dev visible aussi en responsive ; le menu Administration n'est plus
 * dans le pied de sidebar mais dans la ligne admin du header (GlobalNavBar) — sur mobile, grille de navigation.
 * Favoris et Récents (2026-11-25) : transverses, jamais filtrés par la communauté courante — un seul bloc
 * (favoritesAndRecents) rendu en mode global et en mode communauté immersif.
 * Accueil (2026-11-18) : titre « SPOK — » + menuLabel('home') ; l'ancien store dashboardTab (liste recopiée, code mort) est supprimé.
 * Groupes de communautés (2026-11-27) : en mode global, CommunityGroupSelector au-dessus des communautés et liste filtrée
 * par le groupe actif (filteredCommunityGroups). Le mode immersif et currentCommunityGroup lisent la liste complète :
 * la communauté où l'on est reste trouvée même hors du groupe affiché.
 * Espaces de séance (2026-12-05, remplace l'orange de la seule séance active du 2026-12-04) : dans l'arbre
 * (SpaceTreeItem), chaque espace de séance prend la couleur et le signe de l'état de sa séance — en préparation (bleu ○),
 * en direct (orange ●), terminée (gris ✓) — source LIVE_STATUS_STYLE (components/live/liveStyles.ts). État lu dans
 * liveSessionStatus de GET /spaces ; la séance active du navigateur (useActiveLiveSessionStore) l'emporte pour son
 * espace. Fraîcheur par invalidation de ['sidebar-spaces'] aux changements d'état (useLiveSession, création, suite) —
 * jamais de polling.
 * Élément glissé sur un espace de la sidebar (2026-12-09) : confirmation CrossSpaceDropDialog — Déplacer (par défaut)
 * ou Dupliquer, toujours avec la descendance (les enfants ne sont pas connus ici).
 */
import { useState, useEffect, useMemo, useCallback, useRef, createContext, useContext } from 'react';
import logoUrl from '../assets/logo.png';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  FolderKanban, User, Menu, X, ChevronRight, ChevronLeft, ChevronDown, Settings, Building2,
  HelpCircle, Clock, Star, Plus, ArrowLeft,
  LogOut, RotateCcw, FolderInput, Trash2, ArrowUp, ArrowDown,
} from 'lucide-react';
import { ItemActionMenu, type ItemActionGroup } from './ui/ItemActionMenu';
import { TYPE_EMOJI } from '../constants/ui';
import { CreateSpaceModal } from './CreateSpaceModal';
import { MoveSpaceModal, type MovableSpace } from './MoveSpaceModal';
import { CrossSpaceDropDialog, type CrossSpaceDrop, type CrossSpaceDropMode } from './CrossSpaceDropDialog';
import { SpaceDeleteConfirmModal } from './SpaceDeleteConfirmModal';
import { useDeleteSpace, useReorderSpaces } from '../hooks/useSpaces';
import { siblingOrder, shiftInOrder } from '../lib/spaceReorder';
import { useAuthStore } from '../stores/auth';
import { useCommunityContexts } from '../hooks/useCommunityContexts';
import { spaceHref, contextDefaultView } from '../lib/spaceDefaultView';
import { useThemeStore } from '../stores/theme';
import { useHelpAnnouncementsStore } from '../stores/helpAnnouncements';
import { useSpaceStore } from '../stores/space';
import { spacesApi, communitiesApi, authApi, itemsApi } from '../lib/api';
import { resolveMenuRoute } from '../lib/searchScope';

import { useAdminMode, AdminModeToggle, DevModeToggle } from './DevDbStatus';
import { RoleGuard } from './RoleGuard';
import { useOnboarding } from '../hooks/useOnboarding';
import { WelcomeModal } from './WelcomeModal';
import { UserProfileModal } from './UserProfileModal';
import { DevZoneInspector } from './DevZoneInspector';
import { HelpModeOverlay } from '../help/HelpModeOverlay';
import { TouchHelpCard } from '../help/TouchHelpCard';
import { NewFeatureOverlay } from '../help/NewFeatureOverlay';
import { NotificationBell } from './NotificationBell';
import { LiveSessionsButton } from './live/LiveSessionsButton';
import { useActiveLiveSessionStore } from '../stores/activeLiveSession';
import { LIVE_STATUS_STYLE } from './live/liveStyles';
import { GlobalNavBar } from './GlobalNavBar';
import { CommunityBadge, isNonMemberRole } from './CommunityBadge';
import { useViewModeStore, VIEW_MODES } from '../stores/viewMode';
import { useOpenItemStore } from '../stores/openItem';
import { getViewIcon, getNavIcon } from '../constants/viewIcons';
import { ACTION_COLOR } from '../constants/actionColors';
import { useMenuItems } from '../hooks/useMenuItems';
import { useInterfaceModeStore, MODE_GLOBAL_EXCLUDED, INTERFACE_MODE_LABELS, modeForContext, type InterfaceMode } from '../stores/interfaceMode';
import { SPACE_VIEW_SECTION_IDS, MODE_REGISTRY, menuLabel, type SpaceWithRole } from '@spok/shared';
import { modeHint } from '../lib/modeTexts';
import { CommunityGroupSelector } from './CommunityGroupSelector';
import { useCommunityGroups } from '../hooks/useCommunityGroups';
import { useCommunityGroupFilterStore } from '../stores/communityGroupFilter';
import { filterCommunitiesByGroup } from '../lib/communityGroupFilter';

/** Boutons d'option du mode d'interface (header) : dérivés du registre des modes (MODE_REGISTRY, @spok/shared,
 *  2026-11-13), infobulle générée (description + favoris, lib/modeTexts). Jamais de liste de modes ici. */
const INTERFACE_MODES: { value: InterfaceMode; label: string; hint: string }[] = MODE_REGISTRY.map((m) => ({
  value: m.id as InterfaceMode,
  label: m.label,
  hint: modeHint(m.id),
}));


/** Icône d'un espace : son image, sinon l'icône de sa vue d'ouverture — vue propre, sinon celle du contexte de sa
 *  communauté (resolveSpaceDefaultView, même règle que SpaceCard, 2026-10-29) ; dossier si rien n'en décide. */
function SpaceIcon({ avatarUrl, defaultView, communityId }: { avatarUrl?: string | null; defaultView?: string | null; communityId?: string | null }) {
  const communityContexts = useCommunityContexts();
  if (avatarUrl) return <img src={avatarUrl} alt="" className="w-4 h-4 rounded-full object-cover flex-shrink-0" />;
  const context = communityId ? communityContexts.get(communityId) : null;
  const view = defaultView || (context ? contextDefaultView(context) : null);
  const mode = view ? VIEW_MODES.find(v => v.value === view) : null;
  const Icon = mode ? getViewIcon(mode.icon) : FolderKanban;
  return <Icon className="w-4 h-4 flex-shrink-0" />;
}

interface SpaceTreeNode extends SpaceWithRole {
  children: SpaceTreeNode[];
}

function buildSpaceTree(spaces: SpaceWithRole[]): SpaceTreeNode[] {
  const map = new Map<string, SpaceTreeNode>();
  const roots: SpaceTreeNode[] = [];

  spaces.forEach(s => map.set(s.id, { ...s, children: [] }));
  spaces.forEach(s => {
    if (s.parentId && map.has(s.parentId)) {
      map.get(s.parentId)!.children.push(map.get(s.id)!);
    } else {
      roots.push(map.get(s.id)!);
    }
  });

  return roots;
}

/** Collect all descendant IDs of a tree node recursively */
function collectDescendantIds(node: SpaceTreeNode): string[] {
  const ids: string[] = [];
  for (const child of node.children) {
    ids.push(child.id);
    ids.push(...collectDescendantIds(child));
  }
  return ids;
}

function CommunitySection({
  community, spaceTree, isExpanded, spaceCount, groupIndex, isActive,
  onToggleExpand, currentSpaceId, expandedSpaceIds, onToggleSpace, mySpacesEmpty, favoriteIds, onToggleFavorite,
}: {
  community: any; spaceTree: any[]; isExpanded: boolean; spaceCount: number; groupIndex: number; isActive: boolean;
  onToggleExpand: (id: string) => void; currentSpaceId: string | null;
  expandedSpaceIds: Set<string>; onToggleSpace: (id: string) => void;
  mySpacesEmpty: boolean; favoriteIds: Set<string>; onToggleFavorite: (id: string) => void;
}) {
  const adminMode = useAdminMode();
  const spaceActions = useContext(SidebarSpaceActionsContext);
  return (
    <div id={groupIndex === 0 ? 'sidebar-communities' : undefined} data-devzone="sidebar-communaute" className="pt-2 pb-1.5 border-b border-border/50">
      <div
        className="flex items-center gap-1 px-2 py-1.5 rounded-md hover:bg-accent/50 cursor-pointer group"
        onClick={() => onToggleExpand(community.id)}
      >
        {isExpanded ? (
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/50 flex-shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50 flex-shrink-0" />
        )}
        <Link
          to={`/communities/${community.id}`}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-2 min-w-0 flex-1"
        >
          {community.avatarUrl ? (
            <img src={community.avatarUrl} alt="" className="w-5 h-5 rounded object-cover flex-shrink-0" />
          ) : (
            <div className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${isActive ? 'bg-primary/10' : 'bg-foreground/5'}`}>
              <Building2 className={`w-3 h-3 ${isActive ? 'text-primary' : 'text-foreground/50'}`} />
            </div>
          )}
          <span className={`text-base font-bold truncate transition-colors ${isActive ? 'text-primary' : isNonMemberRole(community.role) ? 'text-muted-foreground' : 'text-foreground'}`}>
            {community.name}
          </span>
          <CommunityBadge visibility={community.visibility} role={community.role} />
        </Link>
        {!isExpanded && spaceCount > 0 && (
          <span className="text-[10px] text-muted-foreground/40 flex-shrink-0">{spaceCount}</span>
        )}
        {spaceActions?.canCreateIn(community.id) && (
          <button
            onClick={(e) => { e.stopPropagation(); spaceActions.openCreate(community.id); }}
            className={`${SIDEBAR_HOVER_BTN} opacity-100 md:opacity-0 md:group-hover:opacity-100`}
            title="Nouvel espace"
            aria-label="Nouvel espace dans la communauté"
          >
            <Plus className="w-3 h-3" />
          </button>
        )}
        {(community.role === 'OWNER' || community.role === 'ADMIN_VIEW' || adminMode) && (
          <RoleGuard role="OWNER">
            <Link
              to={`/communities/${community.id}/settings`}
              title="Paramètres"
              onClick={(e) => e.stopPropagation()}
              className="opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
            >
              <Settings className="w-3 h-3 text-muted-foreground hover:text-foreground" />
            </Link>
          </RoleGuard>
        )}
      </div>
      {isExpanded && (
        <div className="ml-3">
          {spaceTree.length > 0 ? (
            spaceTree.map((node: any, nodeIndex: number) => (
              <SpaceTreeItem
                key={node.id}
                node={node}
                level={0}
                currentSpaceId={currentSpaceId}
                expandedIds={expandedSpaceIds}
                onToggle={onToggleSpace}
                htmlId={groupIndex === 0 && nodeIndex === 0 && mySpacesEmpty ? 'sidebar-first-space' : undefined}
                favoriteIds={favoriteIds}
                onToggleFavorite={onToggleFavorite}
              />
            ))
          ) : (
            <p className="px-2 py-1 text-[11px] text-muted-foreground/50">Aucun espace</p>
          )}
        </div>
      )}
    </div>
  );
}

// Context exporté pour le drag & drop item → espace sidebar (utilisé par les vues)
export interface SidebarDropCtx {
  dropTargetId: string | null;
  setDropTargetId: (id: string | null) => void;
  onDragOver: (spaceId: string, e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (spaceId: string, e: React.DragEvent) => void;
}
export const SidebarDropContext = createContext<SidebarDropCtx>({
  dropTargetId: null,
  setDropTargetId: () => {},
  onDragOver: () => {},
  onDragLeave: () => {},
  onDrop: () => {},
});

// Actions d'espace de la sidebar : droits + ouverture des modales (rendues par Layout, hors de l'<aside>)
interface SidebarSpaceActionsCtx {
  canCreateIn: (communityId: string | null) => boolean;
  canWrite: (space: SpaceWithRole) => boolean;
  canManage: (space: SpaceWithRole) => boolean;
  canDelete: (space: SpaceWithRole) => boolean;
  openCreate: (communityId: string | null, parentId?: string) => void;
  openMove: (space: SpaceWithRole) => void;
  openDelete: (space: SpaceWithRole) => void;
  /** Ordre manuel parmi les frères : null = pas le droit ; sinon possibilité de monter / descendre */
  shiftState: (space: SpaceWithRole) => { up: boolean; down: boolean } | null;
  shift: (space: SpaceWithRole, delta: -1 | 1) => void;
}
const SidebarSpaceActionsContext = createContext<SidebarSpaceActionsCtx | null>(null);

// Boutons visibles au survol (toujours visibles sur mobile pour le menu ⋯, faute de survol)
const SIDEBAR_HOVER_BTN = 'p-0.5 rounded hover:bg-accent flex-shrink-0 text-muted-foreground hover:text-foreground transition-opacity focus:opacity-100';

function SidebarSpaceActions({ space }: { space: SpaceWithRole }) {
  const ctx = useContext(SidebarSpaceActionsContext);
  const navigate = useNavigate();
  if (!ctx) return null;
  const canWrite = ctx.canWrite(space);
  const canManage = ctx.canManage(space);
  const shift = ctx.shiftState(space);
  const groups: ItemActionGroup[] = [
    { actions: canWrite ? [{ id: 'new-child', label: 'Nouveau sous-espace', icon: Plus, onClick: () => ctx.openCreate(space.communityId ?? null, space.id) }] : [] },
    {
      actions: [
        ...(canManage ? [{ id: 'settings', label: 'Paramètres', icon: Settings, onClick: () => navigate(`/spaces/${space.id}/settings`) }] : []),
        ...(canManage && space.type === 'GROUP' ? [{ id: 'move', label: 'Déplacer…', icon: FolderInput, onClick: () => ctx.openMove(space) }] : []),
        ...(shift ? [
          { id: 'up', label: 'Monter', icon: ArrowUp, disabled: !shift.up, onClick: () => ctx.shift(space, -1) },
          { id: 'down', label: 'Descendre', icon: ArrowDown, disabled: !shift.down, onClick: () => ctx.shift(space, 1) },
        ] : []),
      ],
    },
    { actions: ctx.canDelete(space) ? [{ id: 'delete', label: 'Supprimer', icon: Trash2, variant: 'danger' as const, onClick: () => ctx.openDelete(space) }] : [] },
  ];
  return (
    <>
      {canWrite && (
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); ctx.openCreate(space.communityId ?? null, space.id); }}
          className={`${SIDEBAR_HOVER_BTN} hidden md:inline-flex opacity-0 group-hover:opacity-100`}
          title="Nouveau sous-espace"
          aria-label="Nouveau sous-espace"
        >
          <Plus className="w-3 h-3" />
        </button>
      )}
      <ItemActionMenu
        groups={groups}
        side="right"
        tourId="sidebar-space-menu"
        triggerLabel="Actions sur l'espace"
        triggerClassName={`${SIDEBAR_HOVER_BTN} [&>svg]:w-3 [&>svg]:h-3 md:opacity-0 md:group-hover:opacity-100`}
      />
    </>
  );
}

function SpaceTreeItem({
  node,
  level,
  currentSpaceId,
  expandedIds,
  onToggle,
  htmlId,
  favoriteIds,
  onToggleFavorite,
}: {
  node: SpaceTreeNode;
  level: number;
  currentSpaceId: string | null;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  htmlId?: string;
  favoriteIds?: Set<string>;
  onToggleFavorite?: (id: string) => void;
}) {
  const hasChildren = node.children.length > 0;
  const isExpanded = expandedIds.has(node.id);
  const communityContexts = useCommunityContexts();

  const { includeChildrenSpaceIds, toggleIncludeChildren } = useSpaceStore();
  const isIncludeChildren = includeChildrenSpaceIds.has(node.id);

  const { dropTargetId, onDragOver, onDragLeave, onDrop } = useContext(SidebarDropContext);
  const isDropTarget = dropTargetId === node.id;
  // Espace de séance : couleur selon l'état (liveSessionStatus de GET /spaces, LIVE_STATUS_STYLE — 2026-12-05) ; la
  // séance active du navigateur, plus fraîche que la liste, l'emporte pour son propre espace
  const activeStatus = useActiveLiveSessionStore((s) => (s.spaceId === node.id ? s.info?.status ?? null : null));
  const sessionStatus = activeStatus ?? node.liveSessionStatus ?? null;
  const sessionStyle = sessionStatus ? LIVE_STATUS_STYLE[sessionStatus] : null;

  return (
    <>
      <div
        id={htmlId}
        data-sidebar-space-id={node.id}
        className={`flex items-center gap-1 px-2 py-1 rounded-md transition-colors text-sm group ${
          currentSpaceId === node.id
            ? 'bg-primary/10 text-primary font-medium'
            : isDropTarget
            ? 'bg-primary/20 ring-2 ring-primary ring-inset'
            : 'hover:bg-accent/50'
        }`}
        style={{ paddingLeft: `${8 + level * 14}px` }}
        onDragOver={(e) => onDragOver(node.id, e)}
        onDragLeave={onDragLeave}
        onDrop={(e) => onDrop(node.id, e)}
      >
        {hasChildren ? (
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggle(node.id);
            }}
            className="p-0.5 rounded hover:bg-accent flex-shrink-0"
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-4 flex-shrink-0" />
        )}
        <Link
          to={spaceHref(node, communityContexts)}
          className="flex items-center gap-2 flex-1 min-w-0"
        >
          <SpaceIcon avatarUrl={node.avatarUrl} defaultView={node.defaultView} communityId={node.communityId} />
          <span className={`truncate ${sessionStyle?.text ?? ''}`} title={sessionStyle ? `${node.name} — ${sessionStyle.label}` : undefined}>{node.name}</span>
          {sessionStyle && <span className={`${sessionStyle.markClass} text-xs flex-shrink-0`} aria-label={sessionStyle.label} title={sessionStyle.label}>{sessionStyle.mark}</span>}
        </Link>
        {onToggleFavorite && (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleFavorite(node.id); }}
            className={`p-0.5 flex-shrink-0 transition-opacity ${
              favoriteIds?.has(node.id) ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
            title={favoriteIds?.has(node.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          >
            <Star className={`w-3 h-3 ${
              favoriteIds?.has(node.id) ? 'text-yellow-500 fill-yellow-500' : 'text-muted-foreground hover:text-yellow-500'
            }`} />
          </button>
        )}
        <SidebarSpaceActions space={node} />
        {currentSpaceId && (
          <input
            type="checkbox"
            checked={isIncludeChildren}
            onChange={(e) => { e.stopPropagation(); toggleIncludeChildren(node.id, collectDescendantIds(node)); }}
            onClick={(e) => e.stopPropagation()}
            className={`w-3.5 h-3.5 rounded flex-shrink-0 cursor-pointer accent-primary transition-opacity ${
              isIncludeChildren ? 'opacity-100' : 'opacity-0 group-hover:opacity-50'
            }`}
            title="Inclure les éléments des sous-espaces"
          />
        )}
      </div>
      {hasChildren && isExpanded && (
        node.children.map((child) => (
          <SpaceTreeItem
            key={child.id}
            node={child}
            level={level + 1}
            currentSpaceId={currentSpaceId}
            expandedIds={expandedIds}
            onToggle={onToggle}
            favoriteIds={favoriteIds}
            onToggleFavorite={onToggleFavorite}
          />
        ))
      )}
    </>
  );
}

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, updateUser, logout, refreshToken } = useAuthStore();
  const communityContexts = useCommunityContexts();
  const { initTheme } = useThemeStore();
  const { spaceViews, sections: menuSections } = useMenuItems();
  const interfaceMode = useInterfaceModeStore(s => s.mode);
  const contextInterfaceMode = useInterfaceModeStore(s => s.contextMode);
  const chooseInterfaceMode = useInterfaceModeStore(s => s.chooseMode);
  const adminMode = useAdminMode();
  const { clearIncludeChildren } = useSpaceStore();
  const { startTour, showWelcome, closeWelcome } = useOnboarding();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Déconnexion + reprise de session (raccourcis row 1 du header, déplacés depuis GlobalNavBar
  // le 2026-08-31). Le bouton "Retourner à" n'apparaît qu'après une expiration forcée
  // (spok_resume posé par l'intercepteur d'auth) ; la déconnexion volontaire l'efface.
  const [resumeInfo, setResumeInfo] = useState<{ url: string; label: string } | null>(null);

  useEffect(() => {
    if (!user) { setResumeInfo(null); return; }
    const raw = sessionStorage.getItem('spok_resume');
    if (raw) {
      try { setResumeInfo(JSON.parse(raw)); } catch { /* ignore */ }
    }
  }, [user]);

  const handleResume = () => {
    if (!resumeInfo) return;
    sessionStorage.removeItem('spok_resume');
    setResumeInfo(null);
    navigate(resumeInfo.url);
  };

  const handleLogout = async () => {
    try { if (refreshToken) await authApi.logout(refreshToken); } catch { /* ignore */ }
    sessionStorage.removeItem('spok_last_location');
    sessionStorage.removeItem('spok_resume');
    logout();
    navigate('/');
  };


  // Expand/collapse state for space tree (persisted in localStorage)
  const [expandedSpaceIds, setExpandedSpaceIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('spok-expanded-spaces');
      return saved ? new Set(JSON.parse(saved)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });

  const toggleSpaceExpand = useCallback((id: string) => {
    setExpandedSpaceIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem('spok-expanded-spaces', JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Expanded community IDs — default empty = all collapsed
  const [expandedCommunityIds, setExpandedCommunityIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('spok-expanded-communities');
      return saved ? new Set(JSON.parse(saved)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });

  const toggleCommunityExpand = useCallback((id: string) => {
    setExpandedCommunityIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem('spok-expanded-communities', JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Sidebar collapsed state (desktop only, persisted)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('spok-sidebar-collapsed') === 'true';
  });
  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed(prev => {
      localStorage.setItem('spok-sidebar-collapsed', String(!prev));
      return !prev;
    });
  }, []);

  // Resizable sidebar (desktop only)
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('spok-sidebar-width');
    return saved ? Math.max(160, Math.min(400, Number(saved))) : 208;
  });
  const isResizing = useRef(false);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const newWidth = Math.max(160, Math.min(400, e.clientX));
      setSidebarWidth(newWidth);
    };

    const onMouseUp = () => {
      isResizing.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  }, []);

  useEffect(() => {
    localStorage.setItem('spok-sidebar-width', String(sidebarWidth));
  }, [sidebarWidth]);

  // Sync user from server on mount (only if authenticated)
  useEffect(() => {
    if (!user) return;
    authApi.me().then((serverUser) => {
      if (serverUser) {
        updateUser(serverUser);
        initTheme(serverUser.themePreference || 'system');
      }
    }).catch(() => {
      // Token invalid — will be handled by 401 interceptor
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Suivi de l'aide du compte (tutoriel d'accueil, annonces traitées) : rechargé à chaque changement de compte
  const helpUserId = user?.id;
  useEffect(() => {
    const { load, clear } = useHelpAnnouncementsStore.getState();
    clear();
    if (helpUserId) void load();
  }, [helpUserId]);

  // Close sidebar on navigation (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  // Fetch ALL spaces — refreshed via invalidateQueries on mutations
  const { data: allSpaces } = useQuery({
    queryKey: ['sidebar-spaces', user?.id],
    queryFn: () => spacesApi.list(),
    enabled: !!user,
    staleTime: Infinity,
  });

  // Fetch communities — refreshed via invalidateQueries on mutations
  const { data: communities } = useQuery({
    queryKey: ['communities', user?.id || 'public'],
    queryFn: user ? communitiesApi.list : (() => communitiesApi.listPublic().then(list => list.map(c => ({ ...c, role: null, order: 0 })))) as typeof communitiesApi.list,
    staleTime: Infinity,
  });


  // Fetch favorite space IDs (stabilize reference with select)
  const { data: favoriteIds = [] } = useQuery({
    queryKey: ['space-favorites', user?.id],
    queryFn: spacesApi.getFavorites,
    enabled: !!user,
    select: (data) => data, // structural sharing handles stability
  });

  const queryClient = useQueryClient();
  const favoriteIdsRef = useRef(favoriteIds);

  // Drag & drop item → espace sidebar
  const [sidebarDropTargetId, setSidebarDropTargetId] = useState<string | null>(null);

  // Dépôt en attente de confirmation (CrossSpaceDropDialog) : Déplacer par défaut ou Dupliquer (2026-12-09)
  const [pendingSidebarDrop, setPendingSidebarDrop] = useState<
    (CrossSpaceDrop & { itemId: string; sourceSpaceId: string; targetSpaceId: string }) | null
  >(null);

  const dragMoveMutation = useMutation({
    mutationFn: async ({ itemId, sourceSpaceId, targetSpaceId, mode }: { itemId: string; sourceSpaceId: string; targetSpaceId: string; mode: CrossSpaceDropMode }) => {
      // Règle de déplacement SPOK (spec MoveToSpaceModal) : l'élément part (ou est copié) avec toute sa descendance
      const data = { itemIds: [itemId], targetSpaceId, includeChildren: true };
      if (mode === 'duplicate') await itemsApi.bulkDuplicate(sourceSpaceId, data);
      else await itemsApi.bulkMove(sourceSpaceId, data);
    },
    // Toutes les listes d'éléments : un espace parent qui affiche l'origine ou la cible (sous-espaces inclus) doit
    // aussi se recharger (bug cmx7c31ek005h6tl9w2v6r1gu)
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (e) => window.alert(e instanceof Error ? e.message : 'Opération impossible'),
  });

  // Titre de l'élément glissé : lu dans les listes déjà en cache (le glisser ne transporte que son id)
  const cachedItemTitle = useCallback((itemId: string): string => {
    for (const [, data] of queryClient.getQueriesData<unknown>({ queryKey: ['items'] })) {
      const list = Array.isArray(data) ? data : (data as { items?: unknown[] } | undefined)?.items;
      const found = (list as Array<{ id?: string; title?: string }> | undefined)?.find((i) => i?.id === itemId);
      if (found?.title) return found.title;
    }
    return 'cet élément';
  }, [queryClient]);

  const handleSidebarDragOver = useCallback((spaceId: string, e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/x-spok-item')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setSidebarDropTargetId(spaceId);
  }, []);

  const handleSidebarDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setSidebarDropTargetId(null);
    }
  }, []);

  const handleSidebarDrop = useCallback((spaceId: string, e: React.DragEvent) => {
    e.preventDefault();
    setSidebarDropTargetId(null);
    try {
      const raw = e.dataTransfer.getData('application/x-spok-item');
      if (!raw) return;
      const { itemId, spaceId: sourceSpaceId } = JSON.parse(raw) as { itemId: string; spaceId: string };
      if (itemId && sourceSpaceId && sourceSpaceId !== spaceId) {
        setPendingSidebarDrop({
          itemId, sourceSpaceId, targetSpaceId: spaceId,
          itemTitle: cachedItemTitle(itemId),
          targetSpaceName: allSpaces?.find((s) => s.id === spaceId)?.name || 'l\'espace choisi',
        });
      }
    } catch {}
  }, [cachedItemTitle, allSpaces]);
  favoriteIdsRef.current = favoriteIds;


  // Separate personal, per-community, and independent spaces
  const { mySpaces, communityGroups, independentSpaces } = useMemo(() => {
    const all = allSpaces || [];
    // Ordre manuel des espaces (position, puis nom) — même règle que l'API (utils/spaceOrder.ts)
    const sortByName = (a: { name: string; position?: number }, b: { name: string; position?: number }) =>
      (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' });

    const personalList = all.filter(s => s.type === 'PERSONAL').sort(sortByName);
    const independent = all.filter(s => s.type !== 'PERSONAL' && !s.communityId).sort(sortByName);

    // Group by community
    const byCommunity = new Map<string, SpaceWithRole[]>();
    for (const space of all) {
      if (space.type !== 'PERSONAL' && space.communityId) {
        const list = byCommunity.get(space.communityId) || [];
        list.push(space);
        byCommunity.set(space.communityId, list);
      }
    }

    // Sort spaces within each community
    for (const [, spaces] of byCommunity) {
      spaces.sort(sortByName);
    }

    // Communautés de la barre latérale : ordre alphabétique (demande Thomas 2026-11-04), le champ order n'y joue plus
    const sortedCommunities = (communities || []).slice().sort((a, b) =>
      a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
    );

    const groups = sortedCommunities.map(c => ({
      community: c,
      spaceTree: buildSpaceTree(byCommunity.get(c.id) || []),
    }));

    return {
      mySpaces: personalList,
      communityGroups: groups,
      independentSpaces: buildSpaceTree(independent),
    };
  }, [allSpaces, communities]);

  // Filtre par groupe personnel de communautés (mode global seulement, cf. en-tête)
  const { groups: personalCommunityGroups } = useCommunityGroups();
  const activeCommunityGroup = useCommunityGroupFilterStore((s) => s.active);
  const filteredCommunityGroups = useMemo(() => {
    const kept = new Set(filterCommunitiesByGroup(communityGroups.map((g) => g.community), personalCommunityGroups, activeCommunityGroup).map((c) => c.id));
    return communityGroups.filter((g) => kept.has(g.community.id));
  }, [communityGroups, personalCommunityGroups, activeCommunityGroup]);
  const sidebarCommunityIds = useMemo(() => communityGroups.map((g) => g.community.id), [communityGroups]);

  // Favorite & recent spaces (separate memo to avoid coupling with main space memo)
  const favoriteIdKey = JSON.stringify(favoriteIds);
  const favoriteSpaces = useMemo(() => {
    const all = allSpaces || [];
    return favoriteIds
      .map(id => all.find(s => s.id === id))
      .filter((s): s is SpaceWithRole => !!s);
  }, [allSpaces, favoriteIdKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const recentSpaces = useMemo(() => {
    const all = allSpaces || [];
    const favSet = new Set(favoriteIds);
    try {
      const stored = JSON.parse(localStorage.getItem('spok_recent_spaces') || '[]') as string[];
      return stored
        .filter(id => !favSet.has(id))
        .map(id => all.find(s => s.id === id))
        .filter((s): s is SpaceWithRole => !!s)
        .slice(0, 5);
    } catch { return []; }
  }, [allSpaces, favoriteIdKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Get current space from URL - fetch independently from sidebar list
  const spaceMatch = location.pathname.match(/\/spaces\/([^/]+)/);
  const currentSpaceId = spaceMatch ? spaceMatch[1] : null;
  const { data: currentSpace } = useQuery({
    queryKey: ['space', currentSpaceId],
    queryFn: () => spacesApi.get(currentSpaceId!),
    enabled: !!currentSpaceId,
  });

  // Item ouvert dans la fiche : même clé de cache que la fiche, l'onglet suit donc un changement de titre enregistré
  const openItemRef = useOpenItemStore((s) => s.openItem);
  const { data: openItem } = useQuery({
    queryKey: ['item', openItemRef?.spaceId, openItemRef?.itemId],
    queryFn: () => itemsApi.get(openItemRef!.spaceId, openItemRef!.itemId),
    enabled: !!openItemRef,
    staleTime: 60_000,
  });

  // Detect current community from URL only — not from cached space data
  const communityMatch = location.pathname.match(/\/communities\/([^/]+)/);
  const currentCommunityId = communityMatch?.[1] || (currentSpaceId ? currentSpace?.communityId : null) || null;

  // Current community object for immersive sidebar
  const currentCommunity = useMemo(() => {
    if (!currentCommunityId || !communities) return null;
    return communities.find(c => c.id === currentCommunityId) || null;
  }, [currentCommunityId, communities]);

  const currentCommunityGroup = useMemo(() => {
    if (!currentCommunityId) return null;
    return communityGroups.find(g => g.community.id === currentCommunityId) || null;
  }, [currentCommunityId, communityGroups]);

  // Dérivation du mode d'interface depuis le contexte de la communauté visitée
  // (spec 2026-07-15-community-context-mode) : FORUM → forum, PROJECT → projet,
  // hors communauté ou contexte neutre → tous. Le contexte n'est réappliqué (effaçant le choix manuel
  // fait via les boutons du header) que si la paire communauté+contexte change réellement :
  // - lastAppliedCommunityRef évite qu'un refetch ou un re-render ne réapplique la même paire ;
  // - état transitoire ignoré : pendant le chargement de l'espace suivant (currentSpace pas encore
  //   celui de l'URL) ou de la liste des communautés, la communauté paraît nulle à tort.
  const communityResolving = (!!currentSpaceId && currentSpace?.id !== currentSpaceId)
    || (!!currentCommunityId && !communities);
  const currentCommunityKey = currentCommunity?.id ?? null;
  const currentCommunityContext = currentCommunity?.context ?? null;
  const lastAppliedCommunityRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (communityResolving) return;
    const pairKey = `${currentCommunityKey}|${currentCommunityContext}`;
    if (lastAppliedCommunityRef.current === pairKey) return;
    lastAppliedCommunityRef.current = pairKey;
    const derived: InterfaceMode = modeForContext(currentCommunityContext);
    useInterfaceModeStore.getState().applyContextMode(derived);
  }, [currentCommunityKey, currentCommunityContext, communityResolving]);

  // Auto-expand active community, collapse all when at root
  useEffect(() => {
    if (currentCommunityId) {
      // Open the active community
      if (!expandedCommunityIds.has(currentCommunityId)) {
        setExpandedCommunityIds(prev => {
          const next = new Set(prev);
          next.add(currentCommunityId);
          localStorage.setItem('spok-expanded-communities', JSON.stringify([...next]));
          return next;
        });
      }
    } else {
      // No community selected → collapse all
      if (expandedCommunityIds.size > 0) {
        setExpandedCommunityIds(new Set());
        localStorage.removeItem('spok-expanded-communities');
      }
    }
  }, [currentCommunityId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear "include children" checkboxes when switching communities
  const prevCommunityIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevCommunityIdRef.current !== null && prevCommunityIdRef.current !== currentCommunityId) {
      clearIncludeChildren();
    }
    prevCommunityIdRef.current = currentCommunityId;
  }, [currentCommunityId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track recent spaces in localStorage
  const RECENTS_KEY = 'spok_recent_spaces';
  const MAX_RECENTS = 8;
  useEffect(() => {
    if (!currentSpaceId || !user) return;
    try {
      const stored = JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]') as string[];
      const filtered = stored.filter(id => id !== currentSpaceId);
      filtered.unshift(currentSpaceId);
      localStorage.setItem(RECENTS_KEY, JSON.stringify(filtered.slice(0, MAX_RECENTS)));
    } catch { /* ignore */ }
  }, [currentSpaceId, user]);

  // Current view/function name helpers
  const { mode } = useViewModeStore();

  const getCurrentFunctionLabel = () => {
    const path = location.pathname;
    if (path.endsWith('/settings')) return 'Paramètres';
    if (path.endsWith('/history')) return 'Historique';
    if (currentSpace) {
      const viewItem = spaceViews.find(v => v.viewMode === mode);
      return viewItem?.label || '';
    }
    if (path === '/') return menuLabel('home');
    if (path === '/tasks') return 'Mes tâches';
    return '';
  };

  // Page title based on current location (for header bar)
  const getPageTitle = () => {
    const fnLabel = getCurrentFunctionLabel();
    if (currentSpace) {
      return fnLabel ? `${currentSpace.name} — ${fnLabel}` : currentSpace.name;
    }
    if (location.pathname === '/') {
      return fnLabel ? `SPOK — ${fnLabel}` : 'SPOK';
    }
    if (location.pathname === '/tasks') return 'SPOK — Mes tâches';
    return 'SPOK';
  };

  // Update document title
  useEffect(() => {
    const path = location.pathname;
    const fnLabel = getCurrentFunctionLabel();
    let title = 'SPOK';
    let icon = '';

    if (currentSpace) {
      const communitySuffix = currentSpace.community?.name ? ` › ${currentSpace.community.name}` : '';
      if (openItemRef && openItem) {
        icon = `${TYPE_EMOJI[openItem.type]} `;
        title = `${openItem.title || 'Nouvel élément'} › ${currentSpace.name}${communitySuffix}`;
      } else if (fnLabel) {
        title = `${currentSpace.name}${communitySuffix} — ${fnLabel}`;
      } else {
        title = `${currentSpace.name}${communitySuffix}`;
      }
    } else if (path === '/') {
      title = fnLabel
        ? `SPOK - Single Point Of Knowledge - ${fnLabel}`
        : 'SPOK - Single Point Of Knowledge';
    } else if (path === '/tasks') {
      title = 'SPOK - Single Point Of Knowledge - Mes tâches';
    } else if (path === '/community/settings') {
      title = 'SPOK — Paramètres communauté';
    }

    document.title = `${icon}${import.meta.env.DEV ? '[DEV] ' : ''}${title}`;
  }, [currentSpace, openItemRef, openItem, location.pathname, mode]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const handleToggleFavorite = useCallback(async (spaceId: string) => {
    try {
      if (favoriteIdsRef.current.includes(spaceId)) {
        await spacesApi.removeFavorite(spaceId);
      } else {
        await spacesApi.addFavorite(spaceId);
      }
      queryClient.invalidateQueries({ queryKey: ['space-favorites'] });
    } catch { /* ignore */ }
  }, [queryClient]);

  // Actions d'espace de la sidebar — mêmes droits que l'API : créer = membre de la communauté (ou écriture dans le
  // parent) ; paramètres/déplacer = propriétaire de l'espace ; supprimer = propriétaire de l'espace ou de la
  // communauté ; le mode admin peut tout. Visiteur : rien.
  const [createSpaceTarget, setCreateSpaceTarget] = useState<{ communityId: string | null; parentId?: string } | null>(null);
  const [moveSpaceTarget, setMoveSpaceTarget] = useState<MovableSpace | null>(null);
  const [deleteSpaceTarget, setDeleteSpaceTarget] = useState<SpaceWithRole | null>(null);
  const deleteSpaceMutation = useDeleteSpace();
  const reorderSpacesMutation = useReorderSpaces();
  const sidebarSpaceActions = useMemo<SidebarSpaceActionsCtx>(() => {
    const communityRole = (id: string | null | undefined) => (id ? communities?.find(c => c.id === id)?.role : undefined);
    // Ordre manuel : mêmes droits que PUT /spaces/reorder (gestion du parent, sinon propriétaire de la communauté)
    const canReorder = (s: SpaceWithRole) => !!user && s.type === 'GROUP' && (adminMode || (s.parentId
      ? allSpaces?.find(p => p.id === s.parentId)?.role === 'OWNER'
      : communityRole(s.communityId) === 'OWNER'));
    const siblingsOf = (s: SpaceWithRole) => siblingOrder(allSpaces ?? [], s.parentId ?? null, s.communityId ?? null);
    return {
      shiftState: (s) => {
        if (!canReorder(s)) return null;
        const order = siblingsOf(s);
        return { up: !!shiftInOrder(order, s.id, -1), down: !!shiftInOrder(order, s.id, 1) };
      },
      shift: (s, delta) => {
        const orderedIds = shiftInOrder(siblingsOf(s), s.id, delta);
        if (!orderedIds) return;
        reorderSpacesMutation.mutate(
          { parentId: s.parentId ?? null, communityId: s.communityId ?? null, orderedIds },
          { onError: (e) => alert(e instanceof Error ? e.message : 'Réorganisation impossible') },
        );
      },
      canCreateIn: (communityId) => !!user && (adminMode || (!!communityId && ['OWNER', 'MEMBER'].includes(communityRole(communityId) ?? ''))),
      canWrite: (s) => !!user && s.type === 'GROUP' && (adminMode || s.role === 'OWNER' || s.role === 'MEMBER'),
      canManage: (s) => !!user && (adminMode || s.role === 'OWNER'),
      canDelete: (s) => !!user && s.type !== 'PERSONAL' && (adminMode || s.role === 'OWNER' || communityRole(s.communityId) === 'OWNER'),
      openCreate: (communityId, parentId) => setCreateSpaceTarget({ communityId, parentId }),
      openMove: (s) => setMoveSpaceTarget(s),
      openDelete: (s) => setDeleteSpaceTarget(s),
    };
  }, [user, adminMode, communities, allSpaces, reorderSpacesMutation.mutate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Suppression depuis la sidebar : si l'on se trouvait dans l'espace supprimé (ou un sous-espace supprimé avec
  // lui), aller au parent, sinon à la communauté — jamais à l'accueil pour un espace de communauté.
  const confirmSidebarDelete = (deleteChildren: boolean) => {
    const target = deleteSpaceTarget;
    if (!target) return;
    deleteSpaceMutation.mutate({ id: target.id, deleteChildren }, {
      onSuccess: () => {
        setDeleteSpaceTarget(null);
        const removed = new Set([target.id]);
        if (deleteChildren && allSpaces) {
          let grew = true;
          while (grew) {
            grew = false;
            for (const s of allSpaces) if (s.parentId && removed.has(s.parentId) && !removed.has(s.id)) { removed.add(s.id); grew = true; }
          }
        }
        if (currentSpaceId && removed.has(currentSpaceId)) {
          navigate(target.parentId ? `/spaces/${target.parentId}` : target.communityId ? `/communities/${target.communityId}` : '/');
        }
      },
      onError: (e) => alert(e instanceof Error ? e.message : 'Suppression impossible'),
    });
  };

  // Sidebar content for anonymous visitors
  // Favoris + Récents : transverses (toutes communautés), rendus à l'identique en mode global et en mode
  // communauté immersif — ils étaient filtrés par la communauté courante, Récents absent (bug 2026-11-22).
  const favoritesAndRecents = (
    <>
      {favoriteSpaces.length > 0 && (
        <div id="sidebar-favorites" data-devzone="sidebar-favoris" className="pt-1.5 pb-1.5 border-b border-border/50">
          <div className="flex items-center px-2 mb-1">
            <Star className="w-3 h-3 text-yellow-500 mr-1.5 flex-shrink-0" />
            <span className="text-base font-bold text-foreground">Favoris</span>
          </div>
          {favoriteSpaces.map((space) => (
            <div key={space.id} className="group flex items-center">
              <Link
                to={spaceHref(space, communityContexts)}
                className={`flex-1 flex items-center gap-2 px-2 py-1 rounded-md transition-colors text-sm ${
                  currentSpaceId === space.id
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'hover:bg-accent/50'
                }`}
              >
                <SpaceIcon avatarUrl={space.avatarUrl} defaultView={space.defaultView} communityId={space.communityId} />
                <span className="truncate">{space.name}</span>
              </Link>
              <button
                onClick={() => handleToggleFavorite(space.id)}
                className="p-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                title="Retirer des favoris"
              >
                <Star className="w-3 h-3 text-yellow-500 fill-yellow-500" />
              </button>
            </div>
          ))}
        </div>
      )}
      {user && recentSpaces.length > 0 && (
        <div id="sidebar-recents" data-devzone="sidebar-recents" className="pt-1.5 pb-1.5 border-b border-border/50">
          <div className="flex items-center px-2 mb-1">
            <Clock className="w-3 h-3 text-muted-foreground/60 mr-1.5 flex-shrink-0" />
            <span className="text-base font-bold text-foreground">Récents</span>
          </div>
          {recentSpaces.map((space) => (
            <div key={space.id} className="group flex items-center">
              <Link
                to={spaceHref(space, communityContexts)}
                className={`flex-1 flex items-center gap-2 px-2 py-1 rounded-md transition-colors text-sm ${
                  currentSpaceId === space.id
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'hover:bg-accent/50'
                }`}
              >
                <SpaceIcon avatarUrl={space.avatarUrl} defaultView={space.defaultView} communityId={space.communityId} />
                <span className="truncate">{space.name}</span>
              </Link>
              <button
                onClick={() => handleToggleFavorite(space.id)}
                className="p-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                title="Ajouter aux favoris"
              >
                <Star className="w-3 h-3 text-muted-foreground hover:text-yellow-500" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );

  const visitorSidebarContent = (
    <>
      <div className="px-1 border-b border-border flex-shrink-0 overflow-hidden">
        <Link to="/" className="block"><img src={logoUrl} alt="SPOK" className="w-full h-auto object-contain py-2" /></Link>
      </div>
      <nav className="flex-1 p-4 space-y-2 overflow-y-auto overflow-x-hidden min-h-0">
        {communityGroups.map(({ community, spaceTree }) => (
          <div key={community.id} className="pt-2 pb-2 border-b border-border">
            <div className="flex items-center gap-1.5 px-3 mb-1">
              {community.avatarUrl ? (
                <img src={community.avatarUrl} alt="" className="w-3.5 h-3.5 rounded-full object-cover flex-shrink-0" />
              ) : (
                <Building2 className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
              )}
              <Link to={`/communities/${community.id}`} className="text-xs font-medium text-muted-foreground uppercase tracking-wider truncate hover:text-foreground transition-colors">
                {community.name}
              </Link>
            </div>
            {spaceTree.map((node) => (
              <SpaceTreeItem
                key={node.id}
                node={node}
                level={0}
                currentSpaceId={currentSpaceId}
                expandedIds={expandedSpaceIds}
                onToggle={toggleSpaceExpand}
                favoriteIds={new Set()}
                onToggleFavorite={() => {}}
              />
            ))}
          </div>
        ))}
        {communityGroups.length === 0 && (
          <p className="text-xs text-muted-foreground px-3">Aucun espace public disponible.</p>
        )}
      </nav>
    </>
  );

  // Sidebar content (shared between mobile and desktop)
  const sidebarContent = user ? (
    <>
      {/* Logo always visible */}
      <div id="sidebar-logo" data-devzone="sidebar-logo" className="px-1 border-border flex-shrink-0 overflow-hidden">
        <a href="/" className="block"><img src={logoUrl} alt="SPOK" className="w-full h-auto object-contain py-2" /></a>
      </div>

      {/* Guide de démarrage — sous le logo */}
      <div data-devzone="sidebar-guide" className="px-2 pb-2 border-b border-border flex-shrink-0">
        <button
          id="sidebar-help-button-top"
          onClick={() => startTour()}
          className="flex items-center gap-2 w-full px-3 py-1.5 text-xs rounded-md transition-colors text-muted-foreground hover:text-foreground hover:bg-accent"
        >
          <HelpCircle className="w-4 h-4" />
          Guide de démarrage
        </button>
      </div>


      {/* Navigation globale — visible uniquement sur mobile (md: le menu header prend le relais) */}
      <div className="md:hidden border-b border-border/50 px-2 py-2 flex-shrink-0">
        <div className="grid grid-cols-4 gap-1">
          {menuSections
            .filter(s => !SPACE_VIEW_SECTION_IDS.has(s.id))
            .flatMap(section => section.items.filter(
              // Même filtrage par mode que le bandeau desktop (MODE_GLOBAL_EXCLUDED partagé)
              item => item.key !== 'logout' && item.key !== 'profile' && (item.route || item.viewMode)
                && !MODE_GLOBAL_EXCLUDED[interfaceMode].has(item.key)
            ))
            .map(item => {
              const Icon = getNavIcon(item.icon);
              return (
                <button
                  key={item.key}
                  onClick={() => { navigate(resolveMenuRoute(item.key, item.route || '/', location.pathname)); setSidebarOpen(false); }}
                  className="flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-md text-[10px] hover:bg-accent/50 transition-colors text-foreground/70"
                >
                  {Icon && <Icon className="w-4 h-4 flex-shrink-0 text-muted-foreground" />}
                  <span className="truncate w-full text-center leading-tight">{item.label}</span>
                </button>
              );
            })
          }
        </div>
      </div>

      {/* Navigation - scrollable */}
      <nav data-devzone="sidebar-nav" className="flex-1 p-4 space-y-2 overflow-y-auto overflow-x-hidden min-h-0">
        {currentCommunity && currentCommunityGroup ? (
          <>
            {/* Immersive community mode: favoris + récents (transverses), puis arbre de la communauté */}
            {favoritesAndRecents}

            {/* Community spaces tree */}
            <div data-devzone="sidebar-arbre" className="pt-1.5">
              <button
                onClick={() => navigate('/')}
                className="flex items-center gap-1 text-[11px] text-muted-foreground/60 hover:text-foreground mb-1.5 transition-colors px-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Toutes les communautés</span>
              </button>
              <div className="group flex items-center gap-1 pr-1 mb-2">
                <Link to={`/communities/${currentCommunity.id}`} className="flex items-center gap-2.5 hover:opacity-80 transition-opacity px-2 min-w-0 flex-1">
                  {currentCommunity.avatarUrl ? (
                    <img src={currentCommunity.avatarUrl} alt="" className="w-6 h-6 rounded-lg object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Building2 className="w-3.5 h-3.5 text-primary" />
                    </div>
                  )}
                  <span className="text-base font-bold text-foreground truncate">{currentCommunity.name}</span>
                  <CommunityBadge visibility={currentCommunity.visibility} role={currentCommunity.role} />
                </Link>
                {sidebarSpaceActions.canCreateIn(currentCommunity.id) && (
                  <button
                    onClick={() => sidebarSpaceActions.openCreate(currentCommunity.id)}
                    className={`${SIDEBAR_HOVER_BTN} opacity-100 md:opacity-0 md:group-hover:opacity-100`}
                    title="Nouvel espace"
                    aria-label="Nouvel espace dans la communauté"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                )}
                {(currentCommunity.role === 'OWNER' || currentCommunity.role === 'ADMIN_VIEW' || adminMode) && (
                  <RoleGuard role="OWNER">
                    <Link
                      to={`/communities/${currentCommunity.id}/settings`}
                      title="Paramètres"
                      aria-label="Paramètres de la communauté"
                      className={`${SIDEBAR_HOVER_BTN} opacity-100 md:opacity-0 md:group-hover:opacity-100`}
                    >
                      <Settings className="w-3 h-3" />
                    </Link>
                  </RoleGuard>
                )}
              </div>
              {currentCommunityGroup.spaceTree.length > 0 ? (
                currentCommunityGroup.spaceTree.map((node) => (
                  <SpaceTreeItem
                    key={node.id}
                    node={node}
                    level={0}
                    currentSpaceId={currentSpaceId}
                    expandedIds={expandedSpaceIds}
                    onToggle={toggleSpaceExpand}
                    favoriteIds={favoriteIdSet}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))
              ) : (
                <p className="text-[11px] text-muted-foreground/50 px-2">Aucun espace dans cette communauté.</p>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Global mode: full sidebar */}
            {favoritesAndRecents}

            {/* Personal spaces (authenticated only) */}
            {user && mySpaces.length > 0 && (
              <div data-devzone="sidebar-mes-espaces" className="pt-1.5 pb-1.5 border-b border-border/50">
                <div className="flex items-center justify-between px-2 mb-1">
                  <span className="text-base font-bold text-foreground">Mes espaces</span>
                </div>
                {mySpaces.map((space, i) => (
                  <Link
                    key={space.id}
                    id={i === 0 ? 'sidebar-first-space' : undefined}
                    to={spaceHref(space, communityContexts)}
                    className={`flex items-center gap-2 px-2 py-1 rounded-md transition-colors text-sm ${
                      currentSpaceId === space.id
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'hover:bg-accent/50'
                    }`}
                  >
                    <SpaceIcon avatarUrl={space.avatarUrl} defaultView={space.defaultView} communityId={space.communityId} />
                    <span className="truncate">{space.name}</span>
                  </Link>
                ))}
              </div>
            )}

            {/* Groupe de communautés affiché (groupes personnels) */}
            {user && sidebarCommunityIds.length > 0 && (
              <CommunityGroupSelector communityIds={sidebarCommunityIds} className="px-1 pt-1.5 pb-1" />
            )}

            {/* Communities with their spaces */}
            {filteredCommunityGroups.map(({ community, spaceTree }, groupIndex) => {
              const isExpanded = expandedCommunityIds.has(community.id);
              const spaceCount = (allSpaces || []).filter(s => s.type !== 'PERSONAL' && s.communityId === community.id).length;
              return (
                <CommunitySection
                  key={community.id}
                  community={community}
                  spaceTree={spaceTree}
                  isExpanded={isExpanded}
                  isActive={currentCommunityId === community.id}
                  spaceCount={spaceCount}
                  groupIndex={groupIndex}
                  onToggleExpand={toggleCommunityExpand}
                  currentSpaceId={currentSpaceId}
                  expandedSpaceIds={expandedSpaceIds}
                  onToggleSpace={toggleSpaceExpand}
                  mySpacesEmpty={mySpaces.length === 0}
                  favoriteIds={favoriteIdSet}
                  onToggleFavorite={handleToggleFavorite}
                />
              );
            })}

            {/* Independent group spaces (no community) */}
            {independentSpaces.length > 0 && (
              <div data-devzone="sidebar-autres-espaces" className="pt-1.5">
                <div className="flex items-center justify-between px-2 mb-1">
                  <span className="text-base font-bold text-foreground">Autres espaces</span>
                </div>
                {independentSpaces.map((node) => (
                  <SpaceTreeItem
                    key={node.id}
                    node={node}
                    level={0}
                    currentSpaceId={currentSpaceId}
                    expandedIds={expandedSpaceIds}
                    onToggle={toggleSpaceExpand}
                    favoriteIds={favoriteIdSet}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </nav>

      {/* Footer sidebar */}
      <div data-devzone="sidebar-footer" className="border-t border-border flex-shrink-0">
        {/* Menu Administration déplacé dans le header (ligne admin de GlobalNavBar, 2026-11-19) */}
        <div className="px-4 py-2">
          <span className="text-[10px] text-muted-foreground/50">
            MEP {new Date(__BUILD_DATE__).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>
    </>
  ) : visitorSidebarContent;

  // Flux d'authentification : toujours sans chrome (login, inscription...), qu'on soit connecté ou non.
  const authFlowRoutes = ['/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/invitation'];
  // Pages aussi accessibles aux visiteurs anonymes : sans chrome pour eux, mais chrome complet
  // (sidebar + bandeau) une fois connecté — sinon un utilisateur qui clique "Contact"/"Plan du site"
  // depuis le bandeau se retrouve bloqué sans nav pour en repartir (régression constatée 2026-07-15).
  const publicStandaloneRoutes = ['/sitemap', '/contact'];
  const isAuthPage = authFlowRoutes.includes(location.pathname)
    || (!user && (location.pathname === '/' || publicStandaloneRoutes.includes(location.pathname)));

  return (
    <div className="h-screen flex overflow-hidden relative">
      <DevZoneInspector />
      <HelpModeOverlay />
      {user && !isAuthPage && !showWelcome && <TouchHelpCard />}
      {user && !isAuthPage && !showWelcome && <NewFeatureOverlay />}
      {/* Mobile overlay */}
      {sidebarOpen && !isAuthPage && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - desktop: static resizable + collapsible, mobile: slide-over (hidden on auth pages) */}
      {!isAuthPage && <aside
        data-devzone="sidebar"
        className={`
          bg-muted border-r border-border flex flex-col flex-shrink-0 h-full
          fixed md:relative z-50 md:z-auto
          transition-transform duration-200 md:transition-[width] md:duration-200
          w-[85vw] max-w-[320px] md:max-w-none
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          md:translate-x-0
          ${sidebarCollapsed ? 'md:w-0 md:overflow-hidden md:border-r-0' : ''}
        `}
        style={sidebarCollapsed ? undefined : (sidebarOpen ? undefined : { width: sidebarWidth })}
      >
        {/* Resize handle (desktop only) */}
        <div
          className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/20 active:bg-primary/40 z-10 hidden md:block"
          onMouseDown={handleMouseDown}
        />
        {/* Mobile close button */}
        <button
          className="absolute top-3 right-3 p-1 rounded-md hover:bg-accent md:hidden z-20"
          onClick={() => setSidebarOpen(false)}
          title="Fermer le menu"
        >
          <X className="w-5 h-5" />
        </button>
        <SidebarDropContext.Provider value={{
          dropTargetId: sidebarDropTargetId,
          setDropTargetId: setSidebarDropTargetId,
          onDragOver: handleSidebarDragOver,
          onDragLeave: handleSidebarDragLeave,
          onDrop: handleSidebarDrop,
        }}>
          <SidebarSpaceActionsContext.Provider value={sidebarSpaceActions}>
            {sidebarContent}
          </SidebarSpaceActionsContext.Provider>
        </SidebarDropContext.Provider>
      </aside>}

      {/* Sidebar toggle — bouton centré sur le bord droit de la sidebar (desktop only) */}
      {!isAuthPage && (
        <button
          onClick={toggleSidebarCollapsed}
          title={sidebarCollapsed ? 'Afficher la sidebar' : 'Masquer la sidebar'}
          className="hidden md:flex fixed z-30 items-center justify-center w-6 h-10 bg-gray-400 text-white rounded-md shadow-sm hover:bg-gray-500 transition-all duration-200"
          style={{
            left: sidebarCollapsed ? 4 : sidebarWidth - 12,
            top: '50vh',
            transform: 'translateY(-50%)',
          }}
        >
          {sidebarCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col bg-background min-w-0">
        {/* Top header */}
        <header className="border-b border-border bg-muted flex flex-col flex-shrink-0 relative z-30">
          {/* Row 1: title + right controls */}
          <div
            data-devzone="header"
            className="flex items-stretch h-12 relative isolate"
          >
            {/* Cover image background */}
            {currentSpace?.coverUrl && (
              <div
                className="absolute inset-0 -z-10 bg-cover"
                style={{
                  backgroundImage: `url(${currentSpace.coverUrl})`,
                  backgroundPosition: `center ${currentSpace.coverPosition ?? 50}%`,
                }}
              />
            )}
            {currentSpace?.coverUrl && (
              <div className="absolute inset-0 -z-10 bg-card/80 backdrop-blur-sm" />
            )}
          {/* Left: hamburger + title + badges */}
          {/* min-w-0 flex-1 (pas flex-shrink-0) : le bloc titre rétrécit et tronque, l'avatar
              à droite reste toujours visible sur mobile (2026-10-10). */}
          <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1 px-4 md:px-5">
            {/* Hamburger menu (mobile) */}
            {!isAuthPage && (
              <button
                className="p-1 rounded-md hover:bg-accent md:hidden flex-shrink-0"
                onClick={() => setSidebarOpen(true)}
                title="Ouvrir le menu"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            {/* Vignettes communauté + espace (uniquement dans un espace) */}
            {currentSpace && (
              <>
                {currentSpace.community && (
                  <Link to={`/communities/${currentSpace.community.id}`} className="flex-shrink-0" title={currentSpace.community.name}>
                    {currentSpace.community.avatarUrl ? (
                      <img src={currentSpace.community.avatarUrl} alt={currentSpace.community.name} className="w-7 h-7 rounded object-cover ring-1 ring-border" />
                    ) : (
                      <div className="w-7 h-7 rounded bg-muted flex items-center justify-center ring-1 ring-border">
                        <Building2 className="w-4 h-4 text-muted-foreground" />
                      </div>
                    )}
                  </Link>
                )}
                <Link to={`/spaces/${currentSpace.id}`} className="flex-shrink-0" title={currentSpace.name}>
                  {currentSpace.avatarUrl ? (
                    <img src={currentSpace.avatarUrl} alt={currentSpace.name} className="w-7 h-7 rounded-full object-cover ring-1 ring-border" />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center ring-1 ring-border">
                      <FolderKanban className="w-4 h-4 text-muted-foreground" />
                    </div>
                  )}
                </Link>
              </>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  className="text-sm md:text-base font-semibold text-foreground truncate"
                  title={currentSpace?.description || undefined}
                >{getPageTitle()}</h2>
                {/* Boutons d'option du mode d'interface (réintroduits le 2026-09-27) : le mode part
                    du contexte de la communauté, surcharge manuelle tant qu'on reste dans la même
                    communauté (cf. stores/interfaceMode.ts). Masqués sur mobile (place). */}
                <div className="hidden sm:flex items-center gap-0.5 rounded-md border border-border p-0.5 flex-shrink-0">
                  {INTERFACE_MODES.map(m => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => chooseInterfaceMode(m.value)}
                      title={`${m.hint} — contexte de la communauté : ${INTERFACE_MODE_LABELS[contextInterfaceMode]}`}
                      className={`h-6 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                        interfaceMode === m.value
                          ? 'bg-primary text-primary-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              {currentSpace && (
                <div className="flex items-center gap-1 text-[11px] text-muted-foreground min-w-0">
                  {currentSpace.community && (
                    <>
                      <Link to={`/communities/${currentSpace.community.id}`} className="hover:text-foreground transition-colors inline-flex items-center gap-1 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" />
                        <span className="truncate">{currentSpace.community.name}</span>
                      </Link>
                      <ChevronRight className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" />
                    </>
                  )}
                  {currentSpace.parent && (
                    <>
                      <Link to={`/spaces/${currentSpace.parent.id}`} className="hover:text-foreground transition-colors truncate">
                        {currentSpace.parent.name}
                      </Link>
                      <ChevronRight className="w-3 h-3 text-muted-foreground/50 flex-shrink-0" />
                    </>
                  )}
                  <span className="truncate font-medium text-foreground/70">{currentSpace.name}</span>
                </div>
              )}
            </div>
          </div>

          {/* Right: Quick add + Recherche + Notifications + Profil */}
          <div className="flex items-center gap-2 flex-shrink-0 px-4 md:px-5">
            {user && !currentSpaceId && mySpaces.length > 0 && (
              <button
                onClick={() => {
                  useViewModeStore.getState().setMode('list');
                  navigate(`/spaces/${mySpaces[0].id}?newItem=true`);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${ACTION_COLOR.add}`}
                title="Ajouter un item dans mon espace personnel"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Nouvel item</span>
              </button>
            )}
            {/* Champ de recherche global retiré : la page /search (bouton Recherche
                du bandeau) est l'unique point d'entrée, avec ses filtres. */}
            {user ? (
              <>
                <LiveSessionsButton />
                <NotificationBell />
                {/* Raccourcis déplacés depuis le bandeau (GlobalNavBar) le 2026-08-31 :
                    Mode admin / Mode dev (compact, gatés admin), Déconnexion, puis "Retourner à"
                    éventuel. Mode admin / Mode dev visibles aussi en responsive (bug 2026-11-19) ;
                    Déconnexion et "Retourner à" desktop uniquement (mobile : grille sidebar + modale profil). */}
                <div className="flex items-center gap-0.5 flex-shrink-0">
                  <AdminModeToggle variant="compact" />
                  <DevModeToggle variant="compact" />
                </div>
                <div className="hidden md:flex items-center gap-0.5 flex-shrink-0">
                  <button
                    onClick={handleLogout}
                    title="Déconnexion"
                    className="inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap flex-shrink-0 text-destructive hover:bg-accent/60"
                  >
                    <LogOut className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="hidden lg:inline">Déconnexion</span>
                  </button>
                  {resumeInfo && (
                    <button
                      onClick={handleResume}
                      title={`Retourner à ${resumeInfo.label}`}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded text-xs font-medium transition-colors whitespace-nowrap flex-shrink-0 bg-blue-600 text-white dark:bg-blue-500 hover:bg-blue-700 dark:hover:bg-blue-600 animate-pulse"
                    >
                      <RotateCcw className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="hidden lg:inline">Retourner à {resumeInfo.label}</span>
                    </button>
                  )}
                </div>
                <button
                  onClick={() => setIsProfileOpen(true)}
                  title="Profil"
                  className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-accent transition-colors flex-shrink-0 max-w-[160px]"
                >
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.name} className="w-6 h-6 rounded-full object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-muted border border-border flex items-center justify-center flex-shrink-0">
                      <User className="w-3 h-3 text-muted-foreground" />
                    </div>
                  )}
                  <span className="text-sm font-medium truncate hidden sm:block">{user.name}</span>
                </button>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <Link to="/login" className="text-sm font-medium bg-primary text-primary-foreground px-3 py-1.5 rounded-md hover:bg-primary/90 transition-colors">Connexion</Link>
                <Link to="/register" className="text-sm text-muted-foreground hover:text-foreground transition-colors">S'inscrire</Link>
              </div>
            )}
          </div>
          </div>{/* end row 1 */}

          {/* Row 2: Global navigation bar */}
          {!isAuthPage && <GlobalNavBar />}
        </header>

        {/* Page content */}
        <main data-devzone="contenu" className="flex-1 flex flex-col min-h-0 overflow-auto">
          <Outlet />
        </main>
      </div>

      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        user={user}
      />

      <WelcomeModal
        isOpen={showWelcome && !!user && !isAuthPage}
        onClose={closeWelcome}
        onStartTour={startTour}
      />

      {/* Élément glissé sur un espace de la sidebar : Déplacer (par défaut) ou Dupliquer — hors de l'<aside> */}
      <CrossSpaceDropDialog
        drop={pendingSidebarDrop}
        onClose={() => setPendingSidebarDrop(null)}
        onChoose={(mode) => {
          const d = pendingSidebarDrop!;
          setPendingSidebarDrop(null);
          dragMoveMutation.mutate({ itemId: d.itemId, sourceSpaceId: d.sourceSpaceId, targetSpaceId: d.targetSpaceId, mode });
        }}
      />
      {/* Modales des actions d'espace de la sidebar — hors de l'<aside> (transform → fixed cassé) */}
      <CreateSpaceModal
        isOpen={!!createSpaceTarget}
        onClose={() => setCreateSpaceTarget(null)}
        communityId={createSpaceTarget?.communityId ?? null}
        defaultParentId={createSpaceTarget?.parentId}
      />
      <MoveSpaceModal isOpen={!!moveSpaceTarget} onClose={() => setMoveSpaceTarget(null)} space={moveSpaceTarget} />
      {deleteSpaceTarget && (
        <SpaceDeleteConfirmModal
          isOpen
          onClose={() => setDeleteSpaceTarget(null)}
          onConfirm={confirmSidebarDelete}
          spaceId={deleteSpaceTarget.id}
          spaceName={deleteSpaceTarget.name}
          isPending={deleteSpaceMutation.isPending}
        />
      )}

    </div>
  );
}
