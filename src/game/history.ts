import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface TimelineNode {
  fen: string;
  turn: Color;
  san: string | null;
  uci: string | null;
  from: Square | null;
  to: Square | null;
  captured: PieceSymbol | null;
  promotion: PieceSymbol | null;
  flags: string;
  inCheck: boolean;
}

export interface MaterialBalance {
  capturedByWhite: PieceSymbol[]; // Black pieces captured by White, ordered q,r,b,n,p
  capturedByBlack: PieceSymbol[]; // White pieces captured by Black, ordered q,r,b,n,p
  whiteAdvantage: number;         // >0 White leads, <0 Black leads
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const START_COUNTS: Record<PieceSymbol, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
  k: 1,
};

const DISPLAY_ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

export class GameHistory {
  nodes: TimelineNode[] = [];
  cursor = 0;
  initialFen = START_FEN;

  constructor(fen = START_FEN) {
    this.reset(fen);
  }

  reset(fen = START_FEN): void {
    const chess = new Chess(fen);
    this.initialFen = chess.fen();
    this.nodes = [
      {
        fen: chess.fen(),
        turn: chess.turn(),
        san: null,
        uci: null,
        from: null,
        to: null,
        captured: null,
        promotion: null,
        flags: '',
        inCheck: chess.inCheck(),
      },
    ];
    this.cursor = 0;
  }

  loadPgn(pgn: string): boolean {
    try {
      const chess = new Chess();
      chess.loadPgn(pgn.trim());
      const verboseHistory = chess.history({ verbose: true });
      const startHeader = chess.getHeaders()['FEN'];
      const startFen = startHeader ? startHeader : START_FEN;
      this.reset(startFen);
      const replay = new Chess(startFen);
      for (const mv of verboseHistory) {
        const applied = replay.move({
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion,
        });
        if (!applied) break;
        this.nodes.push(this.nodeFromMove(replay, applied));
      }
      this.cursor = this.nodes.length - 1;
      return true;
    } catch {
      return false;
    }
  }

  private nodeFromMove(chessAfter: Chess, move: Move): TimelineNode {
    return {
      fen: chessAfter.fen(),
      turn: chessAfter.turn(),
      san: move.san,
      uci: move.from + move.to + (move.promotion ?? ''),
      from: move.from,
      to: move.to,
      captured: move.captured ?? null,
      promotion: move.promotion ?? null,
      flags: move.flags,
      inCheck: chessAfter.inCheck(),
    };
  }

  current(): TimelineNode {
    return this.nodes[this.cursor];
  }

  getChess(): Chess {
    return new Chess(this.current().fen);
  }

  makeMove(from: Square, to: Square, promotion?: PieceSymbol): Move | null {
    const chess = this.getChess();
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) return null;
      // Truncate any future redo branch if playing from a past position
      if (this.cursor < this.nodes.length - 1) {
        this.nodes = this.nodes.slice(0, this.cursor + 1);
      }
      this.nodes.push(this.nodeFromMove(chess, move));
      this.cursor = this.nodes.length - 1;
      return move;
    } catch {
      return null;
    }
  }

  makeUciMove(uci: string): Move | null {
    if (uci.length < 4) return null;
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length >= 5 ? (uci[4] as PieceSymbol) : undefined;
    return this.makeMove(from, to, promotion);
  }

  canUndo(): boolean {
    return this.cursor > 0;
  }

  canRedo(): boolean {
    return this.cursor < this.nodes.length - 1;
  }

  stepBack(): boolean {
    if (this.cursor > 0) {
      this.cursor--;
      return true;
    }
    return false;
  }

  stepForward(): boolean {
    if (this.cursor < this.nodes.length - 1) {
      this.cursor++;
      return true;
    }
    return false;
  }

  jumpTo(index: number): boolean {
    if (index >= 0 && index < this.nodes.length) {
      this.cursor = index;
      return true;
    }
    return false;
  }

  // Smart Undo: in vs-bot mode, steps back to human's previous turn
  undoTurn(vsBot: boolean, humanColor: Color, botThinking: boolean): boolean {
    if (this.cursor === 0) return false;
    if (!vsBot) {
      return this.stepBack();
    }
    if (botThinking) {
      // Human just moved and bot hasn't replied yet -> undo 1 ply back to human
      return this.stepBack();
    }
    const curTurn = this.current().turn;
    if (curTurn === humanColor && this.cursor >= 2) {
      this.cursor -= 2;
      return true;
    }
    // If game ended on bot's turn (e.g. human just checkmated bot), undo 1 ply back to human
    return this.stepBack();
  }

  // Smart Redo: in vs-bot mode, steps forward a full turn if available
  redoTurn(vsBot: boolean, humanColor: Color): boolean {
    if (!this.canRedo()) return false;
    if (!vsBot) {
      return this.stepForward();
    }
    if (this.current().turn === humanColor && this.cursor + 2 < this.nodes.length) {
      this.cursor += 2;
      return true;
    }
    return this.stepForward();
  }

  getActiveSanHistory(): string[] {
    const res: string[] = [];
    for (let i = 1; i <= this.cursor; i++) {
      if (this.nodes[i].san) res.push(this.nodes[i].san!);
    }
    return res;
  }

  getAllSanHistory(): string[] {
    const res: string[] = [];
    for (let i = 1; i < this.nodes.length; i++) {
      if (this.nodes[i].san) res.push(this.nodes[i].san!);
    }
    return res;
  }

  getActiveFens(): string[] {
    const res: string[] = [];
    for (let i = 0; i <= this.cursor; i++) {
      res.push(this.nodes[i].fen);
    }
    return res;
  }

  isThreefoldRepetition(): boolean {
    const key = (f: string) => f.split(' ').slice(0, 4).join(' ');
    const target = key(this.current().fen);
    let count = 0;
    for (let i = 0; i <= this.cursor; i++) {
      if (key(this.nodes[i].fen) === target) count++;
    }
    return count >= 3;
  }

  exportPgn(whiteName = 'White', blackName = 'Black'): string {
    const chess = new Chess(this.initialFen);
    chess.setHeader('Event', 'Garbo Chess Game');
    chess.setHeader('Site', 'Garbo Chess Web');
    chess.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
    chess.setHeader('White', whiteName);
    chess.setHeader('Black', blackName);
    if (this.initialFen !== START_FEN) {
      chess.setHeader('SetUp', '1');
      chess.setHeader('FEN', this.initialFen);
    }
    for (let i = 1; i <= this.cursor; i++) {
      const n = this.nodes[i];
      if (n.from && n.to) {
        chess.move({ from: n.from, to: n.to, promotion: n.promotion ?? undefined });
      }
    }
    return chess.pgn();
  }

  getMaterialBalance(): MaterialBalance {
    const chess = this.getChess();
    const board = chess.board();
    const wCounts: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
    const bCounts: Record<PieceSymbol, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };

    for (const row of board) {
      for (const cell of row) {
        if (!cell) continue;
        if (cell.color === 'w') wCounts[cell.type]++;
        else bCounts[cell.type]++;
      }
    }

    const capturedByWhite: PieceSymbol[] = [];
    const capturedByBlack: PieceSymbol[] = [];
    let wMat = 0;
    let bMat = 0;

    for (const pt of DISPLAY_ORDER) {
      wMat += wCounts[pt] * PIECE_VALUES[pt];
      bMat += bCounts[pt] * PIECE_VALUES[pt];
      const missingBlack = Math.max(0, START_COUNTS[pt] - bCounts[pt]);
      for (let i = 0; i < missingBlack; i++) capturedByWhite.push(pt);
      const missingWhite = Math.max(0, START_COUNTS[pt] - wCounts[pt]);
      for (let i = 0; i < missingWhite; i++) capturedByBlack.push(pt);
    }

    return {
      capturedByWhite,
      capturedByBlack,
      whiteAdvantage: wMat - bMat,
    };
  }
}
