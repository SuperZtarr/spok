/* Registre de l'aide des vues : une fiche par ViewMode (Record strict — TS échoue si une vue manque).
   Fiches dans ./<vue>.help.ts, à côté des vues. Couverture (tour non vide) contrôlée par help/coverage.test.ts.
   chronology (2026-12-18) : vue Frise chronologique (ChronologyView). spaceDashboard (2026-12-18) : Vue d'ensemble d'un espace.
   contents (2026-12-20) : vue Contenus, toutes les sortes de contenus (ContentsView).
   tags (2026-11-11) : vue Tags (TagsView) ; bugs retirée le même jour. overview (vue Présentation) supprimée le 2026-11-13 :
   la présentation d'un espace est la page SpaceOverviewPage (/spaces/:id/overview, fiche pages/help/space-overview.help.ts). */
import type { ViewMode } from '../../../stores/viewMode';
import type { HelpEntry } from '../../../help/types';
import { help as list } from './list.help';
import { help as tree } from './tree.help';
import { help as kanban } from './kanban.help';
import { help as text } from './text.help';
import { help as planning } from './planning.help';
import { help as timeline } from './timeline.help';
import { help as calendar } from './calendar.help';
import { help as types } from './types.help';
import { help as mindmap } from './mindmap.help';
import { help as graph } from './graph.help';
import { help as sunburst } from './sunburst.help';
import { help as relations } from './relations.help';
import { help as bubble } from './bubble.help';
import { help as radialTree } from './radialTree.help';
import { help as treemap } from './treemap.help';
import { help as chord } from './chord.help';
import { help as burndown } from './burndown.help';
import { help as cfd } from './cfd.help';
import { help as crossTable } from './crossTable.help';
import { help as ego } from './ego.help';
import { help as loupe } from './loupe.help';
import { help as heatmap } from './heatmap.help';
import { help as priority } from './priority.help';
import { help as members } from './members.help';
import { help as links } from './links.help';
import { help as todo } from './todo.help';
import { help as documents } from './documents.help';
import { help as articles } from './articles.help';
import { help as thread } from './thread.help';
import { help as contents } from './contents.help';
import { help as images } from './images.help';
import { help as recent } from './recent.help';
import { help as pert } from './pert.help';
import { help as processHelp } from './process.help';
import { help as tagsHelp } from './tags.help';
import { help as chronology } from './chronology.help';
import { help as spaceDashboard } from './spaceDashboard.help';

export const VIEW_HELP: Record<ViewMode, HelpEntry> = {
  list: list,
  tree: tree,
  kanban: kanban,
  text: text,
  planning: planning,
  timeline: timeline,
  calendar: calendar,
  types: types,
  mindmap: mindmap,
  graph: graph,
  sunburst: sunburst,
  relations: relations,
  bubble: bubble,
  radialTree: radialTree,
  treemap: treemap,
  chord: chord,
  burndown: burndown,
  cfd: cfd,
  crossTable: crossTable,
  ego: ego,
  loupe: loupe,
  heatmap: heatmap,
  priority: priority,
  members: members,
  links: links,
  todo: todo,
  documents: documents,
  articles: articles,
  thread: thread,
  contents: contents,
  images: images,
  recent: recent,
  pert: pert,
  process: processHelp,
  tags: tagsHelp,
  chronology: chronology,
  spaceDashboard: spaceDashboard,
};
