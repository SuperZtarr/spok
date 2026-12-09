/*
 * Bouton « Résumer avec l'IA » de la barre d'outils d'un espace et sa fenêtre (décision Thomas 2026-12-02, spec SPOK
 * cmw24ps14). Fourni par SpacePage à SpaceToolbar (aiSummarySlot), pour un utilisateur connecté seulement.
 * Props : spaceId ; canEdit (montre « Enregistrer comme élément », création réservée à l'écriture).
 * Déroulé : la fenêtre s'ouvre sur ce qui sera envoyé et les limites (aide ai-summary, élément lancer) → « Lancer
 * l'analyse » (POST /spaces/:id/ai, spaceAiApi) → réponse Markdown convertie (lib/simpleMarkdown) et aseptisée
 * (sanitizeHtml) → Copier (texte Markdown), Relancer, ou Enregistrer comme élément (UNDEFINED, description = HTML de la
 * réponse, titre = savedTitle du registre + date). Rien n'est envoyé à l'IA tant qu'on n'a pas cliqué.
 * Compteur (signalement cmx7ks27o, 2026-12-09) : analyses restantes aujourd'hui lues à l'ouverture (GET …/ai/quota,
 * spaceAiApi.quota), mises à jour après chaque analyse ; à 0, « Lancer » est grisé. Mode admin : « non limité ».
 * Libellés et limites : registre shared aiActions.ts ; textes d'aide : components/help/ai-summary.help.ts.
 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { getAiAction, type AiActionResult, type AiQuotaStatus } from '@spok/shared';
import { Modal } from './ui/Modal';
import { Button } from './ui/Button';
import { PageHelpButton } from '../help/PageHelpButton';
import { HelpHint } from '../help/HelpHint';
import { pageHint } from '../help/pageHint';
import { SPACE_TOOLBAR_HINTS as H } from '../help/spaceToolbar.hints';
import { itemsApi, spaceAiApi } from '../lib/api';
import { markdownToHtml } from '../lib/simpleMarkdown';
import { sanitizeHtml } from '../lib/sanitizeHtml';

const ACTION = getAiAction('space-summary');

export function AiSummaryButton({ spaceId, canEdit }: { spaceId: string; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiActionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [quota, setQuota] = useState<AiQuotaStatus | null>(null);

  // Compteur relu à chaque ouverture (la limite est par jour) ; un échec de lecture masque simplement le compteur
  const loadQuota = () => { spaceAiApi.quota(spaceId).then(setQuota).catch(() => setQuota(null)); };

  useEffect(() => {
    if (open) { setError(null); setCopied(false); setSaved(false); loadQuota(); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    setBusy(true); setError(null); setCopied(false); setSaved(false);
    try {
      const r = await spaceAiApi.run(spaceId, 'space-summary');
      setResult(r);
      if (quota) setQuota({ ...quota, remaining: r.remaining });
    } catch (e) {
      setError((e as Error).message || 'L\'analyse a échoué');
      loadQuota();
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.text);
    setCopied(true);
  };

  const save = async () => {
    if (!result) return;
    setBusy(true); setError(null);
    try {
      await itemsApi.create(spaceId, {
        type: 'UNDEFINED',
        title: `${ACTION.savedTitle} du ${new Date().toLocaleDateString('fr-FR')}`,
        description: sanitizeHtml(markdownToHtml(result.text)),
      });
      queryClient.invalidateQueries({ queryKey: ['items', spaceId] });
      setSaved(true);
    } catch (e) {
      setError((e as Error).message || 'L\'enregistrement a échoué');
    } finally {
      setBusy(false);
    }
  };

  const title = (
    <span className="flex items-center gap-2">
      {ACTION.label}
      <PageHelpButton pageKey="ai-summary" />
    </span>
  );

  return (
    <>
      <HelpHint text={H.ai}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={ACTION.label}
          data-tour="toolbar-ai"
          className="h-7 w-7 flex items-center justify-center rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
        >
          <Sparkles className="w-4 h-4" />
        </button>
      </HelpHint>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={title} size="large" devName="AiSummaryButton">
        <div className="space-y-4">
          {!result && !busy && (
            <p className="text-sm text-muted-foreground" data-help-zone="ai-summary:lancer">{pageHint('ai-summary', 'lancer')}</p>
          )}
          {busy && !result && (
            <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" />Analyse en cours… (jusqu'à une minute)</p>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {result && (
            <div data-tour="ai-summary-result" data-help-zone="ai-summary:reponse" className="space-y-2">
              {result.truncated && (
                <p className="text-xs text-amber-700 dark:text-amber-400">Espace trop volumineux : seuls les {result.itemCount} premiers éléments ont été analysés.</p>
              )}
              <div
                className="prose prose-sm dark:prose-invert max-w-none max-h-[55vh] overflow-y-auto rounded border bg-muted/30 p-3"
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(markdownToHtml(result.text)) }}
              />
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            {quota && (
              <HelpHint text={pageHint('ai-summary', 'compteur')}>
                <span data-tour="ai-summary-quota" data-help-zone="ai-summary:compteur"
                  className={`mr-auto text-xs ${quota.remaining === 0 ? 'text-red-600 font-medium' : 'text-muted-foreground'}`}>
                  {quota.remaining === null
                    ? 'Analyses : non limité (mode admin)'
                    : quota.remaining === 0
                      ? 'Limite du jour atteinte : réessayez demain.'
                      : `Analyses restantes aujourd'hui : ${quota.remaining} sur ${quota.limit}`}
                </span>
              </HelpHint>
            )}
            {result && (
              <>
                <Button size="sm" variant="bordered" onClick={copy} disabled={busy}>
                  {copied ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                  {copied ? 'Copié' : 'Copier'}
                </Button>
                {canEdit && (
                  <HelpHint text={pageHint('ai-summary', 'enregistrer')}>
                    <Button size="sm" variant="bordered" data-tour="ai-summary-save" onClick={save} disabled={busy || saved}>
                      {saved ? 'Enregistré' : 'Enregistrer comme élément'}
                    </Button>
                  </HelpHint>
                )}
              </>
            )}
            <HelpHint text={pageHint('ai-summary', 'lancer')}>
              <Button size="sm" data-tour="ai-summary-run" onClick={run} disabled={busy || quota?.remaining === 0}>
                {busy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : result ? <RefreshCw className="w-3.5 h-3.5 mr-1" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
                {result ? 'Relancer' : 'Lancer l\'analyse'}
              </Button>
            </HelpHint>
          </div>
        </div>
      </Modal>
    </>
  );
}
