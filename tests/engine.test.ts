import { describe, expect, it } from 'vitest';
import { FastBoard } from '../src/engine/board';
import { detectOpening, pickBookMove } from '../src/engine/book';
import { getBotLevelById } from '../src/engine/levels';
import { GarboEngine } from '../src/engine/search';
import { GameHistory, START_FEN } from '../src/game/history';

describe('FastBoard Move Generation (Perft)', () => {
  it('matches standard start position perft depths 1..4', () => {
    const b = new FastBoard(START_FEN);
    expect(b.perft(1)).toBe(20);
    expect(b.perft(2)).toBe(400);
    expect(b.perft(3)).toBe(8902);
    expect(b.perft(4)).toBe(197281);
  });

  it('matches Kiwipete complex position (castling, EP, promotions, pins) perft 1..3', () => {
    const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    const b = new FastBoard(kiwipete);
    expect(b.perft(1)).toBe(48);
    expect(b.perft(2)).toBe(2039);
    expect(b.perft(3)).toBe(97862);
  });

  it('matches En Passant discovered-check pin position (CPW Position 3)', () => {
    const pos3 = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1';
    const b = new FastBoard(pos3);
    expect(b.perft(1)).toBe(14);
    expect(b.perft(2)).toBe(191);
    expect(b.perft(3)).toBe(2812);
    expect(b.perft(4)).toBe(43238);
  });

  it('preserves exact Zobrist hash and incremental eval after make/unmake', () => {
    const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    const b = new FastBoard(kiwipete);
    const origLo = b.hashLo;
    const origHi = b.hashHi;
    const origEval = b.evaluate();
    const moves = b.getLegalMoves();
    for (const m of moves) {
      expect(b.makeMove(m)).toBe(true);
      b.unmakeMove();
      expect(b.hashLo).toBe(origLo);
      expect(b.hashHi).toBe(origHi);
      expect(b.evaluate()).toBe(origEval);
    }
  });
});

describe('GarboEngine Tactics & Difficulty Levels', () => {
  it('finds Mate in 1 immediately', () => {
    const engine = new GarboEngine();
    // Scholar's mate setup: White Queen on h5, Bishop on c4 -> Qxf7#
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 3';
    const res = engine.searchBestMove(fen, getBotLevelById('elo-1500'));
    expect(res.bestMoveUci).toBe('h5f7');
    expect(res.mateIn).toBe(1);
  });

  it('finds Mate in 2 cleanly at 1500 Elo', () => {
    const engine = new GarboEngine();
    // Classic back-rank sacrifice: 1. Re8+ Rxe8 2. Rxe8#
    const fen = '3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1';
    const res = engine.searchBestMove(fen, getBotLevelById('elo-1500'));
    expect(res.bestMoveUci).toBe('e2e8');
    expect(res.mateIn).toBe(2);
  });

  it('captures an undefended enemy Queen at 1250+ Elo', () => {
    const engine = new GarboEngine();
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
    const res = engine.searchBestMove(fen, getBotLevelById('elo-1250'));
    expect(res.bestMoveUci).toBe('f3d4');
  });

  it('returns opening book move on move 1 for 1500 Elo', () => {
    expect(pickBookMove(START_FEN)).toBeTruthy();
    expect(detectOpening(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'])?.name)
      .toContain('Najdorf');
  });
});

describe('GameHistory Undo / Redo / Branching', () => {
  it('supports undo, redo, smart vs-bot undo, and timeline branching', () => {
    const h = new GameHistory();
    expect(h.makeMove('e2', 'e4')).toBeTruthy();
    expect(h.makeMove('e7', 'e5')).toBeTruthy();
    expect(h.makeMove('g1', 'f3')).toBeTruthy();
    expect(h.makeMove('b8', 'c6')).toBeTruthy();

    expect(h.cursor).toBe(4);
    // Smart undo in vs-bot mode as White steps back 2 plies (to ply 2, White's turn)
    expect(h.undoTurn(true, 'w', false)).toBe(true);
    expect(h.cursor).toBe(2);
    expect(h.canRedo()).toBe(true);

    // Smart redo restores full turn back to ply 4
    expect(h.redoTurn(true, 'w')).toBe(true);
    expect(h.cursor).toBe(4);

    // Undo again and play a different move (d2d4) -> branches cleanly
    h.undoTurn(true, 'w', false);
    expect(h.makeMove('d2', 'd4')).toBeTruthy();
    expect(h.cursor).toBe(3);
    expect(h.canRedo()).toBe(false);
    expect(h.getActiveSanHistory()).toEqual(['e4', 'e5', 'd4']);
  });
});
