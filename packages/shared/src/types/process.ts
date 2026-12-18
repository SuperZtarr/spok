/*
 * Types du canevas d'un élément Process (type d'item PROCESS, 2026-11-21) ou Schéma (SCHEMA, 2026-12-03 : grouping
 * 'containers' — un parent posé entoure ses enfants posés, positions absolues, container / width / height sur la
 * place) : places et couloirs d'éléments de tous
 * espaces, résolus par l'API (GET /spaces/:spaceId/items/:id/process, routes/item-process.ts).
 * Règles de lecture (comme un bloc d'Article) : un élément n'est montré que si la personne qui l'a posé (addedById) peut
 * encore le lire ; sinon available=false et item=null (rien du contenu n'est envoyé, seul itemId sert de clé).
 * Le lecteur voit le contenu sans accès à l'élément source : spaceId seulement si canOpen.
 * Question posée sur le canevas : question.options (réponses possibles) — refItemId seulement si l'élément visé est
 * lui-même montré sur le canevas (branche dessinée du losange vers lui), chosenOptionId = réponse retenue.
 * Places multiples (2026-12-09) : sur un Process, un élément peut avoir plusieurs places (ProcessNodeView.id) ; sur un
 * Schéma, une seule. Une relation se dessine entre les deux exemplaires les plus proches (process-utils, web).
 */
import type { ItemType } from './item.js';

export type ProcessQuestionOption = { id: string; label: string; refItemId: string | null };

export type ProcessQuestionView = {
  options: ProcessQuestionOption[];
  /** Réponse retenue (question tranchée), sinon null */
  chosenOptionId: string | null;
  decided: boolean;
};

export type ProcessItemView = {
  id: string;
  type: ItemType;
  title: string;
  status: string | null;
  statusLabel: string | null;
  priority: number | null;
  dueDate: string | null;
  /** Parent, s'il est lui aussi montré sur le canevas (sinon null) */
  parentId: string | null;
  canOpen: boolean;
  canEdit: boolean;
  /** Espace de l'élément, seulement si canOpen */
  spaceId: string | null;
  question: ProcessQuestionView | null;
};

export type ProcessNodeView = {
  /** Identifiant de la place (2026-12-09) : un élément peut être posé plusieurs fois sur un Process */
  id: string;
  itemId: string;
  x: number;
  y: number;
  laneId: string | null;
  /** Schéma : conteneur même sans enfant posé ; taille choisie du conteneur (null = par défaut) */
  container: boolean;
  width: number | null;
  height: number | null;
  available: boolean;
  item: ProcessItemView | null;
};

export type ProcessLaneView = {
  id: string;
  itemId: string;
  position: number;
  x: number | null;
  y: number | null;
  available: boolean;
  item: ProcessItemView | null;
};

/** Relation entre deux éléments montrés sur le canevas (places ou couloirs) */
export type ProcessRelationView = {
  id: string;
  fromItemId: string;
  toItemId: string;
  type: string;
  label: string | null;
};

export type ProcessCanvasView = {
  processId: string;
  spaceId: string;
  /** Regroupement du canevas, tiré du registre des types (canvasGrouping) : couloirs (Process) ou conteneurs (Schéma) */
  grouping: 'lanes' | 'containers';
  canEditProcess: boolean;
  nodes: ProcessNodeView[];
  lanes: ProcessLaneView[];
  relations: ProcessRelationView[];
};
