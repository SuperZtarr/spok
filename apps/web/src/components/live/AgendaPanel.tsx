/*
 * AgendaPanel — préparation d'une séance : lignes ordonnées (vignette image/schéma, titre, espace source, présentateur,
 * « présenté à HH:MM »). La vignette (thumbnailUrl) : l'animateur les reçoit toutes, un présentateur seulement
 * celles de ses lignes, un participant aucune (filtré par l'API) — afficher la vignette seulement si présente.
 * Animateur/présentateurs : Afficher (séance LIVE). Flèches ↑/↓ retirées (demande Thomas 2026-12-04, place pour les
 * titres) : l'ordre ne se règle plus depuis l'interface (route /agenda/order et agendaOrder.ts conservés).
 * Tout le monde, séance non terminée : Retirer (sa ligne ; l'animateur, toutes). Les participants n'ont pas Afficher.
 * compact = version resserrée pour la fenêtre en direct.
 * « Ajouter des éléments » (tout membre de la séance, séance non terminée, aussi quand la préparation est vide —
 * demande Thomas 2026-11-04) : AddAgendaItemsDialog ; infobulle dans live-window.help.ts (hints). Bouton bleu de la
 * famille « ajout » (ACTION_BUTTON_CLASS.add, constants/actionColors.ts — 2026-12-04).
 * Phrase d'explication en tête (hors compact) : hints.agenda de live-session.help.ts (l'explication du bouton
 * « Préparation » du bandeau est ici, pas en infobulle — décision Thomas 2026-10-28).
 * Les lignes sont des liens vers les sources : rien n'est copié avant « Afficher ».
 * Libellés affichés : « préparation » (anciennement « programme », renommé 2026-10-11).
 */
import { useState } from 'react';
import { ListPlus, Play, X } from 'lucide-react';
import type { LiveSessionState } from '@spok/shared';
import { useAuthStore } from '../../stores/auth';
import type { LiveSessionHandle } from '../../hooks/useLiveSession';
import { HelpHint } from '../../help/HelpHint';
import { PAGE_HELP } from '../../help/pageHelp';
import { pageHint } from '../../help/pageHint';
import { AddAgendaItemsDialog } from './AddAgendaItemsDialog';
import { ACTION_BUTTON_CLASS } from '../../constants/actionColors';

const time = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

interface Props { state: LiveSessionState; live: LiveSessionHandle; compact?: boolean }

export function AgendaPanel({ state, live, compact }: Props) {
  const userId = useAuthStore((s) => s.user?.id) ?? '';
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const isHost = state.myRole === 'HOST';
  const canAdd = state.session.status !== 'ENDED';
  const canDisplay = state.myRole !== 'PARTICIPANT' && state.session.status === 'LIVE';
  const agenda = state.agenda;
  // Colonne de vignettes seulement si au moins une ligne en a une (titres alignés entre eux)
  const anyThumbnail = agenda.some((a) => a.thumbnailUrl);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); }
  };

  const addButton = canAdd && (
    <>
      <HelpHint text={PAGE_HELP['live-window'].hints?.addAgendaItems} className="inline-flex">
        <button type="button" className={ACTION_BUTTON_CLASS.add} onClick={() => setAdding(true)}>
          <ListPlus className="w-3.5 h-3.5" /> Ajouter des éléments
        </button>
      </HelpHint>
      {adding && <AddAgendaItemsDialog state={state} live={live} onClose={() => setAdding(false)} />}
    </>
  );

  if (agenda.length === 0) {
    return (
      <div className={`space-y-2 ${compact ? 'p-2' : 'p-3'}`}>
        <p className="text-sm text-muted-foreground">
          Préparation vide.{canAdd && ' Ajoutez des éléments ci-dessous ou depuis le menu d\'un élément (« Ajouter à la préparation »).'}
        </p>
        {addButton}
      </div>
    );
  }

  return (
    <div className={compact ? 'p-2' : 'p-3'}>
      {!compact && <p className="text-xs text-muted-foreground mb-1">{pageHint('live-session', 'agenda')}</p>}
      {addButton && <div className="mb-1">{addButton}</div>}
      {error && <p className="text-xs text-red-600 mb-1">{error}</p>}
      <ol className={`divide-y divide-border text-sm overflow-auto ${compact ? 'max-h-full' : 'max-h-96'}`}>
        {agenda.map((a, i) => {
          const canRemove = canAdd && (isHost || a.presenter.id === userId);
          return (
            <li key={a.id} className={`flex items-center gap-2 py-1.5 ${a.presentedAt ? 'opacity-60' : ''}`}>
              <span className="w-5 text-right text-muted-foreground tabular-nums">{i + 1}.</span>
              {/* Vignette de l'image / du schéma source (null pour les participants : jamais d'URL source chez eux) */}
              {anyThumbnail && (
                <span className={`shrink-0 rounded border bg-muted overflow-hidden ${compact ? 'w-6 h-6' : 'w-8 h-8'}`}>
                  {a.thumbnailUrl && (
                    <img src={a.thumbnailUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
                  )}
                </span>
              )}
              <span className="flex-1 min-w-0">
                <span className="block truncate font-medium">{a.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {a.sourceSpaceName ?? 'Espace indisponible'} · {a.presenter.name}
                  {a.presentedAt && ` · présenté à ${time(a.presentedAt)}`}
                </span>
              </span>
              {canRemove && (
                <button aria-label="Retirer de la préparation" className="p-1 rounded hover:bg-accent text-muted-foreground"
                  onClick={() => run(() => live.removeFromAgenda(a.id))}>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              {canDisplay && (
                <button className="inline-flex items-center gap-1 rounded bg-orange-500 px-2 py-0.5 text-white text-xs"
                  onClick={() => run(() => live.displayAgenda(a.id))}>
                  <Play className="w-3 h-3" /> Afficher
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
