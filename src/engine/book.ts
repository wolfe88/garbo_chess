import { Chess } from 'chess.js';

export interface OpeningInfo {
  eco: string;
  name: string;
  moves: string;
}

// Popular ECO openings ordered so longest matching move prefix wins
export const OPENINGS: OpeningInfo[] = [
  { eco: 'A00', name: 'Polish (Sokolsky) Opening', moves: 'b4' },
  { eco: 'A01', name: 'Nimzowitsch-Larsen Attack', moves: 'b3' },
  { eco: 'A02', name: "Bird's Opening", moves: 'f4' },
  { eco: 'A04', name: 'Reti Opening', moves: 'Nf3' },
  { eco: 'A05', name: 'King’s Indian Attack', moves: 'Nf3 Nf6 g3' },
  { eco: 'A10', name: 'English Opening', moves: 'c4' },
  { eco: 'A15', name: 'English Opening: Anglo-Indian', moves: 'c4 Nf6' },
  { eco: 'A20', name: 'English Opening: Reversed Sicilian', moves: 'c4 e5' },
  { eco: 'A22', name: 'English Opening: Two Knights', moves: 'c4 e5 Nc3 Nf6' },
  { eco: 'A30', name: 'English Opening: Symmetrical', moves: 'c4 c5' },
  { eco: 'A40', name: "Queen's Pawn Opening", moves: 'd4' },
  { eco: 'A43', name: 'Old Benoni Defense', moves: 'd4 c5' },
  { eco: 'A45', name: 'Trompowsky Attack', moves: 'd4 Nf6 Bg5' },
  { eco: 'A46', name: 'Torre Attack', moves: 'd4 Nf6 Nf3 e6 Bg5' },
  { eco: 'A48', name: 'London System', moves: 'd4 Nf6 Nf3 g6 Bf4' },
  { eco: 'D02', name: 'London System', moves: 'd4 d5 Nf3 Nf6 Bf4' },
  { eco: 'D00', name: 'London System: Accelerated', moves: 'd4 d5 Bf4' },
  { eco: 'A52', name: 'Budapest Gambit', moves: 'd4 Nf6 c4 e5' },
  { eco: 'A56', name: 'Benoni Defense', moves: 'd4 Nf6 c4 c5 d5' },
  { eco: 'A57', name: 'Benko Gambit', moves: 'd4 Nf6 c4 c5 d5 b5' },
  { eco: 'A80', name: 'Dutch Defense', moves: 'd4 f5' },
  { eco: 'B00', name: "King's Pawn Opening", moves: 'e4' },
  { eco: 'B00', name: 'Nimzowitsch Defense', moves: 'e4 Nc6' },
  { eco: 'B01', name: 'Scandinavian Defense', moves: 'e4 d5' },
  { eco: 'B01', name: 'Scandinavian Defense: Main Line', moves: 'e4 d5 exd5 Qxd5 Nc3 Qa5' },
  { eco: 'B01', name: 'Scandinavian Defense: Modern', moves: 'e4 d5 exd5 Nf6' },
  { eco: 'B02', name: "Alekhine's Defense", moves: 'e4 Nf6' },
  { eco: 'B06', name: 'Modern Defense', moves: 'e4 g6' },
  { eco: 'B07', name: 'Pirc Defense', moves: 'e4 d6 d4 Nf6 Nc3 g6' },
  { eco: 'B10', name: 'Caro-Kann Defense', moves: 'e4 c6' },
  { eco: 'B12', name: 'Caro-Kann: Advance Variation', moves: 'e4 c6 d4 d5 e5' },
  { eco: 'B13', name: 'Caro-Kann: Exchange Variation', moves: 'e4 c6 d4 d5 exd5 cxd5' },
  { eco: 'B14', name: 'Caro-Kann: Panov-Botvinnik Attack', moves: 'e4 c6 d4 d5 exd5 cxd5 c4' },
  { eco: 'B18', name: 'Caro-Kann: Classical Variation', moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5' },
  { eco: 'B20', name: 'Sicilian Defense', moves: 'e4 c5' },
  { eco: 'B21', name: 'Sicilian: Smith-Morra Gambit', moves: 'e4 c5 d4 cxd4 c3' },
  { eco: 'B22', name: 'Sicilian: Alapin Variation', moves: 'e4 c5 c3' },
  { eco: 'B23', name: 'Closed Sicilian', moves: 'e4 c5 Nc3' },
  { eco: 'B23', name: 'Sicilian: Grand Prix Attack', moves: 'e4 c5 Nc3 Nc6 f4' },
  { eco: 'B30', name: 'Sicilian: Rossolimo Variation', moves: 'e4 c5 Nf3 Nc6 Bb5' },
  { eco: 'B33', name: 'Sicilian: Sveshnikov Variation', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5' },
  { eco: 'B35', name: 'Sicilian: Accelerated Dragon', moves: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 g6' },
  { eco: 'B40', name: 'Sicilian: French Variation', moves: 'e4 c5 Nf3 e6' },
  { eco: 'B50', name: 'Open Sicilian', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4' },
  { eco: 'B70', name: 'Sicilian: Dragon Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6' },
  { eco: 'B80', name: 'Sicilian: Scheveningen Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6' },
  { eco: 'B90', name: 'Sicilian: Najdorf Variation', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6' },
  { eco: 'C00', name: 'French Defense', moves: 'e4 e6' },
  { eco: 'C01', name: 'French Defense: Exchange Variation', moves: 'e4 e6 d4 d5 exd5 exd5' },
  { eco: 'C02', name: 'French Defense: Advance Variation', moves: 'e4 e6 d4 d5 e5' },
  { eco: 'C03', name: 'French Defense: Tarrasch Variation', moves: 'e4 e6 d4 d5 Nd2' },
  { eco: 'C11', name: 'French Defense: Classical', moves: 'e4 e6 d4 d5 Nc3 Nf6' },
  { eco: 'C15', name: 'French Defense: Winawer Variation', moves: 'e4 e6 d4 d5 Nc3 Bb4' },
  { eco: 'C20', name: "King's Pawn Game: Open", moves: 'e4 e5' },
  { eco: 'C21', name: 'Center Game', moves: 'e4 e5 d4 exd4' },
  { eco: 'C23', name: "Bishop's Opening", moves: 'e4 e5 Bc4' },
  { eco: 'C25', name: 'Vienna Game', moves: 'e4 e5 Nc3' },
  { eco: 'C30', name: "King's Gambit", moves: 'e4 e5 f4' },
  { eco: 'C40', name: "King's Knight Opening", moves: 'e4 e5 Nf3' },
  { eco: 'C41', name: 'Philidor Defense', moves: 'e4 e5 Nf3 d6' },
  { eco: 'C42', name: "Petrov's (Russian) Defense", moves: 'e4 e5 Nf3 Nf6' },
  { eco: 'C44', name: 'Scotch Game', moves: 'e4 e5 Nf3 Nc6 d4' },
  { eco: 'C45', name: 'Scotch Game: Main Line', moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4' },
  { eco: 'C46', name: 'Three Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3' },
  { eco: 'C47', name: 'Four Knights Game', moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6' },
  { eco: 'C50', name: 'Italian Game', moves: 'e4 e5 Nf3 Nc6 Bc4' },
  { eco: 'C50', name: 'Italian Game: Giuoco Pianissimo', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3' },
  { eco: 'C51', name: 'Evans Gambit', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4' },
  { eco: 'C53', name: 'Italian Game: Giuoco Piano', moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3' },
  { eco: 'C55', name: 'Italian Game: Two Knights Defense', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6' },
  { eco: 'C57', name: 'Two Knights: Fried Liver / Knight Attack', moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5' },
  { eco: 'C60', name: 'Ruy Lopez (Spanish Game)', moves: 'e4 e5 Nf3 Nc6 Bb5' },
  { eco: 'C65', name: 'Ruy Lopez: Berlin Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6' },
  { eco: 'C68', name: 'Ruy Lopez: Exchange Variation', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6' },
  { eco: 'C70', name: 'Ruy Lopez: Morphy Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4' },
  { eco: 'C84', name: 'Ruy Lopez: Closed Defense', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7' },
  { eco: 'C89', name: 'Ruy Lopez: Marshall Attack', moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5' },
  { eco: 'D00', name: "Queen's Pawn Game", moves: 'd4 d5' },
  { eco: 'D04', name: 'Colle System', moves: 'd4 d5 Nf3 Nf6 e3' },
  { eco: 'D06', name: "Queen's Gambit", moves: 'd4 d5 c4' },
  { eco: 'D07', name: 'Chigorin Defense', moves: 'd4 d5 c4 Nc6' },
  { eco: 'D08', name: 'Albin Countergambit', moves: 'd4 d5 c4 e5' },
  { eco: 'D10', name: 'Slav Defense', moves: 'd4 d5 c4 c6' },
  { eco: 'D15', name: 'Slav Defense: Main Line', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3' },
  { eco: 'D20', name: "Queen's Gambit Accepted", moves: 'd4 d5 c4 dxc4' },
  { eco: 'D30', name: "Queen's Gambit Declined", moves: 'd4 d5 c4 e6' },
  { eco: 'D35', name: 'QGD: Exchange Variation', moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5' },
  { eco: 'D37', name: "Queen's Gambit Declined: Three Knights", moves: 'd4 d5 c4 e6 Nc3 Nf6 Nf3' },
  { eco: 'D43', name: 'Semi-Slav Defense', moves: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6' },
  { eco: 'E00', name: 'Catalan Opening', moves: 'd4 Nf6 c4 e6 g3' },
  { eco: 'E12', name: "Queen's Indian Defense", moves: 'd4 Nf6 c4 e6 Nf3 b6' },
  { eco: 'E15', name: 'Bogo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nf3 Bb4+' },
  { eco: 'E20', name: 'Nimzo-Indian Defense', moves: 'd4 Nf6 c4 e6 Nc3 Bb4' },
  { eco: 'E60', name: "King's Indian Defense", moves: 'd4 Nf6 c4 g6' },
  { eco: 'E70', name: "King's Indian: Classical", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6' },
  { eco: 'E80', name: "King's Indian: Sämisch Variation", moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3' },
  { eco: 'D80', name: 'Grünfeld Defense', moves: 'd4 Nf6 c4 g6 Nc3 d5' },
];

export function detectOpening(sanHistory: string[]): OpeningInfo | null {
  if (sanHistory.length === 0) return null;
  const line = sanHistory.join(' ');
  let best: OpeningInfo | null = null;
  let bestLen = 0;
  for (const op of OPENINGS) {
    if (line === op.moves || line.startsWith(op.moves + ' ')) {
      if (op.moves.length > bestLen) {
        best = op;
        bestLen = op.moves.length;
      }
    }
  }
  return best;
}

// Curated opening book lines (in SAN sequences) compiled lazily into a FEN-prefix -> weighted UCI moves map
const BOOK_LINES: Array<{ weight: number; line: string }> = [
  // Open Games (1.e4 e5)
  { weight: 10, line: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O' },
  { weight: 8,  line: 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5' },
  { weight: 10, line: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O a6' },
  { weight: 8,  line: 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O O-O' },
  { weight: 7,  line: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5' },
  { weight: 6,  line: 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O' },
  { weight: 5,  line: 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7' },
  // Sicilian Defense (1.e4 c5)
  { weight: 10, line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e5 Nb3 Be7 O-O O-O' },
  { weight: 8,  line: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6' },
  { weight: 8,  line: 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5' },
  { weight: 7,  line: 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Nc3 Qc7 Bd3 Nf6 O-O' },
  { weight: 6,  line: 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4' },
  { weight: 5,  line: 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6 Be3 Nf6' },
  // French & Caro-Kann & Scandinavian
  { weight: 7,  line: 'e4 e6 d4 d5 Nc3 Nf6 e5 Nfd7 f4 c5 Nf3 Nc6 Be3' },
  { weight: 6,  line: 'e4 e6 d4 d5 Nd2 c5 exd5 Qxd5 Ngf3 cxd4 Bc4 Qd6 O-O Nf6' },
  { weight: 8,  line: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7' },
  { weight: 7,  line: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nc6' },
  { weight: 5,  line: 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6' },
  // Queen's Gambit & Slav & London
  { weight: 10, line: 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bg5 O-O e3 h6 Bh4 b6' },
  { weight: 8,  line: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7' },
  { weight: 8,  line: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4' },
  { weight: 7,  line: 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5' },
  { weight: 7,  line: 'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O' },
  { weight: 6,  line: 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6' },
  // Indian Defenses & Catalan & English
  { weight: 9,  line: 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O Nc6' },
  { weight: 8,  line: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6' },
  { weight: 7,  line: 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5' },
  { weight: 7,  line: 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6' },
  { weight: 6,  line: 'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 h3 Nbd7 O-O' },
  { weight: 7,  line: 'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 Bb4 Bg2 O-O O-O e4' },
  { weight: 6,  line: 'c4 Nf6 Nc3 e6 Nf3 d5 d4 Be7 Bg5 O-O e3 h6' },
  { weight: 6,  line: 'Nf3 d5 g3 Nf6 Bg2 c6 O-O Bf5 d3 e6 Nbd2 h6' },
];

export interface BookEntry {
  uci: string;
  weight: number;
}

let compiledBook: Map<string, BookEntry[]> | null = null;

function fenKey(fen: string): string {
  // Position + turn + castling (ignore ep & clocks for transposition friendliness)
  const parts = fen.split(' ');
  return `${parts[0]} ${parts[1]} ${parts[2]}`;
}

export function getBookMoves(fen: string): BookEntry[] {
  if (!compiledBook) {
    compiledBook = new Map<string, BookEntry[]>();
    const chess = new Chess();
    for (const { weight, line } of BOOK_LINES) {
      chess.reset();
      const tokens = line.split(/\s+/);
      for (const san of tokens) {
        const key = fenKey(chess.fen());
        const move = chess.move(san);
        if (!move) break;
        const uci = move.from + move.to + (move.promotion ?? '');
        let list = compiledBook.get(key);
        if (!list) {
          list = [];
          compiledBook.set(key, list);
        }
        const existing = list.find((e) => e.uci === uci);
        if (existing) {
          existing.weight += weight;
        } else {
          list.push({ uci, weight });
        }
      }
    }
  }
  return compiledBook.get(fenKey(fen)) ?? [];
}

export function pickBookMove(fen: string): string | null {
  const entries = getBookMoves(fen);
  if (entries.length === 0) return null;
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e.uci;
  }
  return entries[0].uci;
}
