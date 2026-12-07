export interface BotLevel {
  id: string;
  name: string;
  elo: number;
  title: string;
  avatar: string;
  tagline: string;
  maxDepth: number;
  timeLimitMs: number;
  useQuiescence: boolean;
  useBook: boolean;
  bookMaxPly: number;
  noiseCp: number;        // Evaluation noise in centipawns (0 = pure engine)
  blunderChance: number;  // Chance [0..1] to pick from wider suboptimal candidate pool
  multiChoiceMarginCp: number; // Pick weighted-random within this cp margin of best
}

export const BOT_LEVELS: BotLevel[] = [
  {
    id: 'elo-400',
    name: 'Rusty Pawn',
    elo: 400,
    title: 'Beginner',
    avatar: '🐣',
    tagline: 'Just learned how the knight moves. Expect loose pieces and wild swings!',
    maxDepth: 1,
    timeLimitMs: 120,
    useQuiescence: false,
    useBook: false,
    bookMaxPly: 0,
    noiseCp: 240,
    blunderChance: 0.35,
    multiChoiceMarginCp: 320,
  },
  {
    id: 'elo-700',
    name: 'Casual Knight',
    elo: 700,
    title: 'Novice',
    avatar: '🐴',
    tagline: 'Likes early attacks and simple captures, but often misses two-move tactics.',
    maxDepth: 2,
    timeLimitMs: 180,
    useQuiescence: false,
    useBook: true,
    bookMaxPly: 3,
    noiseCp: 135,
    blunderChance: 0.16,
    multiChoiceMarginCp: 160,
  },
  {
    id: 'elo-1000',
    name: 'Club Bishop',
    elo: 1000,
    title: 'Casual Club',
    avatar: '🦊',
    tagline: 'Develops pieces sensibly and spots basic forks, pins, and hanging material.',
    maxDepth: 3,
    timeLimitMs: 260,
    useQuiescence: true,
    useBook: true,
    bookMaxPly: 6,
    noiseCp: 65,
    blunderChance: 0.06,
    multiChoiceMarginCp: 75,
  },
  {
    id: 'elo-1250',
    name: 'Tactical Rook',
    elo: 1250,
    title: 'Intermediate',
    avatar: '🦉',
    tagline: 'Solid opening fundamentals and sharp short-range calculation.',
    maxDepth: 4,
    timeLimitMs: 360,
    useQuiescence: true,
    useBook: true,
    bookMaxPly: 10,
    noiseCp: 28,
    blunderChance: 0.02,
    multiChoiceMarginCp: 35,
  },
  {
    id: 'elo-1500',
    name: 'Garbo Challenger',
    elo: 1500,
    title: 'Strong Club',
    avatar: '🐺',
    tagline: 'Sharp tactics, sound positional play, and strong endgame technique (~1500 Elo).',
    maxDepth: 5,
    timeLimitMs: 550,
    useQuiescence: true,
    useBook: true,
    bookMaxPly: 14,
    noiseCp: 10,
    blunderChance: 0,
    multiChoiceMarginCp: 16,
  },
  {
    id: 'elo-1800',
    name: 'Garbo Grandmaster',
    elo: 1800,
    title: 'Full Engine',
    avatar: '🤖',
    tagline: 'Uncapped Garbo search with full transposition table, PVS, and Peesto evaluation.',
    maxDepth: 9,
    timeLimitMs: 1150,
    useQuiescence: true,
    useBook: true,
    bookMaxPly: 18,
    noiseCp: 0,
    blunderChance: 0,
    multiChoiceMarginCp: 0,
  },
];

export function getBotLevelById(id: string): BotLevel {
  return BOT_LEVELS.find((l) => l.id === id) ?? BOT_LEVELS[4]; // default 1500 Elo
}
