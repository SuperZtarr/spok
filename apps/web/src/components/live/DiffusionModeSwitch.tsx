/*
 * DiffusionModeSwitch — « Confidentiel / Ouvert », en tête de la régie (demande Thomas 2026-12-19 : choisir d'abord le
 * mode, le comportement de diffusion en découle). Vaut pour toute la séance, modifiable à tout moment, sans effet sur ce
 * qui est déjà à l'écran. Libellés, phrases et couleurs : LIVE_MODES (liveLabels.ts) et LIVE_MODE_STYLE (liveStyles.ts).
 * Props : mode, onChange, disabled (présentateur : seul l'animateur change le mode ; séance terminée).
 */
import { Lock, Unlock } from 'lucide-react';
import { LIVE_DIFFUSION_MODES, type LiveDiffusionMode } from '@spok/shared';
import { LIVE_MODES } from './liveLabels';
import { LIVE_MODE_STYLE } from './liveStyles';

const ICONS = { CONFIDENTIAL: Lock, OPEN: Unlock } as const satisfies Record<LiveDiffusionMode, unknown>;

export function DiffusionModeSwitch({ mode, onChange, disabled }: { mode: LiveDiffusionMode; onChange: (mode: LiveDiffusionMode) => void; disabled?: boolean }) {
  return (
    <div data-help-zone="live-regie:mode" role="radiogroup" aria-label="Mode de diffusion" className="inline-flex shrink-0 overflow-hidden rounded border border-border">
      {LIVE_DIFFUSION_MODES.map((m) => {
        const Icon = ICONS[m];
        return (
          <button key={m} type="button" role="radio" aria-checked={m === mode} disabled={disabled} title={LIVE_MODES[m].hint}
            onClick={() => { if (m !== mode) onChange(m); }}
            className={`inline-flex h-7 items-center gap-1 px-2.5 text-xs font-semibold transition-colors ${m === mode ? LIVE_MODE_STYLE[m] : 'text-muted-foreground hover:bg-accent disabled:hover:bg-transparent'}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden /> {LIVE_MODES[m].label}
          </button>
        );
      })}
    </div>
  );
}
