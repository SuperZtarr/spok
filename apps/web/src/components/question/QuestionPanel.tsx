/*
 * QuestionPanel — bloc d'un élément Question (type QUESTION, 2026-11-08) : options et votes nominatifs, issue,
 * préparation des options. Monté dans la fiche (ItemEditModal : formulaire et mode Afficher) et dans la fenêtre en
 * direct d'une séance (LiveWindow, variant="live" : gros boutons d'issue pour l'animateur, pas d'édition des options).
 * Fiche (2026-11-11) : trois étapes nommées dans l'ordre d'usage — 1. Réponses possibles (deux lignes vides au départ,
 * enregistrées au fil de l'eau par OptionsEditor ; retirer une réponse qui a des votes demande confirmation ; chaque
 * réponse peut être liée à un élément existant — ItemSearchPicker, 2026-11-12 —, dont le titre ouvre la fiche
 * (OptionLabel, sans navigation en séance ; élément non lisible par le lecteur : libellé seul, l'API ne l'envoie pas) ;
 * tant qu'aucun vote n'existe, « Partir d'un modèle » remplace les réponses — questionTemplates.ts, 2026-11-12), 2. Votes (une seule liste,
 * pour qui peut décider : « Valider la réponse du groupe » sur la réponse en tête → Tranchée, « Arbitrer » sur chaque
 * réponse → Arbitrée — décision Thomas 2026-11-21), 3. Conclure (phrase d'explication, Reporter avec date de reprise
 * facultative, Clore sans conclusion, Arbitrer autrement ; close : bandeau « réponse du groupe / arbitrée par X »,
 * précision, Rouvrir). En séance, pas d'étapes : gros boutons de réponse dans « Conclure ».
 * Props : spaceId / itemId (la question — en séance, la copie verrouillée), variant ('sheet' | 'live').
 * Droits : ceux calculés par l'API dans QuestionView (canVote, canDecide, canEditOptions) — rien n'est recalculé ici,
 * sauf participantPreview (vue participant d'une séance, 2026-12-13) qui retire canDecide, canEditOptions et canInvite.
 * Les votes ne tranchent jamais : l'option en tête est seulement mise en avant (badge « Unanimité » si tous les votants,
 * au moins deux, l'ont choisie — unanimousOptionIds de l'API) ; l'issue se note par les boutons
 * (canDecide). Textes : fiche d'aide 'question' (components/help/question.help.ts), jamais en dur.
 * Posé dans un <form> (fiche) : tous les boutons sont type="button" et Entrée dans un champ ne soumet pas la fiche.
 * Données : hooks/useQuestion (queryKey ['question', spaceId, itemId]) ; en séance, relu à chaque événement SSE.
 * Inviter à répondre (2026-12-09, InviteMembers, fiche seulement) : notification aux membres votants, mail si la case
 * « Envoyer aussi un mail » est cochée (2026-12-18), après confirmation en ligne ; ensuite « Relancer les
 * non-répondants » ; dernière invitation affichée (qui, quand). Droit : canInvite de l'API.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, Check, Gavel, Link2, Plus, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Link } from 'react-router-dom';
import {
  DEFAULT_STATUSES, QUESTION_STATUS, isQuestionAnswered,
  type QuestionOptionRef, type QuestionOptionView, type QuestionOutcomeInput, type QuestionView,
} from '@spok/shared';
import { getTypeIcon } from '../../constants/ui';
import { ItemSearchPicker, type ItemSearchHit } from '../ItemSearchPicker';
import { QUESTION_TEMPLATES, type QuestionTemplate } from './questionTemplates';
import { useQuestion } from '../../hooks/useQuestion';
import { useReferentiels } from '../../hooks/useReferentiels';
import { HelpHint } from '../../help/HelpHint';
import { FieldHelp } from '../../help/FieldHelp';
import { PageHelpButton } from '../../help/PageHelpButton';
import { pageHint } from '../../help/pageHint';

interface Props {
  spaceId: string;
  itemId: string;
  variant?: 'sheet' | 'live';
  /** Vue participant d'une séance (2026-12-13) : ni issue ni options, même pour l'animateur */
  participantPreview?: boolean;
}

const noSubmit = (e: KeyboardEvent<HTMLInputElement>, action?: () => void) => {
  if (e.key === 'Enter') { e.preventDefault(); action?.(); }
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : e ? String(e) : null);

export function QuestionPanel({ spaceId, itemId, variant = 'sheet', participantPreview = false }: Props) {
  const { question: apiQuestion, isLoading, vote, setOutcome, saveOptions, invite } = useQuestion(spaceId, itemId);
  const { data: refData } = useReferentiels(spaceId);
  const statuses = refData?.referentiels?.statuses ?? DEFAULT_STATUSES;
  const statusLabel = (id: string) => statuses.find((s) => s.id === id)?.label ?? DEFAULT_STATUSES.find((s) => s.id === id)?.label ?? id;
  const live = variant === 'live';

  if (isLoading || !apiQuestion) return null;
  // Vue participant : les droits de l'API sont ramenés à ceux d'un participant (voter seulement)
  const question = participantPreview ? { ...apiQuestion, canDecide: false, canEditOptions: false, canInvite: false } : apiQuestion;
  const error = errorText(vote.error ?? setOutcome.error ?? saveOptions.error);
  // Fiche : étapes nommées et numérotées dans l'ordre d'usage (réponses possibles → votes → issue, 2026-11-11)
  const editOptions = !live && question.canEditOptions;
  const step = (n: number, title: string) => (live ? null : (
    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{n}. {title}</h3>
  ));
  const s = editOptions ? 1 : 0;

  return (
    <div className="space-y-3 rounded-md border border-sky-200 bg-sky-50/40 p-3 dark:border-sky-900 dark:bg-sky-950/20" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium">{statusLabel(question.status ?? QUESTION_STATUS.OPEN)}</span>
        <span className="text-xs text-muted-foreground">· {question.voterCount} {question.voterCount > 1 ? 'votants' : 'votant'}</span>
        <span className="flex-1" />
        {!live && <PageHelpButton pageKey="question" />}
      </div>

      {editOptions && (
        <div className="space-y-1.5">
          {step(1, 'Réponses possibles')}
          <OptionsEditor key={itemId} spaceId={spaceId} question={question} onSave={(body) => saveOptions.mutateAsync(body)} />
        </div>
      )}

      {question.options.length > 0 && (
        <div className="space-y-1.5">
          {step(s + 1, 'Votes')}
          <Votes question={question} onVote={(ids) => vote.mutate(ids)} pending={vote.isPending || setOutcome.isPending} live={live}
            onDecide={(id, status) => setOutcome.mutate({ status, chosenOptionId: id })} />
        </div>
      )}
      {question.options.length === 0 && !editOptions && <FieldHelp page="question" field="noOptions" />}

      {(question.canDecide || !question.open) && (
        <div className="space-y-1.5">
          {step(s + (question.options.length > 0 ? 2 : 1), 'Conclure')}
          <Outcome question={question} live={live} statusLabel={statusLabel} pending={setOutcome.isPending}
            onOutcome={(body) => setOutcome.mutate(body)} />
        </div>
      )}

      {!live && (question.canInvite || question.lastInvite) && (
        <InviteMembers question={question} invite={invite} />
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/**
 * Inviter les membres à répondre (2026-12-09, élément SPOK cmx56dxdn039eyzo545crppbk) : confirmation en ligne, puis
 * notification à chaque membre qui peut voter. 2026-12-18 : case « Envoyer aussi un mail » (décochée = notification
 * seule ; cochée = mail selon la préférence de chacun) ; après une première invitation, le bouton devient « Relancer
 * les non-répondants » (seuls ceux qui n'ont pas encore voté). Affiche la dernière invitation (qui, quand) et le nombre
 * de membres prévenus. Bouton seulement si canInvite (qui peut modifier, question ouverte, hors séance).
 */
function InviteMembers({ question, invite }: { question: QuestionView; invite: ReturnType<typeof useQuestion>['invite'] }) {
  const [confirming, setConfirming] = useState(false);
  const [withEmail, setWithEmail] = useState(false);
  const last = question.lastInvite;
  const remind = !!last; // après une première invitation : relance des seuls non-répondants
  const sentRemind = !!invite.variables?.remind;
  const done = invite.data
    ? invite.data.invited === 0
      ? pageHint('question', sentRemind ? 'remindNobody' : 'inviteNobody')
      : pageHint('question', sentRemind ? 'remindDone' : 'inviteDone')?.replace('{n}', String(invite.data.invited))
    : null;
  return (
    <div data-help-zone="question:invite" className="space-y-1.5 border-t border-sky-200 pt-2 dark:border-sky-900">
      {question.canInvite && !confirming && (
        <HelpHint text={pageHint('question', remind ? 'remind' : 'invite')}>
          <Button type="button" variant="bordered" size="sm" onClick={() => { invite.reset(); setWithEmail(false); setConfirming(true); }}>
            <Send className="mr-1 h-3.5 w-3.5" /> {remind ? 'Relancer les non-répondants' : 'Inviter à répondre'}
          </Button>
        </HelpHint>
      )}
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">{pageHint('question', remind ? 'remindConfirm' : 'inviteConfirm')}</span>
          <HelpHint text={pageHint('question', 'inviteEmail')} className="inline-flex">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={withEmail} onChange={(e) => setWithEmail(e.target.checked)} />
              Envoyer aussi un mail
            </label>
          </HelpHint>
          <Button type="button" size="sm" disabled={invite.isPending}
            onClick={() => invite.mutate({ channel: withEmail ? 'all' : 'in_app', remind }, { onSettled: () => setConfirming(false) })}>
            {remind ? 'Relancer' : 'Inviter'}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>Annuler</Button>
        </div>
      )}
      {done && <p className="text-xs text-muted-foreground">{done}</p>}
      {invite.error && <p className="text-xs text-destructive">{errorText(invite.error)}</p>}
      {last && (
        <p className="text-xs text-muted-foreground">
          {pageHint('question', 'inviteLast')
            ?.replace('{when}', new Date(last.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))
            .replace('{who}', last.by?.name ?? '—')}
        </p>
      )}
    </div>
  );
}

/** Pastille de l'élément lié dans l'éditeur ; élément non lisible par l'auteur : mention neutre */
function RefChip({ row }: { row: OptionRow }) {
  if (!row.refItem) return <span>{pageHint('question', 'refHidden')}</span>;
  const Icon = getTypeIcon(row.refItem.type);
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Icon className="h-3.5 w-3.5 flex-shrink-0" />
      <Link to={`/spaces/${row.refItem.spaceId}?item=${row.refItem.id}`} className="truncate hover:underline">{row.refItem.title}</Link>
    </span>
  );
}

/**
 * Libellé d'une réponse ; liée à un élément lisible (refItem) : icône de son type, et dans la fiche un lien qui ouvre
 * sa fiche (?item=). En séance, pas de navigation (l'animateur ne quitte pas la fenêtre en direct).
 */
function OptionLabel({ option, live }: { option: QuestionOptionView; live: boolean }) {
  const ref = option.refItem;
  if (!ref) return <>{option.label}</>;
  const Icon = getTypeIcon(ref.type);
  const inner = <><Icon className="mr-1 inline h-3.5 w-3.5 align-[-2px] text-muted-foreground" />{option.label}</>;
  if (live) return inner;
  return (
    <HelpHint text={pageHint('question', 'openRef')}>
      <Link to={`/spaces/${ref.spaceId}?item=${ref.id}`} className="hover:underline">{inner}</Link>
    </HelpHint>
  );
}

function Votes({ question, onVote, onDecide, pending, live }: {
  question: QuestionView; onVote: (ids: string[]) => void; onDecide: (optionId: string, status: string) => void; pending: boolean; live: boolean;
}) {
  // Fiche (2026-11-21) : « Valider la réponse du groupe » sur la réponse en tête des votes (→ Tranchée) et « Arbitrer »
  // sur chaque réponse (→ Arbitrée, décision d'une autorité) ; en séance, gros boutons dans « Conclure »
  const canPick = !live && question.canDecide && question.open;
  const mine = new Set(question.myOptionIds);
  const toggle = (id: string) => {
    if (question.multiple) onVote(mine.has(id) ? [...mine].filter((x) => x !== id) : [...mine, id]);
    else onVote(mine.has(id) ? [] : [id]);
  };
  return (
    <div data-help-zone="question:vote" className="space-y-1.5">
      {question.options.map((o) => {
        const leading = question.leadingOptionIds.includes(o.id);
        const chosen = question.outcome.chosenOptionId === o.id;
        const checked = mine.has(o.id);
        return (
          <div key={o.id} className={`flex items-start gap-2 rounded-md border px-2 py-1.5 ${chosen ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30' : leading ? 'border-sky-400 bg-white dark:bg-background' : 'border-border bg-white dark:bg-background'}`}>
            {question.canVote ? (
              <HelpHint text={pageHint('question', checked ? 'voteClear' : 'vote')}>
                <button type="button" disabled={pending} onClick={() => toggle(o.id)} aria-label={o.label}
                  className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center border-2 ${question.multiple ? 'rounded' : 'rounded-full'} ${checked ? 'border-sky-600 bg-sky-600 text-white' : 'border-muted-foreground/50 hover:border-sky-500'}`}>
                  {checked && <Check className="h-3 w-3" />}
                </button>
              </HelpHint>
            ) : <span className="mt-0.5 h-5 w-5 flex-shrink-0" />}
            <div className="min-w-0 flex-1">
              <div className={`flex items-baseline gap-2 ${live ? 'text-base' : 'text-sm'}`}>
                <span className={`flex-1 break-words ${leading ? 'font-semibold' : ''}`}>
                  <OptionLabel option={o} live={live} />
                </span>
                {question.unanimousOptionIds.includes(o.id) && (
                  <HelpHint text={pageHint('question', 'unanimous')}>
                    <span className="rounded-full border border-emerald-400 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">Unanimité</span>
                  </HelpHint>
                )}
                <span className="text-xs tabular-nums text-muted-foreground">{o.voters.length}</span>
                {canPick && leading && (
                  <HelpHint text={pageHint('question', 'decide')}>
                    <button type="button" disabled={pending} onClick={() => onDecide(o.id, QUESTION_STATUS.DECIDED)}
                      className="inline-flex items-center gap-1 rounded-md bg-green-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-green-700">
                      <Check className="h-3.5 w-3.5" /> Valider la réponse du groupe
                    </button>
                  </HelpHint>
                )}
                {canPick && (
                  <HelpHint text={pageHint('question', 'arbitrate')}>
                    <button type="button" disabled={pending} onClick={() => onDecide(o.id, QUESTION_STATUS.ARBITRATED)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-400 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/30">
                      <Gavel className="h-3.5 w-3.5" /> Arbitrer
                    </button>
                  </HelpHint>
                )}
              </div>
              {o.voters.length > 0 && (
                <p className="text-xs text-muted-foreground">{o.voters.map((v) => v.name).join(', ')}</p>
              )}
            </div>
          </div>
        );
      })}
      {!question.open && question.options.length > 0 && <FieldHelp page="question" field="frozen" />}
      {question.open && question.canVote && <FieldHelp page="question" field="comment" />}
    </div>
  );
}

/**
 * Étape « Conclure » (2026-11-21, décision Thomas) : question close → bandeau qui dit ce qui a été conclu et par qui
 * (réponse du groupe, arbitrage, report avec date de reprise, sans conclusion) ; ouverte → phrase d'explication, puis
 * Reporter (date de reprise facultative), Clore sans conclusion, Arbitrer autrement (réponse écrite). En séance, gros
 * boutons par réponse : réponse en tête → Tranchée (groupe), autre réponse → Arbitrée.
 */
function Outcome({ question, live, statusLabel, pending, onOutcome }: {
  question: QuestionView; live: boolean; statusLabel: (id: string) => string; pending: boolean;
  onOutcome: (body: QuestionOutcomeInput) => void;
}) {
  const [other, setOther] = useState('');
  const [resume, setResume] = useState('');
  const [note, setNote] = useState(question.outcome.note ?? '');
  useEffect(() => setNote(question.outcome.note ?? ''), [question.outcome.note]);
  const { outcome } = question;
  const chosen = question.options.find((o) => o.id === outcome.chosenOptionId);
  const status = question.status ?? QUESTION_STATUS.OPEN;
  const big = live ? 'px-4 py-3 text-base' : 'px-3 py-1.5 text-sm';
  const keepCurrent = { status, chosenOptionId: outcome.chosenOptionId, answerText: outcome.answerText };

  return (
    <div data-help-zone="question:issue" className="space-y-2">
      {!question.open && (
        <div className={`rounded-md border px-3 py-2 text-sm ${isQuestionAnswered(status) ? 'border-green-300 bg-green-50 dark:bg-green-950/30' : 'border-border bg-white dark:bg-background'}`}>
          <span className="font-semibold">
            {status === QUESTION_STATUS.DECIDED ? `✔ ${pageHint('question', 'doneGroup')}`
              : status === QUESTION_STATUS.ARBITRATED ? `⚖ ${pageHint('question', 'doneArbitrated')?.replace('{who}', outcome.decidedBy?.name ?? '—')}`
              : statusLabel(status)}
          </span>
          {chosen && <> : <OptionLabel option={chosen} live={live} /></>}
          {!chosen && outcome.answerText && <> : {outcome.answerText}</>}
          {outcome.note && <span className="text-muted-foreground"> — {outcome.note}</span>}
          {outcome.decidedBy && (
            <span className="block text-xs text-muted-foreground">
              {outcome.decidedBy.name}{outcome.decidedAt ? `, ${new Date(outcome.decidedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
            </span>
          )}
        </div>
      )}

      {question.canDecide && question.open && (
        <div className="space-y-2">
          <FieldHelp page="question" field="concludeLead" />
          {/* Séance : gros boutons par réponse — en tête = réponse du groupe (Tranchée), sinon arbitrage */}
          {live && question.options.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {question.options.map((o) => {
                const lead = question.leadingOptionIds.includes(o.id);
                return (
                  <HelpHint key={o.id} text={pageHint('question', lead ? 'decide' : 'arbitrate')}>
                    <button type="button" disabled={pending}
                      onClick={() => onOutcome({ status: lead ? QUESTION_STATUS.DECIDED : QUESTION_STATUS.ARBITRATED, chosenOptionId: o.id })}
                      className={`rounded-md border-2 bg-white font-medium dark:bg-background ${big} ${lead ? 'border-green-500 hover:bg-green-50' : 'border-emerald-300 hover:bg-emerald-50'}`}>
                      {lead ? '✔' : '⚖'} {o.label}
                    </button>
                  </HelpHint>
                );
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <HelpHint text={pageHint('question', 'postpone')}>
              <button type="button" disabled={pending}
                onClick={() => onOutcome({ status: QUESTION_STATUS.POSTPONED, resumeDate: resume || null })}
                className={`rounded-md border-2 border-blue-300 bg-white hover:bg-blue-50 dark:bg-background ${big}`}>
                Reporter (on y reviendra)
              </button>
            </HelpHint>
            {!live && (
              <label className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                {pageHint('question', 'resumeLabel')}
                <input type="date" value={resume} onChange={(e) => setResume(e.target.value)} aria-label="Date de reprise"
                  className="h-8 rounded-md border bg-background px-2 text-sm" />
              </label>
            )}
            <HelpHint text={pageHint('question', 'noConclusion')}>
              <button type="button" disabled={pending} onClick={() => onOutcome({ status: QUESTION_STATUS.NO_CONCLUSION })}
                className={`rounded-md border-2 border-red-300 bg-white hover:bg-red-50 dark:bg-background ${big}`}>
                Clore sans conclusion
              </button>
            </HelpHint>
          </div>
          <div className="flex gap-2">
            <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={500}
              onKeyDown={(e) => noSubmit(e, () => other.trim() && onOutcome({ status: QUESTION_STATUS.ARBITRATED, answerText: other.trim() }))}
              placeholder="Arbitrer autrement : réponse écrite" aria-label="Arbitrer autrement"
              className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" />
            <HelpHint text={pageHint('question', 'decideOther')}>
              <button type="button" disabled={pending || !other.trim()}
                onClick={() => onOutcome({ status: QUESTION_STATUS.ARBITRATED, answerText: other.trim() })}
                className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-sm hover:bg-accent disabled:opacity-50">
                <Gavel className="h-4 w-4" /> Arbitrer
              </button>
            </HelpHint>
          </div>
          {question.locked && <p className="text-xs text-muted-foreground">{pageHint('question', 'liveCopy')}</p>}
        </div>
      )}

      {question.canDecide && !question.open && (
        <div className="flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} aria-label="Précision"
            onKeyDown={(e) => noSubmit(e, () => onOutcome({ ...keepCurrent, note: note.trim() || null }))}
            placeholder="Précision" className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" />
          <HelpHint text={pageHint('question', 'note')}>
            <button type="button" disabled={pending || note.trim() === (outcome.note ?? '')}
              onClick={() => onOutcome({ ...keepCurrent, note: note.trim() || null })}
              className="h-8 rounded-md border px-3 text-sm hover:bg-accent disabled:opacity-50">
              <Check className="h-4 w-4" />
            </button>
          </HelpHint>
          <HelpHint text={pageHint('question', 'reopen')}>
            <button type="button" disabled={pending} onClick={() => onOutcome({ status: QUESTION_STATUS.OPEN })}
              className="inline-flex h-8 items-center gap-1 rounded-md border px-3 text-sm hover:bg-accent">
              <RotateCcw className="h-3.5 w-3.5" /> {statusLabel(QUESTION_STATUS.OPEN)}
            </button>
          </HelpHint>
        </div>
      )}
    </div>
  );
}

type OptionRow = { key: string; id?: string; label: string; refItemId: string | null; refItem: QuestionOptionRef | null };
type OptionsBody = { multiple: boolean; options: Array<{ id?: string; label: string; refItemId: string | null }> };
let rowSeq = 0;
const newRow = (o?: QuestionOptionView): OptionRow => ({
  key: o?.id ?? `new-${++rowSeq}`, id: o?.id, label: o?.label ?? '', refItemId: o?.refItemId ?? null, refItem: o?.refItem ?? null,
});

/**
 * Réponses possibles, enregistrées au fil de l'eau (2026-11-11, plus de bouton) : en quittant un champ, sur Entrée
 * (qui passe à la ligne suivante, ou en ouvre une), au déplacement, au retrait, sur « Choix multiple ».
 * Les envois passent en file (un seul à la fois, lu sur l'état le plus récent) : une nouvelle réponse n'est jamais
 * créée deux fois. Retirer une réponse qui a des votes demande une confirmation en ligne (ses votes sont perdus).
 */
function OptionsEditor({ spaceId, question, onSave }: {
  spaceId: string; question: QuestionView; onSave: (body: OptionsBody) => Promise<QuestionView>;
}) {
  // Aucune réponse encore : deux lignes vides prêtes à remplir
  const fromServer = () => (question.options.length ? question.options.map((o) => newRow(o)) : [newRow(), newRow()]);
  const [rows, setRowsState] = useState<OptionRow[]>(fromServer);
  const [multiple, setMultipleState] = useState(question.multiple);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [pickKey, setPickKey] = useState<string | null>(null); // ligne dont on choisit l'élément lié
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const rowsRef = useRef(rows);
  const multipleRef = useRef(multiple);
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const pendingRef = useRef(0);
  const signatureOf = (view: QuestionView) =>
    JSON.stringify({ multiple: view.multiple, options: view.options.map((o) => ({ id: o.id, label: o.label, refItemId: o.refItemId ?? null })) });
  const lastSentRef = useRef(signatureOf(question));
  const inputs = useRef(new Map<string, HTMLInputElement>());

  const setRows = (next: OptionRow[]) => { rowsRef.current = next; setRowsState(next); };
  const setMultiple = (v: boolean) => { multipleRef.current = v; setMultipleState(v); };

  // Changement venu d'ailleurs (autre membre, séance) : repris seulement si rien n'est en cours ici
  useEffect(() => {
    if (signatureOf(question) === lastSentRef.current) return; // rien de neuf (montage, retour de notre propre envoi)
    const local = rowsRef.current.filter((r) => r.label.trim());
    const inSync = local.every((r) => r.id && question.options.some((o) => o.id === r.id && o.label === r.label.trim() && (o.refItemId ?? null) === r.refItemId));
    if (pendingRef.current === 0 && inSync && local.length === question.options.length) {
      setRows(fromServer());
      setMultiple(question.multiple);
      lastSentRef.current = signatureOf(question);
    }
  }, [question.options, question.multiple]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (focusKey) { inputs.current.get(focusKey)?.focus(); setFocusKey(null); }
  }, [focusKey]);

  // Envoi de l'état le plus récent, après le précédent ; les nouvelles réponses reçoivent leur identifiant
  const persist = () => {
    pendingRef.current += 1;
    queueRef.current = queueRef.current.then(async () => {
      const sent = rowsRef.current.filter((r) => r.label.trim());
      const body: OptionsBody = { multiple: multipleRef.current, options: sent.map((r) => ({ id: r.id, label: r.label.trim(), refItemId: r.refItemId })) };
      if (JSON.stringify(body) === lastSentRef.current) return;
      try {
        const view = await onSave(body);
        lastSentRef.current = signatureOf(view);
        // Les lignes envoyées reçoivent leur identifiant et l'élément lié tel que l'API le montre
        const savedByKey = new Map(sent.map((r, i) => [r.key, view.options[i]]));
        setRows(rowsRef.current.map((r) => {
          const saved = savedByKey.get(r.key);
          if (!saved) return r;
          return { ...r, id: r.id ?? saved.id, refItem: r.refItemId === (saved.refItemId ?? null) ? saved.refItem : r.refItem };
        }));
      } catch { /* erreur affichée par le bloc (saveOptions.error) */ }
    }).finally(() => { pendingRef.current -= 1; });
  };

  const votesOf = (r: OptionRow) => question.options.find((o) => o.id === r.id)?.voters.length ?? 0;
  const update = (key: string, label: string) => setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, label } : r)));
  const move = (i: number, d: number) => {
    const next = [...rowsRef.current];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setRows(next);
    persist();
  };
  const remove = (key: string) => {
    setConfirmKey(null);
    setRows(rowsRef.current.filter((r) => r.key !== key));
    persist();
  };
  const askRemove = (r: OptionRow) => { if (votesOf(r) > 0) setConfirmKey(r.key); else remove(r.key); };
  // Lien vers un élément : la réponse vide prend son titre ; retirer le lien garde le texte
  const link = (key: string, hit: ItemSearchHit, type: string) => {
    setPickKey(null);
    setRows(rowsRef.current.map((r) => (r.key === key ? {
      ...r,
      label: r.label.trim() ? r.label : (hit.title ?? '').slice(0, 200),
      refItemId: hit.id,
      refItem: { id: hit.id, title: hit.title ?? '', type, spaceId: hit.spaceId },
    } : r)));
    persist();
  };
  const unlink = (key: string) => {
    setRows(rowsRef.current.map((r) => (r.key === key ? { ...r, refItemId: null, refItem: null } : r)));
    persist();
  };
  const add = () => {
    const row = newRow();
    setRows([...rowsRef.current, row]);
    setFocusKey(row.key);
  };
  // Modèles de réponse (2026-11-12) : proposés tant que la question est ouverte et sans vote ; un modèle remplace
  // toutes les réponses (aucun vote à perdre)
  const showTemplates = question.open && question.options.every((o) => o.voters.length === 0);
  const applyTemplate = (t: QuestionTemplate) => {
    setRows(t.options.map((label) => ({ ...newRow(), label })));
    setMultiple(false);
    persist();
  };
  const onEnter = (i: number) => {
    persist();
    const next = rowsRef.current[i + 1];
    if (next) setFocusKey(next.key);
    else if (rowsRef.current[i]?.label.trim()) add();
  };

  return (
    <div data-help-zone="question:options" className="space-y-1.5">
      {showTemplates && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">{pageHint('question', 'templatesLead')}</span>
          {QUESTION_TEMPLATES.map((t) => (
            <HelpHint key={t.id} text={`${pageHint('question', 'template')} ${t.options.join(', ')}.`}>
              <button type="button" onClick={() => applyTemplate(t)}
                className="rounded-full border border-sky-300 bg-white px-2 py-0.5 hover:bg-sky-50 dark:bg-background dark:hover:bg-sky-950/30">
                {t.label}
              </button>
            </HelpHint>
          ))}
        </div>
      )}
      {rows.map((r, i) => (
        <div key={r.key} className="space-y-1">
          <div className="flex items-center gap-1">
            <input value={r.label} maxLength={200} aria-label={`Réponse ${i + 1}`} placeholder={`Réponse ${i + 1}`}
              ref={(el) => { if (el) inputs.current.set(r.key, el); else inputs.current.delete(r.key); }}
              onChange={(e) => update(r.key, e.target.value)}
              onBlur={persist}
              onKeyDown={(e) => noSubmit(e, () => onEnter(i))}
              className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" />
            <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" aria-label="Descendre" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            <HelpHint text={pageHint('question', 'linkItem')}>
              <button type="button" aria-label="Lier un élément" aria-pressed={pickKey === r.key}
                onClick={() => setPickKey(pickKey === r.key ? null : r.key)}
                className={`p-1 hover:text-foreground ${pickKey === r.key ? 'text-primary' : 'text-muted-foreground'}`}><Link2 className="h-4 w-4" /></button>
            </HelpHint>
            <HelpHint text={pageHint('question', 'removeOption')}>
              <button type="button" aria-label="Retirer" onClick={() => askRemove(r)} className="p-1 text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
            </HelpHint>
          </div>
          {r.refItemId && (
            <div className="flex items-center gap-1 pl-2 text-xs text-muted-foreground">
              <RefChip row={r} />
              <HelpHint text={pageHint('question', 'unlinkItem')}>
                <button type="button" aria-label="Retirer le lien" onClick={() => unlink(r.key)} className="p-0.5 hover:text-destructive"><X className="h-3.5 w-3.5" /></button>
              </HelpHint>
            </div>
          )}
          {pickKey === r.key && (
            <div className="rounded-md border bg-background p-2">
              <ItemSearchPicker spaceId={spaceId} excludeIds={new Set([question.itemId])} actionLabel="Lier" autoFocus
                onPick={(hit) => link(r.key, hit, (hit as ItemSearchHit & { type?: string }).type ?? 'UNDEFINED')} />
            </div>
          )}
          {confirmKey === r.key && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1 text-xs">
              <span className="flex-1">{pageHint('question', 'removeVotes')?.replace('{n}', String(votesOf(r)))}</span>
              <button type="button" onClick={() => remove(r.key)} className="rounded border border-destructive px-2 py-0.5 text-destructive hover:bg-destructive/10">Retirer</button>
              <button type="button" onClick={() => setConfirmKey(null)} className="rounded border px-2 py-0.5 hover:bg-accent">Annuler</button>
            </div>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={add} className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
          <Plus className="h-4 w-4" /> Réponse
        </button>
        <HelpHint text={pageHint('question', 'multiple')}>
          <label className="inline-flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={multiple} onChange={(e) => { setMultiple(e.target.checked); persist(); }} /> Choix multiple
          </label>
        </HelpHint>
      </div>
      <FieldHelp page="question" field="optionsAutosave" />
    </div>
  );
}
