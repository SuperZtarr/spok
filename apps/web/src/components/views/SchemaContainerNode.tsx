/*
 * SchemaContainerNode — nœud xyflow d'un conteneur du canevas Schéma (2026-12-04) : un élément posé dont des enfants
 * sont posés (ou marqué conteneur), dessiné en rectangle qui les entoure (enfants xyflow : parentId = id de l'élément,
 * positions relatives ; plusieurs niveaux possibles). Calcul des tailles et des places : schema-utils.ts.
 * - Titre en haut (CONTAINER_HEADER_HEIGHT) : poignée de déplacement (dragHandle .schema-container-handle, le contenu
 *   suit), chevron = replier / déplier (préférence locale), clic sur le nom = fiche si le lecteur peut l'ouvrir, menu ⋯
 *   (groupes fournis par ProcessView : Lire, Concrétiser, Ne plus être un conteneur, Retirer du schéma).
 * - Redimensionnable en composition (NodeResizer, jamais sous minWidth / minHeight = contenu) → onResize(id, boîte
 *   relative au conteneur parent, comme la position xyflow).
 * - Poignées entrée (gauche) / sortie (droite) : une relation se tire depuis / vers l'élément du conteneur lui-même.
 * - Le corps est transparent aux clics (pointer-events: none sur le nœud) : déplacement de la vue et double-clic du
 *   canevas intacts ; seuls le titre et les poignées les réactivent. data-schema-container-body : repère du corps, lu
 *   par le double-clic de ProcessView (nouvel élément créé dans le conteneur).
 */
import { memo } from 'react';
import { Handle, NodeResizer, Position, type NodeProps, type Node } from '@xyflow/react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { ItemActionMenu, type ItemActionGroup } from '../ui/ItemActionMenu';
import { CONTAINER_HEADER_HEIGHT } from './schema-utils';
import type { CanvasItem } from './process-utils';

export type SchemaContainerData = {
  item: CanvasItem;
  depth: number;
  canEdit: boolean;
  collapsed: boolean;
  /** Descendants masqués quand il est replié */
  memberCount: number;
  dimmed: boolean;
  menuGroups: ItemActionGroup[];
  minWidth: number;
  minHeight: number;
  onToggleCollapse: (itemId: string) => void;
  onOpen: (itemId: string) => void;
  onResize: (itemId: string, box: { x: number; y: number; width: number; height: number }) => void;
};

export type SchemaContainerFlowNode = Node<SchemaContainerData, 'container'>;

// Teinte selon la profondeur : un sous-conteneur se distingue de son parent
const COLORS = [
  { fill: 'rgba(6,182,212,0.06)', stroke: 'rgba(6,182,212,0.45)' },
  { fill: 'rgba(99,102,241,0.06)', stroke: 'rgba(99,102,241,0.40)' },
  { fill: 'rgba(16,185,129,0.06)', stroke: 'rgba(16,185,129,0.40)' },
  { fill: 'rgba(245,158,11,0.07)', stroke: 'rgba(245,158,11,0.45)' },
];

function SchemaContainerNodeComponent({ data }: NodeProps<SchemaContainerFlowNode>) {
  const { item, depth, canEdit, collapsed, memberCount, dimmed, menuGroups, minWidth, minHeight, onToggleCollapse, onOpen, onResize } = data;
  const color = COLORS[depth % COLORS.length];
  const handleClass = `!w-2.5 !h-2.5 !bg-slate-400 !border-white ${canEdit ? '' : '!opacity-0'}`;
  const handleStyle = { pointerEvents: (canEdit ? 'auto' : 'none') as 'auto' | 'none' };

  return (
    <div
      className="relative flex flex-col rounded-lg"
      style={{ width: '100%', height: '100%', background: color.fill, border: `1px solid ${color.stroke}`, opacity: dimmed ? 0.35 : 1 }}
      data-tour="schema-container"
      data-help-zone="process:conteneur"
    >
      <NodeResizer
        isVisible={canEdit && !collapsed}
        minWidth={minWidth}
        minHeight={minHeight}
        color={color.stroke}
        // Le nœud est transparent aux clics : les poignées les réactivent
        handleStyle={{ pointerEvents: 'auto', width: 8, height: 8 }}
        lineStyle={{ pointerEvents: 'auto' }}
        onResizeEnd={(_e, p) => onResize(item.id, { x: p.x, y: p.y, width: p.width, height: p.height })}
      />
      <Handle type="target" position={Position.Left} className={handleClass} style={handleStyle} isConnectable={canEdit} />
      <Handle type="source" position={Position.Right} className={handleClass} style={handleStyle} isConnectable={canEdit} />
      <div
        // schema-container-handle : poignée de déplacement (dragHandle xyflow) ; boutons en nodrag
        className={`schema-container-handle ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''} flex items-center gap-1 px-2 flex-shrink-0`}
        style={{
          height: collapsed ? '100%' : CONTAINER_HEADER_HEIGHT,
          borderBottom: collapsed ? 'none' : `1px solid ${color.stroke}`,
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          onClick={() => onToggleCollapse(item.id)}
          className="nodrag h-4 w-4 flex items-center justify-center flex-shrink-0 rounded text-muted-foreground hover:bg-background hover:text-foreground"
          aria-label={collapsed ? 'Déplier le conteneur' : 'Replier le conteneur'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => { if (item.canOpen) onOpen(item.id); }}
          disabled={!item.canOpen}
          className={`nodrag flex-1 min-w-0 text-left text-xs font-semibold truncate ${item.canOpen ? 'hover:underline' : 'cursor-default'} ${item.available ? '' : 'italic text-muted-foreground'}`}
        >
          {item.title || 'Sans titre'}
          {collapsed && memberCount > 0 && <span className="ml-1 font-normal text-muted-foreground">({memberCount})</span>}
        </button>
        {menuGroups.length > 0 && (
          <div className="nodrag flex-shrink-0">
            <ItemActionMenu groups={menuGroups} triggerClassName="p-0.5 rounded hover:bg-accent" triggerLabel="Actions du conteneur" />
          </div>
        )}
      </div>
      {!collapsed && <div className="flex-1" data-schema-container-body={item.id} />}
    </div>
  );
}

export const SchemaContainerNode = memo(SchemaContainerNodeComponent);
