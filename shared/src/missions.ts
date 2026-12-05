export type CampusMissionId = 'passport' | 'goal' | 'ride' | 'mess';

export interface CampusMission {
  id: CampusMissionId;
  title: string;
  objective: string;
  complete: boolean;
  marker?: { x: number; y: number };
}

export interface MissionJournal {
  missions: CampusMission[];
  discoveries: string[];
  hiddenCount: number;
  readyToPin: boolean;
}

export const PASSPORT_STOPS = [
  { area: 'temple', name: 'Campus Temple', x: 3, y: 8, clue: 'Find the stamp beside the shrine walkway.' },
  { area: 'library', name: 'Central Library', x: 16, y: 14, clue: 'Look for the stamp in the aisle by the shelves.' },
  { area: 'apj-2', name: 'APJ-2', x: 10, y: 21, clue: 'Check the lit aisle beside the back desk rows.' },
  { area: 'campus', name: 'Chill Point', x: 17, y: 8, clue: 'Check the paving in front of the roadside counter.' },
] as const;
