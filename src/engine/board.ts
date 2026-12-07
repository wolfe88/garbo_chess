import { PIECE_PHASE, PST_EG, PST_MG, TOTAL_PHASE } from './pst';

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const WHITE = 0;
export const BLACK = 1;

export const CASTLE_WK = 1;
export const CASTLE_WQ = 2;
export const CASTLE_BK = 4;
export const CASTLE_BQ = 8;

// Move encoding (32-bit int):
// bits 0..6:   from (0x88)
// bits 7..13:  to (0x88)
// bits 14..17: captured piece code (0..14)
// bits 18..20: promotion piece type (0, 2..5)
// bits 21..23: flags (0=normal, 1=doublePush, 2=ep, 3=castle)
export const FLAG_NORMAL = 0;
export const FLAG_DOUBLE = 1;
export const FLAG_EP = 2;
export const FLAG_CASTLE = 3;

export function encodeMove(
  from: number,
  to: number,
  captured = 0,
  promo = 0,
  flags = 0
): number {
  return from | (to << 7) | (captured << 14) | (promo << 18) | (flags << 21);
}

export function moveFrom(m: number): number {
  return m & 0x7f;
}
export function moveTo(m: number): number {
  return (m >> 7) & 0x7f;
}
export function moveCaptured(m: number): number {
  return (m >> 14) & 0xf;
}
export function movePromo(m: number): number {
  return (m >> 18) & 0x7;
}
export function moveFlags(m: number): number {
  return (m >> 21) & 0x7;
}

export function sq88ToUci(sq: number): string {
  const file = String.fromCharCode(97 + (sq & 7));
  const rank = String(8 - (sq >> 4));
  return file + rank;
}

export function uciToSq88(s: string): number {
  const file = s.charCodeAt(0) - 97;
  const rank = 8 - parseInt(s[1], 10);
  return (rank << 4) | file;
}

const PROMO_CHARS = ['', '', 'n', 'b', 'r', 'q'];
export function moveToUci(m: number): string {
  const p = movePromo(m);
  return sq88ToUci(moveFrom(m)) + sq88ToUci(moveTo(m)) + (p ? PROMO_CHARS[p] : '');
}

const KNIGHT_DELTAS = [-33, -31, -18, -14, 14, 18, 31, 33];
const BISHOP_DELTAS = [-17, -15, 15, 17];
const ROOK_DELTAS = [-16, -1, 1, 16];
const KING_DELTAS = [-17, -16, -15, -1, 1, 15, 16, 17];

const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[0x70] = 15 & ~CASTLE_WQ;
CASTLE_MASK[0x74] = 15 & ~(CASTLE_WK | CASTLE_WQ);
CASTLE_MASK[0x77] = 15 & ~CASTLE_WK;
CASTLE_MASK[0x00] = 15 & ~CASTLE_BQ;
CASTLE_MASK[0x04] = 15 & ~(CASTLE_BK | CASTLE_BQ);
CASTLE_MASK[0x07] = 15 & ~CASTLE_BK;

// Deterministic PRNG (xorshift32) for Zobrist tables
let seed = 0x9e3779b9;
function rand32(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}

const Z_PIECE_LO = new Uint32Array(16 * 128);
const Z_PIECE_HI = new Uint32Array(16 * 128);
for (let i = 0; i < 16 * 128; i++) {
  Z_PIECE_LO[i] = rand32();
  Z_PIECE_HI[i] = rand32();
}
const Z_CASTLE_LO = new Uint32Array(16);
const Z_CASTLE_HI = new Uint32Array(16);
for (let i = 0; i < 16; i++) {
  Z_CASTLE_LO[i] = rand32();
  Z_CASTLE_HI[i] = rand32();
}
const Z_EP_LO = new Uint32Array(128);
const Z_EP_HI = new Uint32Array(128);
for (let i = 0; i < 128; i++) {
  Z_EP_LO[i] = rand32();
  Z_EP_HI[i] = rand32();
}
const Z_SIDE_LO = rand32();
const Z_SIDE_HI = rand32();

const CHAR_TO_PIECE: Record<string, number> = {
  P: 1, N: 2, B: 3, R: 4, Q: 5, K: 6,
  p: 9, n: 10, b: 11, r: 12, q: 13, k: 14,
};

const MAX_PLY = 256;

export class FastBoard {
  board = new Uint8Array(128);
  side = WHITE;
  castling = 0;
  epSq = -1;
  halfMove = 0;
  fullMove = 1;
  ply = 0;

  kingSq = new Int32Array([0x74, 0x04]);
  mgScore = new Int32Array(2);
  egScore = new Int32Array(2);
  phase = 0;
  bishopCount = new Int32Array(2);

  hashLo = 0;
  hashHi = 0;

  // Undo stacks
  private histMove = new Int32Array(MAX_PLY);
  private histCastling = new Uint8Array(MAX_PLY);
  private histEp = new Int16Array(MAX_PLY);
  private histHalfMove = new Uint16Array(MAX_PLY);
  private histHashLo = new Uint32Array(MAX_PLY);
  private histHashHi = new Uint32Array(MAX_PLY);
  private histMgW = new Int32Array(MAX_PLY);
  private histMgB = new Int32Array(MAX_PLY);
  private histEgW = new Int32Array(MAX_PLY);
  private histEgB = new Int32Array(MAX_PLY);
  private histPhase = new Int16Array(MAX_PLY);

  constructor(fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    this.loadFen(fen);
  }

  loadFen(fen: string): void {
    this.board.fill(EMPTY);
    this.mgScore[0] = 0;
    this.mgScore[1] = 0;
    this.egScore[0] = 0;
    this.egScore[1] = 0;
    this.bishopCount[0] = 0;
    this.bishopCount[1] = 0;
    this.phase = 0;
    this.ply = 0;
    this.hashLo = 0;
    this.hashHi = 0;

    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') {
          f += ch.charCodeAt(0) - 48;
        } else {
          const code = CHAR_TO_PIECE[ch];
          const sq = (r << 4) | f;
          this.putPieceInit(sq, code);
          f++;
        }
      }
    }

    this.side = parts[1] === 'b' ? BLACK : WHITE;
    if (this.side === BLACK) {
      this.hashLo = (this.hashLo ^ Z_SIDE_LO) >>> 0;
      this.hashHi = (this.hashHi ^ Z_SIDE_HI) >>> 0;
    }

    this.castling = 0;
    const cStr = parts[2] || '-';
    if (cStr.includes('K')) this.castling |= CASTLE_WK;
    if (cStr.includes('Q')) this.castling |= CASTLE_WQ;
    if (cStr.includes('k')) this.castling |= CASTLE_BK;
    if (cStr.includes('q')) this.castling |= CASTLE_BQ;
    this.hashLo = (this.hashLo ^ Z_CASTLE_LO[this.castling]) >>> 0;
    this.hashHi = (this.hashHi ^ Z_CASTLE_HI[this.castling]) >>> 0;

    const epStr = parts[3] || '-';
    if (epStr !== '-' && epStr.length === 2) {
      this.epSq = uciToSq88(epStr);
      this.hashLo = (this.hashLo ^ Z_EP_LO[this.epSq]) >>> 0;
      this.hashHi = (this.hashHi ^ Z_EP_HI[this.epSq]) >>> 0;
    } else {
      this.epSq = -1;
    }

    this.halfMove = parts[4] ? parseInt(parts[4], 10) || 0 : 0;
    this.fullMove = parts[5] ? parseInt(parts[5], 10) || 1 : 1;
  }

  private putPieceInit(sq: number, code: number): void {
    this.board[sq] = code;
    const color = code >> 3;
    const pt = code & 7;
    const sq64 = ((sq >> 4) << 3) | (sq & 7);
    this.mgScore[color] += PST_MG[color][pt][sq64];
    this.egScore[color] += PST_EG[color][pt][sq64];
    this.phase += PIECE_PHASE[pt];
    if (pt === BISHOP) this.bishopCount[color]++;
    if (pt === KING) this.kingSq[color] = sq;
    const zIdx = (code << 7) | sq;
    this.hashLo = (this.hashLo ^ Z_PIECE_LO[zIdx]) >>> 0;
    this.hashHi = (this.hashHi ^ Z_PIECE_HI[zIdx]) >>> 0;
  }

  isSquareAttacked(sq: number, byColor: number): boolean {
    const b = this.board;
    // 1. Pawn attacks
    if (byColor === WHITE) {
      const wp = PAWN;
      if (((sq + 17) & 0x88) === 0 && b[sq + 17] === wp) return true;
      if (((sq + 15) & 0x88) === 0 && b[sq + 15] === wp) return true;
    } else {
      const bp = PAWN | 8;
      if (((sq - 17) & 0x88) === 0 && b[sq - 17] === bp) return true;
      if (((sq - 15) & 0x88) === 0 && b[sq - 15] === bp) return true;
    }

    // 2. Knight attacks
    const kn = KNIGHT | (byColor << 3);
    for (let i = 0; i < 8; i++) {
      const s = sq + KNIGHT_DELTAS[i];
      if ((s & 0x88) === 0 && b[s] === kn) return true;
    }

    // 3. Diagonal (Bishop / Queen)
    const bi = BISHOP | (byColor << 3);
    const qu = QUEEN | (byColor << 3);
    for (let i = 0; i < 4; i++) {
      const d = BISHOP_DELTAS[i];
      let s = sq + d;
      while ((s & 0x88) === 0) {
        const p = b[s];
        if (p !== EMPTY) {
          if (p === bi || p === qu) return true;
          break;
        }
        s += d;
      }
    }

    // 4. Orthogonal (Rook / Queen)
    const rk = ROOK | (byColor << 3);
    for (let i = 0; i < 4; i++) {
      const d = ROOK_DELTAS[i];
      let s = sq + d;
      while ((s & 0x88) === 0) {
        const p = b[s];
        if (p !== EMPTY) {
          if (p === rk || p === qu) return true;
          break;
        }
        s += d;
      }
    }

    // 5. King attacks
    const kg = KING | (byColor << 3);
    for (let i = 0; i < 8; i++) {
      const s = sq + KING_DELTAS[i];
      if ((s & 0x88) === 0 && b[s] === kg) return true;
    }

    return false;
  }

  inCheck(): boolean {
    return this.isSquareAttacked(this.kingSq[this.side], this.side ^ 1);
  }

  // Generate pseudo-legal moves into target Int32Array buffer, returning count
  generatePseudoMoves(out: Int32Array, capturesOnly = false): number {
    let count = 0;
    const b = this.board;
    const us = this.side;
    const them = us ^ 1;
    const usMask = us << 3;

    for (let r = 0; r < 8; r++) {
      const rowBase = r << 4;
      for (let f = 0; f < 8; f++) {
        const sq = rowBase | f;
        const code = b[sq];
        if (code === EMPTY || (code >> 3) !== us) continue;
        const pt = code & 7;

        if (pt === PAWN) {
          if (us === WHITE) {
            const fwd = sq - 16;
            const isPromo = r === 1;
            // Captures
            for (let df = -1; df <= 1; df += 2) {
              const capSq = fwd + df;
              if ((capSq & 0x88) === 0) {
                const target = b[capSq];
                if (target !== EMPTY && (target >> 3) === them) {
                  if (isPromo) {
                    out[count++] = encodeMove(sq, capSq, target, QUEEN);
                    if (!capturesOnly) {
                      out[count++] = encodeMove(sq, capSq, target, KNIGHT);
                      out[count++] = encodeMove(sq, capSq, target, ROOK);
                      out[count++] = encodeMove(sq, capSq, target, BISHOP);
                    }
                  } else {
                    out[count++] = encodeMove(sq, capSq, target);
                  }
                } else if (capSq === this.epSq) {
                  out[count++] = encodeMove(sq, capSq, PAWN | 8, 0, FLAG_EP);
                }
              }
            }
            // Pushes
            if (b[fwd] === EMPTY) {
              if (isPromo) {
                out[count++] = encodeMove(sq, fwd, 0, QUEEN);
                if (!capturesOnly) {
                  out[count++] = encodeMove(sq, fwd, 0, KNIGHT);
                  out[count++] = encodeMove(sq, fwd, 0, ROOK);
                  out[count++] = encodeMove(sq, fwd, 0, BISHOP);
                }
              } else if (!capturesOnly) {
                out[count++] = encodeMove(sq, fwd);
                if (r === 6 && b[sq - 32] === EMPTY) {
                  out[count++] = encodeMove(sq, sq - 32, 0, 0, FLAG_DOUBLE);
                }
              }
            }
          } else {
            // BLACK PAWN
            const fwd = sq + 16;
            const isPromo = r === 6;
            for (let df = -1; df <= 1; df += 2) {
              const capSq = fwd + df;
              if ((capSq & 0x88) === 0) {
                const target = b[capSq];
                if (target !== EMPTY && (target >> 3) === them) {
                  if (isPromo) {
                    out[count++] = encodeMove(sq, capSq, target, QUEEN);
                    if (!capturesOnly) {
                      out[count++] = encodeMove(sq, capSq, target, KNIGHT);
                      out[count++] = encodeMove(sq, capSq, target, ROOK);
                      out[count++] = encodeMove(sq, capSq, target, BISHOP);
                    }
                  } else {
                    out[count++] = encodeMove(sq, capSq, target);
                  }
                } else if (capSq === this.epSq) {
                  out[count++] = encodeMove(sq, capSq, PAWN, 0, FLAG_EP);
                }
              }
            }
            if (b[fwd] === EMPTY) {
              if (isPromo) {
                out[count++] = encodeMove(sq, fwd, 0, QUEEN);
                if (!capturesOnly) {
                  out[count++] = encodeMove(sq, fwd, 0, KNIGHT);
                  out[count++] = encodeMove(sq, fwd, 0, ROOK);
                  out[count++] = encodeMove(sq, fwd, 0, BISHOP);
                }
              } else if (!capturesOnly) {
                out[count++] = encodeMove(sq, fwd);
                if (r === 1 && b[sq + 32] === EMPTY) {
                  out[count++] = encodeMove(sq, sq + 32, 0, 0, FLAG_DOUBLE);
                }
              }
            }
          }
        } else if (pt === KNIGHT) {
          for (let i = 0; i < 8; i++) {
            const to = sq + KNIGHT_DELTAS[i];
            if ((to & 0x88) !== 0) continue;
            const target = b[to];
            if (target === EMPTY) {
              if (!capturesOnly) out[count++] = encodeMove(sq, to);
            } else if ((target >> 3) === them) {
              out[count++] = encodeMove(sq, to, target);
            }
          }
        } else if (pt === KING) {
          for (let i = 0; i < 8; i++) {
            const to = sq + KING_DELTAS[i];
            if ((to & 0x88) !== 0) continue;
            const target = b[to];
            if (target === EMPTY) {
              if (!capturesOnly) out[count++] = encodeMove(sq, to);
            } else if ((target >> 3) === them) {
              out[count++] = encodeMove(sq, to, target);
            }
          }
          // Castling
          if (!capturesOnly && this.castling !== 0) {
            if (us === WHITE && sq === 0x74) {
              if (
                (this.castling & CASTLE_WK) !== 0 &&
                b[0x75] === EMPTY &&
                b[0x76] === EMPTY &&
                b[0x77] === (ROOK | usMask) &&
                !this.isSquareAttacked(0x74, BLACK) &&
                !this.isSquareAttacked(0x75, BLACK)
              ) {
                out[count++] = encodeMove(0x74, 0x76, 0, 0, FLAG_CASTLE);
              }
              if (
                (this.castling & CASTLE_WQ) !== 0 &&
                b[0x73] === EMPTY &&
                b[0x72] === EMPTY &&
                b[0x71] === EMPTY &&
                b[0x70] === (ROOK | usMask) &&
                !this.isSquareAttacked(0x74, BLACK) &&
                !this.isSquareAttacked(0x73, BLACK)
              ) {
                out[count++] = encodeMove(0x74, 0x72, 0, 0, FLAG_CASTLE);
              }
            } else if (us === BLACK && sq === 0x04) {
              if (
                (this.castling & CASTLE_BK) !== 0 &&
                b[0x05] === EMPTY &&
                b[0x06] === EMPTY &&
                b[0x07] === (ROOK | usMask) &&
                !this.isSquareAttacked(0x04, WHITE) &&
                !this.isSquareAttacked(0x05, WHITE)
              ) {
                out[count++] = encodeMove(0x04, 0x06, 0, 0, FLAG_CASTLE);
              }
              if (
                (this.castling & CASTLE_BQ) !== 0 &&
                b[0x03] === EMPTY &&
                b[0x02] === EMPTY &&
                b[0x01] === EMPTY &&
                b[0x00] === (ROOK | usMask) &&
                !this.isSquareAttacked(0x04, WHITE) &&
                !this.isSquareAttacked(0x03, WHITE)
              ) {
                out[count++] = encodeMove(0x04, 0x02, 0, 0, FLAG_CASTLE);
              }
            }
          }
        } else {
          // Sliding pieces: Bishop, Rook, Queen
          if (pt === BISHOP || pt === QUEEN) {
            for (let i = 0; i < 4; i++) {
              const d = BISHOP_DELTAS[i];
              let to = sq + d;
              while ((to & 0x88) === 0) {
                const target = b[to];
                if (target === EMPTY) {
                  if (!capturesOnly) out[count++] = encodeMove(sq, to);
                } else {
                  if ((target >> 3) === them) out[count++] = encodeMove(sq, to, target);
                  break;
                }
                to += d;
              }
            }
          }
          if (pt === ROOK || pt === QUEEN) {
            for (let i = 0; i < 4; i++) {
              const d = ROOK_DELTAS[i];
              let to = sq + d;
              while ((to & 0x88) === 0) {
                const target = b[to];
                if (target === EMPTY) {
                  if (!capturesOnly) out[count++] = encodeMove(sq, to);
                } else {
                  if ((target >> 3) === them) out[count++] = encodeMove(sq, to, target);
                  break;
                }
                to += d;
              }
            }
          }
        }
      }
    }
    return count;
  }

  // Returns true if move is legal; if false, automatically unmakes move
  makeMove(m: number): boolean {
    const ply = this.ply;
    this.histMove[ply] = m;
    this.histCastling[ply] = this.castling;
    this.histEp[ply] = this.epSq;
    this.histHalfMove[ply] = this.halfMove;
    this.histHashLo[ply] = this.hashLo;
    this.histHashHi[ply] = this.hashHi;
    this.histMgW[ply] = this.mgScore[0];
    this.histMgB[ply] = this.mgScore[1];
    this.histEgW[ply] = this.egScore[0];
    this.histEgB[ply] = this.egScore[1];
    this.histPhase[ply] = this.phase;

    const us = this.side;
    const them = us ^ 1;
    const from = moveFrom(m);
    const to = moveTo(m);
    const captured = moveCaptured(m);
    const promo = movePromo(m);
    const flags = moveFlags(m);

    const movingCode = this.board[from];
    const movingPt = movingCode & 7;
    const from64 = ((from >> 4) << 3) | (from & 7);
    const to64 = ((to >> 4) << 3) | (to & 7);

    let hLo = this.hashLo;
    let hHi = this.hashHi;

    // Clear old EP hash
    if (this.epSq !== -1) {
      hLo ^= Z_EP_LO[this.epSq];
      hHi ^= Z_EP_HI[this.epSq];
      this.epSq = -1;
    }

    // Remove moving piece from `from`
    this.board[from] = EMPTY;
    this.mgScore[us] -= PST_MG[us][movingPt][from64];
    this.egScore[us] -= PST_EG[us][movingPt][from64];
    const zFrom = (movingCode << 7) | from;
    hLo ^= Z_PIECE_LO[zFrom];
    hHi ^= Z_PIECE_HI[zFrom];

    // Handle capture
    if (captured !== EMPTY) {
      const capPt = captured & 7;
      let capSq = to;
      if (flags === FLAG_EP) {
        capSq = us === WHITE ? to + 16 : to - 16;
        this.board[capSq] = EMPTY;
      }
      const cap64 = ((capSq >> 4) << 3) | (capSq & 7);
      this.mgScore[them] -= PST_MG[them][capPt][cap64];
      this.egScore[them] -= PST_EG[them][capPt][cap64];
      this.phase -= PIECE_PHASE[capPt];
      if (capPt === BISHOP) this.bishopCount[them]--;
      const zCap = (captured << 7) | capSq;
      hLo ^= Z_PIECE_LO[zCap];
      hHi ^= Z_PIECE_HI[zCap];
      this.halfMove = 0;
    } else if (movingPt === PAWN) {
      this.halfMove = 0;
    } else {
      this.halfMove++;
    }

    // Place moving (or promoted) piece at `to`
    const placedPt = promo !== 0 ? promo : movingPt;
    const placedCode = placedPt | (us << 3);
    this.board[to] = placedCode;
    this.mgScore[us] += PST_MG[us][placedPt][to64];
    this.egScore[us] += PST_EG[us][placedPt][to64];
    if (promo !== 0) {
      this.phase += PIECE_PHASE[promo];
      if (promo === BISHOP) this.bishopCount[us]++;
    }
    if (movingPt === KING) {
      this.kingSq[us] = to;
    }
    const zTo = (placedCode << 7) | to;
    hLo ^= Z_PIECE_LO[zTo];
    hHi ^= Z_PIECE_HI[zTo];

    // Castling rook movement
    if (flags === FLAG_CASTLE) {
      let rFrom = 0;
      let rTo = 0;
      if (to === 0x76) {
        rFrom = 0x77; rTo = 0x75;
      } else if (to === 0x72) {
        rFrom = 0x70; rTo = 0x73;
      } else if (to === 0x06) {
        rFrom = 0x07; rTo = 0x05;
      } else {
        rFrom = 0x00; rTo = 0x03;
      }
      const rookCode = ROOK | (us << 3);
      this.board[rFrom] = EMPTY;
      this.board[rTo] = rookCode;
      const rf64 = ((rFrom >> 4) << 3) | (rFrom & 7);
      const rt64 = ((rTo >> 4) << 3) | (rTo & 7);
      this.mgScore[us] += PST_MG[us][ROOK][rt64] - PST_MG[us][ROOK][rf64];
      this.egScore[us] += PST_EG[us][ROOK][rt64] - PST_EG[us][ROOK][rf64];
      hLo ^= Z_PIECE_LO[(rookCode << 7) | rFrom] ^ Z_PIECE_LO[(rookCode << 7) | rTo];
      hHi ^= Z_PIECE_HI[(rookCode << 7) | rFrom] ^ Z_PIECE_HI[(rookCode << 7) | rTo];
    }

    // Double pawn push sets EP square
    if (flags === FLAG_DOUBLE) {
      this.epSq = us === WHITE ? from - 16 : from + 16;
      hLo ^= Z_EP_LO[this.epSq];
      hHi ^= Z_EP_HI[this.epSq];
    }

    // Update castling rights
    const newCastling = this.castling & CASTLE_MASK[from] & CASTLE_MASK[to];
    if (newCastling !== this.castling) {
      hLo ^= Z_CASTLE_LO[this.castling] ^ Z_CASTLE_LO[newCastling];
      hHi ^= Z_CASTLE_HI[this.castling] ^ Z_CASTLE_HI[newCastling];
      this.castling = newCastling;
    }

    // Toggle side
    this.side = them;
    if (us === BLACK) this.fullMove++;
    hLo ^= Z_SIDE_LO;
    hHi ^= Z_SIDE_HI;

    this.hashLo = hLo >>> 0;
    this.hashHi = hHi >>> 0;
    this.ply = ply + 1;

    // Verify king wasn't left in check
    if (this.isSquareAttacked(this.kingSq[us], them)) {
      this.unmakeMove();
      return false;
    }
    return true;
  }

  unmakeMove(): void {
    const ply = --this.ply;
    const m = this.histMove[ply];
    this.castling = this.histCastling[ply];
    this.epSq = this.histEp[ply];
    this.halfMove = this.histHalfMove[ply];
    this.hashLo = this.histHashLo[ply];
    this.hashHi = this.histHashHi[ply];
    this.mgScore[0] = this.histMgW[ply];
    this.mgScore[1] = this.histMgB[ply];
    this.egScore[0] = this.histEgW[ply];
    this.egScore[1] = this.histEgB[ply];
    this.phase = this.histPhase[ply];

    const us = this.side ^ 1;
    const them = this.side;
    this.side = us;
    if (us === BLACK) this.fullMove--;

    const from = moveFrom(m);
    const to = moveTo(m);
    const captured = moveCaptured(m);
    const promo = movePromo(m);
    const flags = moveFlags(m);

    const placedCode = this.board[to];
    const origCode = promo !== 0 ? PAWN | (us << 3) : placedCode;
    this.board[from] = origCode;
    this.board[to] = EMPTY;

    if ((origCode & 7) === KING) {
      this.kingSq[us] = from;
    }
    if (promo === BISHOP) {
      this.bishopCount[us]--;
    }

    if (captured !== EMPTY) {
      if ((captured & 7) === BISHOP) {
        this.bishopCount[them]++;
      }
      if (flags === FLAG_EP) {
        const capSq = us === WHITE ? to + 16 : to - 16;
        this.board[capSq] = captured;
      } else {
        this.board[to] = captured;
      }
    }

    if (flags === FLAG_CASTLE) {
      const rookCode = ROOK | (us << 3);
      if (to === 0x76) {
        this.board[0x77] = rookCode; this.board[0x75] = EMPTY;
      } else if (to === 0x72) {
        this.board[0x70] = rookCode; this.board[0x73] = EMPTY;
      } else if (to === 0x06) {
        this.board[0x07] = rookCode; this.board[0x05] = EMPTY;
      } else {
        this.board[0x00] = rookCode; this.board[0x03] = EMPTY;
      }
    }
  }

  makeNullMove(): number {
    const prevEp = this.epSq;
    if (this.epSq !== -1) {
      this.hashLo = (this.hashLo ^ Z_EP_LO[this.epSq]) >>> 0;
      this.hashHi = (this.hashHi ^ Z_EP_HI[this.epSq]) >>> 0;
      this.epSq = -1;
    }
    this.side ^= 1;
    this.hashLo = (this.hashLo ^ Z_SIDE_LO) >>> 0;
    this.hashHi = (this.hashHi ^ Z_SIDE_HI) >>> 0;
    this.ply++;
    return prevEp;
  }

  unmakeNullMove(prevEp: number): void {
    this.ply--;
    this.side ^= 1;
    this.hashLo = (this.hashLo ^ Z_SIDE_LO) >>> 0;
    this.hashHi = (this.hashHi ^ Z_SIDE_HI) >>> 0;
    this.epSq = prevEp;
    if (prevEp !== -1) {
      this.hashLo = (this.hashLo ^ Z_EP_LO[prevEp]) >>> 0;
      this.hashHi = (this.hashHi ^ Z_EP_HI[prevEp]) >>> 0;
    }
  }

  // Static evaluation from the perspective of `this.side` (in centipawns)
  evaluate(): number {
    let mgW = this.mgScore[0];
    let mgB = this.mgScore[1];
    let egW = this.egScore[0];
    let egB = this.egScore[1];

    // Bishop pair bonus
    if (this.bishopCount[0] >= 2) {
      mgW += 30;
      egW += 50;
    }
    if (this.bishopCount[1] >= 2) {
      mgB += 30;
      egB += 50;
    }

    // Pawn structure & passed pawns & king pawn shield
    const b = this.board;
    // File pawn counts & most advanced rank per file
    let wPawnFileMask = 0;
    let bPawnFileMask = 0;
    for (let f = 0; f < 8; f++) {
      let wCount = 0;
      let bCount = 0;
      for (let r = 1; r < 7; r++) {
        const p = b[(r << 4) | f];
        if (p === PAWN) {
          wCount++;
          wPawnFileMask |= 1 << f;
        } else if (p === (PAWN | 8)) {
          bCount++;
          bPawnFileMask |= 1 << f;
        }
      }
      if (wCount > 1) {
        mgW -= 12 * (wCount - 1);
        egW -= 18 * (wCount - 1);
      }
      if (bCount > 1) {
        mgB -= 12 * (bCount - 1);
        egB -= 18 * (bCount - 1);
      }
    }

    // Passed & isolated pawns
    for (let f = 0; f < 8; f++) {
      const adjMask = (f > 0 ? 1 << (f - 1) : 0) | (f < 7 ? 1 << (f + 1) : 0);
      if ((wPawnFileMask & (1 << f)) !== 0 && (wPawnFileMask & adjMask) === 0) {
        mgW -= 10;
        egW -= 14;
      }
      if ((bPawnFileMask & (1 << f)) !== 0 && (bPawnFileMask & adjMask) === 0) {
        mgB -= 10;
        egB -= 14;
      }
    }

    // King safety pawn shield in middlegame
    const wk = this.kingSq[0];
    const bk = this.kingSq[1];
    if ((wk >> 4) >= 6) {
      const wf = wk & 7;
      for (let df = -1; df <= 1; df++) {
        const nf = wf + df;
        if (nf >= 0 && nf <= 7) {
          if (b[0x60 | nf] === PAWN) mgW += 12;
          else if (b[0x50 | nf] === PAWN) mgW += 6;
        }
      }
    }
    if ((bk >> 4) <= 1) {
      const bf = bk & 7;
      for (let df = -1; df <= 1; df++) {
        const nf = bf + df;
        if (nf >= 0 && nf <= 7) {
          if (b[0x10 | nf] === (PAWN | 8)) mgB += 12;
          else if (b[0x20 | nf] === (PAWN | 8)) mgB += 6;
        }
      }
    }

    // Endgame Mop-Up: help deliver checkmate when way ahead in endgame
    const egDiff = egW - egB;
    if (this.phase <= 6 && Math.abs(egDiff) >= 300) {
      const losingKing = egDiff > 0 ? bk : wk;
      const winningKing = egDiff > 0 ? wk : bk;
      const lr = losingKing >> 4;
      const lf = losingKing & 7;
      const centerDist = Math.abs(2 * lr - 7) + Math.abs(2 * lf - 7);
      const kingDist = Math.abs(lr - (winningKing >> 4)) + Math.abs(lf - (winningKing & 7));
      const mopUp = centerDist * 8 + (14 - kingDist) * 4;
      if (egDiff > 0) egW += mopUp;
      else egB += mopUp;
    }

    const mgPhase = Math.min(this.phase, TOTAL_PHASE);
    const egPhase = TOTAL_PHASE - mgPhase;

    const mg = this.side === WHITE ? mgW - mgB : mgB - mgW;
    const eg = this.side === WHITE ? egW - egB : egB - egW;

    // Tempo bonus
    return (((mg * mgPhase + eg * egPhase) / TOTAL_PHASE) | 0) + 10;
  }

  getLegalMoves(): number[] {
    const buf = new Int32Array(256);
    const n = this.generatePseudoMoves(buf, false);
    const res: number[] = [];
    for (let i = 0; i < n; i++) {
      if (this.makeMove(buf[i])) {
        res.push(buf[i]);
        this.unmakeMove();
      }
    }
    return res;
  }

  perft(depth: number): number {
    if (depth === 0) return 1;
    const buf = new Int32Array(256);
    const n = this.generatePseudoMoves(buf, false);
    let nodes = 0;
    for (let i = 0; i < n; i++) {
      if (this.makeMove(buf[i])) {
        nodes += depth === 1 ? 1 : this.perft(depth - 1);
        this.unmakeMove();
      }
    }
    return nodes;
  }
}
