import type { FestiveSeason } from './festive';

export interface FestiveOptions {
  /** Folder of the hat pictures. */
  assets?: string;
  /** Colours of the New Year paper, beside gold. */
  colours?: string[];
  /** The section that shows the fireworks. */
  hero?: string;
  /** Milliseconds before the hat is set down. */
  delay?: number;
}

export function startFestive(season: FestiveSeason, options?: FestiveOptions): () => void;
export function festiveWithSwitch(
  season: FestiveSeason,
  button: HTMLButtonElement | null,
  options?: FestiveOptions,
): () => void;
