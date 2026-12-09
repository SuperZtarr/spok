/* Aide utilisateur de la page d'administration « Audit » (/admin/audit-logs, AuditLogsPage), écrite en éléments d'aide (help/elements.ts) : un texte par fonction, repris par le
   « ? » (PageHelpButton), le tour et le mode Aide. Rappels fonctionnels (hints, via pageHint) décrivant l'effet réel côté API : à revérifier à chaque évolution des routes
   /admin. Registre help/pageHelp.ts. Restauration et corbeille du stockage (2026-11-26) : délai du registre shared.
   Restaurer le batch d'un espace supprimé : liens recréés (bug cmxax2ua500ngdrrwpyde9o2u, 2026-12-09). */
import { STORAGE_TRASH_GRACE_DAYS } from '@spok/shared';
import type { HelpEntry } from '../../help/types';
import { elementTourSteps, helpFromElements, type HelpElements } from '../../help/elements';

const elements: HelpElements = {
  maintenance: {
    title: 'Maintenance',
    short: 'Purger les entrées anciennes ou en trop.',
    text: 'Purger les entrées anciennes ou en trop. Irréversible : l\'historique effacé ne pourra plus servir à restaurer.',
    target: '[data-tour="admin-audit-maintenance"]',
    side: 'left',
  },
  journal: {
    title: 'Le journal',
    short: 'Les entrées, regroupées par opération.',
    text: 'Les entrées, regroupées par opération. Une suppression se restaure ligne par ligne, ou par opération entière (« Restaurer le batch ») ; une modification se défait champ par champ.',
    target: '[data-tour="admin-audit-list"]',
    side: 'top',
  },
};

const derived = helpFromElements(elements);

export const help: HelpEntry = {
  title: 'Audit',
  summary: 'Le journal de toutes les modifications de SPOK (créations, modifications, déplacements, suppressions), avec restauration.',
  ...derived,
  hints: {
    ...derived.hints,
    purge: 'Purger : supprime définitivement les entrées plus anciennes que le nombre de jours indiqué. Irréversible — elles ne pourront plus servir à restaurer.',
    purgeOverflow: 'Purger l\'excédent : garde les entrées les plus récentes jusqu\'au seuil et supprime définitivement les autres. Irréversible.',
    restore: `Restaurer : recrée l'élément, l'espace ou la communauté supprimé à partir de cette entrée. Un élément revient avec ses contenus ; ses fichiers sont sortis de la corbeille du stockage s'ils y sont encore (${STORAGE_TRASH_GRACE_DAYS} jours après la suppression), sinon ils sont perdus et ne reviennent pas.`,
    restoreUpdate: 'Restaurer : choisir les champs à remettre à leur valeur d\'avant cette modification.',
    restoreBatch: "Restaurer le batch : recrée toutes les suppressions de cette opération (ex. un espace et ses éléments), communautés puis espaces puis éléments, puis leurs relations. Un espace revient avec ses membres et ses tags ; ses éléments avec leurs tags, références externes, contributions et réactions, options et votes de Question, blocs d'Article et places des Process. Ce qui renvoie à un utilisateur, un tag ou un élément disparu entre-temps n'est pas recréé (signalé dans le résultat). Les suppressions antérieures au 9 décembre 2026 n'ont gardé que les éléments et leurs contenus.",
  },
  tour: [
    {
      popover: {
        title: 'Audit',
        description: 'Qui a fait quoi, quand — et comment revenir en arrière.',
      },
    },
    ...elementTourSteps('admin-audit', elements),
  ],
};
