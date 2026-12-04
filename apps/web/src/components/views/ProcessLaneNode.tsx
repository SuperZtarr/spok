/*
 * ProcessLaneNode — nœud de groupe xyflow d'un couloir (flux) de la vue Process : bande horizontale nommée par un
 * item de l'espace, où l'on range visuellement des items (les membres ont parentId = id du couloir, x/y relatifs).
 * Titre à gauche (LANE_HEADER_WIDTH) : chevron = replier / déplier (préférence locale, items masqués, compteur ;
 * replié = petite boîte LANE_COLLAPSED_WIDTH × LANE_COLLAPSED_HEIGHT, réduite en hauteur ET en longueur) ;
 * clic sur le nom = fiche de l'item ; menu Lire (fiche en lecture, registre itemActions) / Monter / Descendre / Retirer le couloir.
 * Poignées entrée (gauche) / sortie (droite), reliables si canEdit : les liens vers l'item du couloir (ou vers un
 * membre d'un couloir replié) s'y rattachent ; en tirer une crée une relation avec l'item du couloir (sous-processus).
 * La bande n'est ni déplaçable ni reliable ; sa taille vient de computeLaneLayout (ProcessView).
 * Clics : xyflow rend ce nœud transparent aux clics (pointer-events: none) ; seule la zone de titre les réactive
 * (pointer-events: auto) — ne pas le retirer, sinon le titre et son menu deviennent inaccessibles (bug 2026-10-21).
 * data-lane-body : repère du corps de bande, lu par le double-clic de ProcessView (nouvelle note dans le couloir).
 * Élément Process (2026-11-21) : l'élément du couloir peut venir d'un autre espace (CanvasItem) — « Lire » et le clic
 * sur le nom seulement si le lecteur peut l'ouvrir ; indisponible → nom « Élément indisponible », non cliquable.
 * Conteneur (canevas Schéma, data.container, 2026-12-03) : même nœud, rectangle libre — titre en haut
 * (CONTAINER_HEADER_HEIGHT), redimensionnable par ses coins et bords en composition (NodeResizer → onResize, taille
 * enregistrée avec la position), pas de Monter / Descendre ; le nœud suit la taille xyflow (100 %).
 */
import { memo } from 'react';
import { Handle, NodeResizer, Position, type NodeProps, type Node } from '@xyflow/react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, X } from 'lucide-react';
import { itemAction } from '../../constants/itemActions';
import { ItemActionMenu, type ItemActionGroup } from '../ui/ItemActionMenu';
import { CONTAINER_HEADER_HEIGHT, LANE_HEADER_WIDTH, type CanvasItem } from './process-utils';

export type ProcessLaneData = {
  laneId: string;
  item: CanvasItem;
  width: number;
  height: number;
  colorIndex: number;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
  /** Replié : titre seul, items masqués (leurs liens sont rattachés au couloir) — préférence locale */
  collapsed: boolean;
  memberCount: number;
  onToggleCollapse: (laneId: string) => void;
  /** Ouvre la fiche de l'élément du couloir (titre : ouverture par défaut ; menu « Lire » : mode 'read') */
  onOpen?: (itemId: string, mode?: 'read' | 'edit') => void;
  onMoveUp: (laneId: string) => void;
  onMoveDown: (laneId: string) => void;
  onRemove: (laneId: string) => void;
  /** Conteneur de Schéma (rectangle libre redimensionnable) plutôt que couloir de Process */
  container?: boolean;
  /** Taille minimale du conteneur : englobe ses membres */
  minWidth?: number;
  minHeight?: number;
  /** Fin de redimensionnement d'un conteneur : position (le bord gauche ou haut a pu bouger) et taille, absolues */
  onResize?: (laneId: string, box: { x: number; y: number; width: number; height: number }) => void;
};

export type ProcessLaneFlowNode = Node<ProcessLaneData, 'lane'>;

const LANE_COLORS = [
  { fill: 'rgba(99,102,241,0.06)', stroke: 'rgba(99,102,241,0.35)' },
  { fill: 'rgba(16,185,129,0.06)', stroke: 'rgba(16,185,129,0.35)' },
  { fill: 'rgba(245,158,11,0.07)', stroke: 'rgba(245,158,11,0.40)' },
  { fill: 'rgba(239,68,68,0.05)', stroke: 'rgba(239,68,68,0.30)' },
  { fill: 'rgba(168,85,247,0.06)', stroke: 'rgba(168,85,247,0.35)' },
];

function ProcessLaneNodeComponent({ data }: NodeProps<ProcessLaneFlowNode>) {
  const { laneId, item, width, height, colorIndex, canEdit, isFirst, isLast, collapsed, memberCount, onToggleCollapse, onOpen, onMoveUp, onMoveDown, onRemove,
    container = false, minWidth, minHeight, onResize } = data;
  const word = container ? 'conteneur' : 'couloir';
  const color = LANE_COLORS[colorIndex % LANE_COLORS.length];

  const groups: ItemActionGroup[] = [
    ...(item.canOpen ? [{ actions: [itemAction('read', () => onOpen?.(item.id, 'read'), { id: 'lane-open' })] }] : []),
    ...(canEdit ? [{
      actions: [
        // Ordre d'empilement : couloirs seulement (un conteneur se place librement)
        ...(container ? [] : [
          { id: 'lane-up', label: 'Monter', icon: ArrowUp, onClick: () => onMoveUp(laneId), disabled: isFirst },
          { id: 'lane-down', label: 'Descendre', icon: ArrowDown, onClick: () => onMoveDown(laneId), disabled: isLast },
        ]),
        { id: 'lane-remove', label: `Retirer le ${word}`, icon: X, onClick: () => onRemove(laneId), variant: 'danger' as const },
      ],
    }] : []),
  ];

  // Poignées reliables (si canEdit) : entrée à gauche, sortie à droite — même aspect que celles d'un item ;
  // pointer-events auto car la bande est transparente aux clics
  const handleClass = `!w-2.5 !h-2.5 !bg-slate-400 !border-white ${canEdit ? '' : '!opacity-0'}`;
  const handleStyle = { pointerEvents: (canEdit ? 'auto' : 'none') as 'auto' | 'none' };

  return (
    <div
      className={`relative flex rounded-lg ${container ? 'flex-col' : ''}`}
      // Conteneur : suit la taille du nœud xyflow (modifiée en direct par le redimensionnement)
      style={{ width: container ? '100%' : width, height: container ? '100%' : height, background: color.fill, border: `1px solid ${color.stroke}` }}
      // Repères littéraux (lus par les tests de l'aide) : conteneur de Schéma ou couloir de Process
      {...(container
        ? { 'data-tour': 'schema-container', 'data-help-zone': 'process:conteneur' }
        : { 'data-tour': 'process-lane', 'data-help-zone': 'process:couloir' })}
    >
      {container && (
        <NodeResizer
          isVisible={canEdit && !collapsed}
          minWidth={minWidth}
          minHeight={minHeight}
          color={color.stroke}
          // Le nœud est transparent aux clics : les poignées les réactivent
          handleStyle={{ pointerEvents: 'auto', width: 8, height: 8 }}
          lineStyle={{ pointerEvents: 'auto' }}
          onResizeEnd={(_e, p) => onResize?.(laneId, { x: p.x, y: p.y, width: p.width, height: p.height })}
        />
      )}
      {/* Entrée (gauche) et sortie (droite) du sous-processus : un lien vers l'item du couloir y arrive, un lien qui
          en part (ou d'un item d'un couloir replié) en sort ; tirer depuis / vers elles crée une relation avec l'item
          du couloir (ProcessView traduit lane-<id> en itemId) */}
      <Handle type="target" position={Position.Left} className={handleClass} style={handleStyle} isConnectable={canEdit} data-tour="process-lane-entry" />
      <Handle type="source" position={Position.Right} className={handleClass} style={handleStyle} isConnectable={canEdit} />

      <div
        // process-lane-handle : poignée de déplacement du couloir (dragHandle xyflow) ; les boutons sont en nodrag
        className={`process-lane-handle ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} flex ${collapsed || container ? 'items-center' : 'items-start'} gap-1 px-2 ${container ? '' : 'py-2'} flex-shrink-0`}
        // xyflow met pointer-events: none sur un nœud ni sélectionnable ni déplaçable : seul le titre les réactive
        // (la bande reste transparente aux clics → déplacement de la vue et double-clic du canevas intacts)
        style={{
          // Replié : la boîte entière est le titre (réduite en hauteur et en longueur)
          // Conteneur : bande de titre en haut, sur toute la largeur
          width: collapsed || container ? '100%' : LANE_HEADER_WIDTH,
          ...(container ? { height: collapsed ? '100%' : CONTAINER_HEADER_HEIGHT } : {}),
          ...(collapsed ? {} : container ? { borderBottom: `1px solid ${color.stroke}` } : { borderRight: `1px solid ${color.stroke}` }),
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          onClick={() => onToggleCollapse(laneId)}
          className="nodrag h-4 w-4 flex items-center justify-center flex-shrink-0 rounded text-muted-foreground hover:bg-background hover:text-foreground"
          aria-label={collapsed ? `Déplier le ${word}` : `Replier le ${word}`}
          aria-expanded={!collapsed}
          data-tour="process-lane-collapse"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => { if (item.canOpen) onOpen?.(item.id); }}
          disabled={!item.canOpen}
          className={`nodrag flex-1 min-w-0 text-left text-xs font-semibold leading-snug break-words ${item.canOpen ? 'hover:underline' : 'cursor-default'} ${item.available ? '' : 'italic text-muted-foreground'} ${collapsed || container ? 'truncate' : 'line-clamp-3'}`}
        >
          {item.title || 'Sans titre'}
          {collapsed && memberCount > 0 && <span className="ml-1 font-normal text-muted-foreground">({memberCount})</span>}
        </button>
        <div className="nodrag flex-shrink-0">
          <ItemActionMenu groups={groups} triggerClassName="p-0.5 rounded hover:bg-accent" tourId="process-lane-menu" triggerLabel={`Actions du ${word}`} />
        </div>
      </div>
      {!collapsed && <div className="flex-1" data-lane-body={laneId} />}
    </div>
  );
}

export const ProcessLaneNode = memo(ProcessLaneNodeComponent);
