import {
  BLACK,
  EMPTY,
  FastBoard,
  KING,
  moveCaptured,
  moveFrom,
  movePromo,
  moveTo,
  moveToUci,
  QUEEN,
  WHITE,
} from './board';
import { pickBookMove } from './book';
import { BotLevel } from './levels';

export const INF = 30000;
export const MATE_SCORE = 29000;
export const MATE_THRESHOLD = 28000;

const TT_BITS = 18;
const TT_SIZE = 1 << TT_BITS;
const TT_MASK = TT_SIZE - 1;

const TT_NONE = 0;
const TT_EXACT = 1;
const TT_ALPHA = 2;
const TT_BETA = 3;

const MVV_VALUE = [0, 100, 320, 330, 500, 950, 10000];
const MAX_SEARCH_PLY = 96;

export interface SearchResult {
  bestMoveUci: string;
  scoreWhiteCp: number;   // Evaluation from White's perspective in centipawns
  mateIn: number | null;  // Positive = White mates in N moves, Negative = Black mates in N
  depth: number;
  nodes: number;
  timeMs: number;
  fromBook: boolean;
}

export class GarboEngine {
  private ttKeyHi = new Uint32Array(TT_SIZE);
  private ttMove = new Int32Array(TT_SIZE);
  private ttScore = new Int16Array(TT_SIZE);
  private ttDepth = new Int8Array(TT_SIZE);
  private ttFlag = new Uint8Array(TT_SIZE);

  private plyMoves: Int32Array[] = [];
  private plyScores: Int32Array[] = [];
  private killers1 = new Int32Array(MAX_SEARCH_PLY);
  private killers2 = new Int32Array(MAX_SEARCH_PLY);
  private history = new Int32Array(2 * 128 * 128);

  private repHashLo = new Uint32Array(512);
  private repHashHi = new Uint32Array(512);
  private repBaseLen = 0;

  private nodes = 0;
  private stopTime = 0;
  private aborted = false;
  private useQuiescence = true;

  constructor() {
    for (let i = 0; i < MAX_SEARCH_PLY; i++) {
      this.plyMoves.push(new Int32Array(256));
      this.plyScores.push(new Int32Array(256));
    }
  }

  clearTT(): void {
    this.ttFlag.fill(TT_NONE);
    this.history.fill(0);
    this.killers1.fill(0);
    this.killers2.fill(0);
  }

  private setupRepetitionHistory(historyFens: string[]): void {
    let idx = 0;
    const tmp = new FastBoard();
    const start = Math.max(0, historyFens.length - 120);
    for (let i = start; i < historyFens.length; i++) {
      tmp.loadFen(historyFens[i]);
      this.repHashLo[idx] = tmp.hashLo;
      this.repHashHi[idx] = tmp.hashHi;
      idx++;
    }
    this.repBaseLen = idx;
  }

  private isRepetition(board: FastBoard, searchPly: number): boolean {
    if (searchPly === 0) return false;
    const totalLen = this.repBaseLen + searchPly;
    const lo = board.hashLo;
    const hi = board.hashHi;
    // Scan backwards through current search path & game history
    const minIdx = Math.max(0, totalLen - board.halfMove - 2);
    for (let i = totalLen - 2; i >= minIdx; i--) {
      if (this.repHashLo[i] === lo && this.repHashHi[i] === hi) {
        return true;
      }
    }
    return false;
  }

  private scoreMoves(
    board: FastBoard,
    moves: Int32Array,
    scores: Int32Array,
    count: number,
    ttBest: number,
    ply: number
  ): void {
    const k1 = this.killers1[ply];
    const k2 = this.killers2[ply];
    const sideOffset = board.side << 14;

    for (let i = 0; i < count; i++) {
      const m = moves[i];
      if (m === ttBest) {
        scores[i] = 2000000;
        continue;
      }
      const promo = movePromo(m);
      const cap = moveCaptured(m);
      if (cap !== EMPTY || promo !== 0) {
        const victimVal = cap !== EMPTY ? MVV_VALUE[cap & 7] : 0;
        const promoVal = promo !== 0 ? MVV_VALUE[promo] : 0;
        const attackerPt = board.board[moveFrom(m)] & 7;
        scores[i] = 1000000 + (victimVal + promoVal) * 16 - MVV_VALUE[attackerPt];
      } else if (m === k1) {
        scores[i] = 900000;
      } else if (m === k2) {
        scores[i] = 850000;
      } else {
        const hIdx = sideOffset | (moveFrom(m) << 7) | moveTo(m);
        scores[i] = this.history[hIdx];
      }
    }
  }

  private pickMove(moves: Int32Array, scores: Int32Array, count: number, startIdx: number): number {
    let bestIdx = startIdx;
    let bestScore = scores[startIdx];
    for (let i = startIdx + 1; i < count; i++) {
      if (scores[i] > bestScore) {
        bestScore = scores[i];
        bestIdx = i;
      }
    }
    if (bestIdx !== startIdx) {
      const tmpM = moves[startIdx];
      moves[startIdx] = moves[bestIdx];
      moves[bestIdx] = tmpM;
      const tmpS = scores[startIdx];
      scores[startIdx] = scores[bestIdx];
      scores[bestIdx] = tmpS;
    }
    return moves[startIdx];
  }

  private quiescence(board: FastBoard, alpha: number, beta: number, ply: number): number {
    if ((++this.nodes & 2047) === 0 && performance.now() >= this.stopTime) {
      this.aborted = true;
      return 0;
    }

    if (ply >= MAX_SEARCH_PLY - 2) {
      return board.evaluate();
    }

    const inCheck = board.inCheck();
    if (!inCheck) {
      const standPat = board.evaluate();
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;

      // Delta pruning when far behind even if capturing a queen
      if (standPat + 1050 < alpha && board.phase > 4) {
        return alpha;
      }
    }

    const moves = this.plyMoves[ply];
    const scores = this.plyScores[ply];
    const count = board.generatePseudoMoves(moves, !inCheck);
    this.scoreMoves(board, moves, scores, count, 0, ply);

    let legalMoves = 0;
    for (let i = 0; i < count; i++) {
      const m = this.pickMove(moves, scores, count, i);
      if (!board.makeMove(m)) continue;
      legalMoves++;
      const score = -this.quiescence(board, -beta, -alpha, ply + 1);
      board.unmakeMove();
      if (this.aborted) return 0;

      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }

    if (inCheck && legalMoves === 0) {
      return -MATE_SCORE + ply;
    }

    return alpha;
  }

  private alphaBeta(
    board: FastBoard,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
    allowNull: boolean
  ): number {
    if ((++this.nodes & 2047) === 0 && performance.now() >= this.stopTime) {
      this.aborted = true;
      return 0;
    }

    if (ply > 0) {
      if (board.halfMove >= 100 || this.isRepetition(board, ply)) {
        return 0;
      }
      if (ply >= MAX_SEARCH_PLY - 2) {
        return board.evaluate();
      }
    }

    const isPv = beta - alpha > 1;
    const inCheck = board.inCheck();
    if (inCheck) {
      depth++;
    }

    if (depth <= 0) {
      return this.useQuiescence
        ? this.quiescence(board, alpha, beta, ply)
        : board.evaluate();
    }

    // Record position hash on current search path for repetition detection
    this.repHashLo[this.repBaseLen + ply] = board.hashLo;
    this.repHashHi[this.repBaseLen + ply] = board.hashHi;

    // Transposition Table Lookup
    const ttIdx = board.hashLo & TT_MASK;
    let ttBest = 0;
    if (this.ttFlag[ttIdx] !== TT_NONE && this.ttKeyHi[ttIdx] === board.hashHi) {
      ttBest = this.ttMove[ttIdx];
      if (!isPv && this.ttDepth[ttIdx] >= depth) {
        let ttVal = this.ttScore[ttIdx];
        if (ttVal > MATE_THRESHOLD) ttVal -= ply;
        else if (ttVal < -MATE_THRESHOLD) ttVal += ply;
        const flag = this.ttFlag[ttIdx];
        if (flag === TT_EXACT) return ttVal;
        if (flag === TT_ALPHA && ttVal <= alpha) return alpha;
        if (flag === TT_BETA && ttVal >= beta) return beta;
      }
    }

    // Null Move Pruning
    if (
      allowNull &&
      !isPv &&
      !inCheck &&
      depth >= 3 &&
      board.phase > 2 &&
      board.evaluate() >= beta
    ) {
      const R = depth >= 6 ? 3 : 2;
      const prevEp = board.makeNullMove();
      const nullScore = -this.alphaBeta(board, depth - 1 - R, -beta, -beta + 1, ply + 1, false);
      board.unmakeNullMove(prevEp);
      if (this.aborted) return 0;
      if (nullScore >= beta && nullScore < MATE_THRESHOLD) {
        return beta;
      }
    }

    const moves = this.plyMoves[ply];
    const scores = this.plyScores[ply];
    const count = board.generatePseudoMoves(moves, false);
    this.scoreMoves(board, moves, scores, count, ttBest, ply);

    const origAlpha = alpha;
    let bestScore = -INF;
    let bestMove = 0;
    let legalCount = 0;

    for (let i = 0; i < count; i++) {
      const m = this.pickMove(moves, scores, count, i);
      if (!board.makeMove(m)) continue;
      legalCount++;

      const isQuiet = moveCaptured(m) === EMPTY && movePromo(m) === 0;
      let score = 0;

      if (legalCount === 1) {
        score = -this.alphaBeta(board, depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        // Late Move Reduction (LMR)
        let reduction = 0;
        if (depth >= 3 && legalCount >= 4 && isQuiet && !inCheck && !board.inCheck()) {
          reduction = legalCount >= 10 ? 2 : 1;
        }
        score = -this.alphaBeta(
          board,
          depth - 1 - reduction,
          -alpha - 1,
          -alpha,
          ply + 1,
          true
        );
        if (score > alpha && reduction > 0) {
          score = -this.alphaBeta(board, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        }
        if (score > alpha && score < beta) {
          score = -this.alphaBeta(board, depth - 1, -beta, -alpha, ply + 1, true);
        }
      }

      board.unmakeMove();
      if (this.aborted) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) {
            if (isQuiet) {
              if (this.killers1[ply] !== m) {
                this.killers2[ply] = this.killers1[ply];
                this.killers1[ply] = m;
              }
              const hIdx = ((board.side) << 14) | (moveFrom(m) << 7) | moveTo(m);
              const bonus = depth * depth;
              this.history[hIdx] = Math.min(750000, this.history[hIdx] + bonus);
            }
            break;
          }
        }
      }
    }

    if (legalCount === 0) {
      return inCheck ? -MATE_SCORE + ply : 0;
    }

    // Store in Transposition Table
    let storeScore = bestScore;
    if (storeScore > MATE_THRESHOLD) storeScore += ply;
    else if (storeScore < -MATE_THRESHOLD) storeScore -= ply;

    this.ttKeyHi[ttIdx] = board.hashHi;
    this.ttMove[ttIdx] = bestMove;
    this.ttScore[ttIdx] = storeScore;
    this.ttDepth[ttIdx] = depth;
    this.ttFlag[ttIdx] =
      bestScore <= origAlpha ? TT_ALPHA : bestScore >= beta ? TT_BETA : TT_EXACT;

    return bestScore;
  }

  private decayHistory(): void {
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] >>= 2;
    }
    this.killers1.fill(0);
    this.killers2.fill(0);
  }

  private toMateDistance(scoreSide: number, side: number): number | null {
    if (Math.abs(scoreSide) < MATE_THRESHOLD) return null;
    const plies = MATE_SCORE - Math.abs(scoreSide);
    const moves = Math.max(1, Math.ceil(plies / 2));
    const winnerIsWhite = (scoreSide > 0 && side === WHITE) || (scoreSide < 0 && side === BLACK);
    return winnerIsWhite ? moves : -moves;
  }

  searchBestMove(fen: string, level: BotLevel, historyFens: string[] = []): SearchResult {
    const startTime = performance.now();
    const board = new FastBoard(fen);
    const gamePly = Math.max(0, (board.fullMove - 1) * 2 + (board.side === BLACK ? 1 : 0));

    // Check Opening Book if allowed for this difficulty level
    if (level.useBook && gamePly < level.bookMaxPly) {
      const bookUci = pickBookMove(fen);
      if (bookUci) {
        const legal = board.getLegalMoves();
        const match = legal.find((m) => moveToUci(m) === bookUci);
        if (match !== undefined) {
          board.makeMove(match);
          const evalAfter = -board.evaluate();
          board.unmakeMove();
          const scoreWhite = board.side === WHITE ? evalAfter : -evalAfter;
          return {
            bestMoveUci: bookUci,
            scoreWhiteCp: scoreWhite,
            mateIn: null,
            depth: 0,
            nodes: 1,
            timeMs: Math.round(performance.now() - startTime),
            fromBook: true,
          };
        }
      }
    }

    const legalMoves = board.getLegalMoves();
    if (legalMoves.length === 0) {
      return {
        bestMoveUci: '',
        scoreWhiteCp: 0,
        mateIn: null,
        depth: 0,
        nodes: 0,
        timeMs: 0,
        fromBook: false,
      };
    }

    this.setupRepetitionHistory(historyFens.length > 0 ? historyFens : [fen]);
    this.decayHistory();
    this.nodes = 0;
    this.aborted = false;
    this.useQuiescence = level.useQuiescence;
    this.stopTime = startTime + level.timeLimitMs;

    const rootScores = new Int32Array(legalMoves.length);
    let completedDepth = 1;
    let bestMove = legalMoves[0];
    let bestExactScore = -INF;

    // Order root moves across iterative deepening iterations
    const orderedMoves = legalMoves.slice();

    for (let d = 1; d <= level.maxDepth; d++) {
      const iterScores = new Int32Array(orderedMoves.length);
      let iterBestMove = orderedMoves[0];
      let iterBestScore = -INF;

      // For pure engine (no multi-choice/noise), use alpha-beta pruning at root;
      // for noisy/multi-choice levels, evaluate each root move accurately so suboptimal choices are realistic!
      const needAllRootScores = level.noiseCp > 0 || level.multiChoiceMarginCp > 0;

      let alpha = -INF;
      const beta = INF;

      this.repHashLo[this.repBaseLen] = board.hashLo;
      this.repHashHi[this.repBaseLen] = board.hashHi;

      for (let i = 0; i < orderedMoves.length; i++) {
        const m = orderedMoves[i];
        board.makeMove(m);
        let sc: number;
        if (needAllRootScores || i === 0) {
          sc = -this.alphaBeta(board, d - 1, -beta, needAllRootScores ? INF : -alpha, 1, true);
        } else {
          sc = -this.alphaBeta(board, d - 1, -alpha - 1, -alpha, 1, true);
          if (sc > alpha && !this.aborted) {
            sc = -this.alphaBeta(board, d - 1, -beta, -alpha, 1, true);
          }
        }
        board.unmakeMove();

        if (this.aborted) break;
        iterScores[i] = sc;
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestMove = m;
        }
        if (sc > alpha) alpha = sc;
      }

      if (this.aborted && d > 1) {
        break;
      }

      completedDepth = d;
      bestMove = iterBestMove;
      bestExactScore = iterBestScore;

      // Sort orderedMoves & rootScores descending by iterScores for next iteration
      const pairs = orderedMoves.map((m, idx) => ({ m, s: iterScores[idx] }));
      pairs.sort((a, b) => b.s - a.s);
      for (let i = 0; i < pairs.length; i++) {
        orderedMoves[i] = pairs[i].m;
        rootScores[i] = pairs[i].s;
      }

      if (Math.abs(bestExactScore) > MATE_THRESHOLD) {
        break; // Found forced checkmate
      }
      if (performance.now() - startTime > level.timeLimitMs * 0.6) {
        break;
      }
    }

    // Select move according to bot difficulty personality
    let chosenMove = orderedMoves[0];
    let chosenScore = rootScores[0];

    const isMateIn1 = rootScores[0] >= MATE_SCORE - 2;
    if (isMateIn1 && (level.elo >= 700 || Math.random() < 0.7)) {
      chosenMove = orderedMoves[0];
      chosenScore = rootScores[0];
    } else if (orderedMoves.length > 1 && (level.noiseCp > 0 || level.multiChoiceMarginCp > 0)) {
      const isBlunderTurn = level.blunderChance > 0 && Math.random() < level.blunderChance;
      const noiseScale = isBlunderTurn ? level.noiseCp * 1.9 : level.noiseCp;
      const margin = isBlunderTurn ? level.multiChoiceMarginCp * 1.8 : level.multiChoiceMarginCp;

      let topNoisy = -INF * 2;
      const noisyScores = new Float64Array(orderedMoves.length);
      for (let i = 0; i < orderedMoves.length; i++) {
        // Triangular distribution centered at 0
        const jitter = (Math.random() - Math.random()) * noiseScale;
        const ns = rootScores[i] + jitter;
        noisyScores[i] = ns;
        if (ns > topNoisy) topNoisy = ns;
      }

      const candidates: number[] = [];
      for (let i = 0; i < orderedMoves.length; i++) {
        // Avoid walking into immediate mate-in-1 unless Rusty Pawn blunders
        if (rootScores[i] < -MATE_THRESHOLD && rootScores[0] > -MATE_THRESHOLD && level.elo >= 700) {
          continue;
        }
        if (noisyScores[i] >= topNoisy - margin) {
          candidates.push(i);
        }
      }

      if (candidates.length > 0) {
        const pickIdx = candidates[Math.floor(Math.random() * candidates.length)];
        chosenMove = orderedMoves[pickIdx];
        chosenScore = rootScores[pickIdx];
      }
    }

    const scoreWhiteCp = board.side === WHITE ? chosenScore : -chosenScore;
    const mateIn = this.toMateDistance(chosenScore, board.side);

    return {
      bestMoveUci: moveToUci(chosenMove),
      scoreWhiteCp,
      mateIn,
      depth: completedDepth,
      nodes: this.nodes,
      timeMs: Math.round(performance.now() - startTime),
      fromBook: false,
    };
  }

  analyzePosition(
    fen: string,
    timeLimitMs = 400,
    maxDepth = 7,
    historyFens: string[] = []
  ): SearchResult {
    return this.searchBestMove(
      fen,
      {
        id: 'analysis',
        name: 'Analysis',
        elo: 2000,
        title: 'Engine',
        avatar: '🔍',
        tagline: '',
        maxDepth,
        timeLimitMs,
        useQuiescence: true,
        useBook: false,
        bookMaxPly: 0,
        noiseCp: 0,
        blunderChance: 0,
        multiChoiceMarginCp: 0,
      },
      historyFens
    );
  }
}
