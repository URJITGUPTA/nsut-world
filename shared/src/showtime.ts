export const SHOWTIME_TITLE = 'Ten Minutes to Showtime';
export const SHOWTIME_LIMIT_MS = 10 * 60_000;

export type ShowtimeStage = 'available' | 'fountain' | 'canteen' | 'return' | 'complete' | 'expired';

export interface ShowtimeStatus {
  stage: ShowtimeStage;
  objective: string;
  endsAt?: number;
  marker: { x: number; y: number };
}

export interface NpcDialogue {
  name: string;
  text: string;
  questions?: 'ai' | 'guide';
  choice?: DialogueChoice;
  choices?: DialogueChoice[];
}

export interface DialogueChoice {
  action: string;
  label: string;
}
