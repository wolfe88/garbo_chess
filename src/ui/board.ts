import { Chess, Color, Move, PieceSymbol, Square } from 'chess.js';
import { getPieceDataUri } from './pieces';

export interface ArrowAnnotation {
  from: Square;
  to: Square;
  kind: 'user' | 'hint';
}

export interface BoardCallbacks {
  canMoveColor: (color: Color) => boolean;
  onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export class BoardView {
  private container: HTMLElement;
  private boardEl: HTMLElement;
  private squaresLayer: HTMLElement;
  private svgLayer: SVGSVGElement;
  private promoLayer: HTMLElement;
  private dragGhost: HTMLElement;

  private chess = new Chess();
  private orientation: Color = 'w';
  private showLegalMoves = true;
  private lastMove: { from: Square; to: Square } | null = null;
  private hintArrow: { from: Square; to: Square } | null = null;

  private selectedSq: Square | null = null;
  private legalTargets: Map<Square, Move[]> = new Map();

  private userSquares: Set<Square> = new Set();
  private userArrows: Map<string, ArrowAnnotation> = new Map();

  // Drag state
  private pointerId: number | null = null;
  private dragOriginSq: Square | null = null;
  private dragPieceKey: { color: Color; type: PieceSymbol } | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private isDragging = false;
  private wasAlreadySelected = false;

  // Right-click annotation state
  private rightOriginSq: Square | null = null;

  private callbacks: BoardCallbacks;

  constructor(container: HTMLElement, callbacks: BoardCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.boardEl = document.createElement('div');
    this.boardEl.className = 'chess-board';
    this.boardEl.addEventListener('contextmenu', (e) => e.preventDefault());

    this.squaresLayer = document.createElement('div');
    this.squaresLayer.className = 'squares-layer';

    this.svgLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svgLayer.setAttribute('viewBox', '0 0 800 800');
    this.svgLayer.classList.add('arrows-layer');

    this.promoLayer = document.createElement('div');
    this.promoLayer.className = 'promo-layer hidden';

    this.dragGhost = document.createElement('div');
    this.dragGhost.className = 'drag-ghost hidden';

    this.boardEl.appendChild(this.squaresLayer);
    this.boardEl.appendChild(this.svgLayer);
    this.boardEl.appendChild(this.promoLayer);
    this.container.appendChild(this.boardEl);
    document.body.appendChild(this.dragGhost);

    this.bindEvents();
    this.render();
  }

  setOrientation(color: Color): void {
    this.orientation = color;
    this.hidePromotion();
    this.render();
  }

  getOrientation(): Color {
    return this.orientation;
  }

  flip(): Color {
    this.setOrientation(this.orientation === 'w' ? 'b' : 'w');
    return this.orientation;
  }

  setShowLegalMoves(show: boolean): void {
    this.showLegalMoves = show;
    this.render();
  }

  setHintArrow(arrow: { from: Square; to: Square } | null): void {
    this.hintArrow = arrow;
    this.renderArrows();
  }

  setState(chess: Chess, lastMove: { from: Square; to: Square } | null): void {
    this.chess = chess;
    this.lastMove = lastMove;
    this.selectedSq = null;
    this.legalTargets.clear();
    this.userSquares.clear();
    this.userArrows.clear();
    this.hintArrow = null;
    this.hidePromotion();
    this.render();
  }

  private squareToVisualCoords(sq: Square): { col: number; row: number } {
    const fileIdx = sq.charCodeAt(0) - 97;
    const rankIdx = 8 - parseInt(sq[1], 10);
    if (this.orientation === 'w') {
      return { col: fileIdx, row: rankIdx };
    }
    return { col: 7 - fileIdx, row: 7 - rankIdx };
  }

  private clientPointToSquare(clientX: number, clientY: number): Square | null {
    const rect = this.boardEl.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    const col = Math.min(7, Math.max(0, Math.floor(relX * 8)));
    const row = Math.min(7, Math.max(0, Math.floor(relY * 8)));
    const fileIdx = this.orientation === 'w' ? col : 7 - col;
    const rankIdx = this.orientation === 'w' ? row : 7 - row;
    return (FILES[fileIdx] + RANKS[rankIdx]) as Square;
  }

  private selectSquare(sq: Square | null): void {
    this.selectedSq = sq;
    this.legalTargets.clear();
    if (sq) {
      const moves = this.chess.moves({ square: sq, verbose: true });
      for (const mv of moves) {
        const list = this.legalTargets.get(mv.to) ?? [];
        list.push(mv);
        this.legalTargets.set(mv.to, list);
      }
    }
  }

  private tryExecuteMove(from: Square, to: Square): boolean {
    const moves = this.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (moves.length === 0) return false;

    const isPromotion = moves.some((m) => Boolean(m.promotion));
    if (isPromotion) {
      this.showPromotionChooser(from, to, this.chess.turn());
      return true;
    }

    this.selectedSq = null;
    this.legalTargets.clear();
    this.callbacks.onMove(from, to);
    return true;
  }

  private showPromotionChooser(from: Square, to: Square, color: Color): void {
    const { col, row } = this.squareToVisualCoords(to);
    const openDownward = row <= 3;

    this.promoLayer.innerHTML = '';
    this.promoLayer.classList.remove('hidden');

    const backdrop = document.createElement('div');
    backdrop.className = 'promo-backdrop';
    backdrop.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.hidePromotion();
      this.render();
    });

    const menu = document.createElement('div');
    menu.className = 'promo-menu';
    menu.style.left = `${col * 12.5}%`;
    if (openDownward) {
      menu.style.top = `${row * 12.5}%`;
    } else {
      menu.style.bottom = `${(7 - row) * 12.5}%`;
    }

    const choices: PieceSymbol[] = openDownward
      ? ['q', 'n', 'r', 'b']
      : ['b', 'r', 'n', 'q'];

    for (const pt of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-choice';
      btn.style.backgroundImage = `url("${getPieceDataUri(color, pt)}")`;
      btn.title = `Promote to ${pt.toUpperCase()}`;
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.hidePromotion();
        this.selectedSq = null;
        this.legalTargets.clear();
        this.callbacks.onMove(from, to, pt);
      });
      menu.appendChild(btn);
    }

    this.promoLayer.appendChild(backdrop);
    this.promoLayer.appendChild(menu);
  }

  private hidePromotion(): void {
    this.promoLayer.classList.add('hidden');
    this.promoLayer.innerHTML = '';
  }

  private bindEvents(): void {
    this.boardEl.addEventListener('pointerdown', (e: PointerEvent) => {
      if (!this.promoLayer.classList.contains('hidden')) return;

      const sq = this.clientPointToSquare(e.clientX, e.clientY);
      if (!sq) return;

      // Right mouse button -> tactical square highlight or arrow
      if (e.button === 2) {
        this.rightOriginSq = sq;
        return;
      }

      if (e.button !== 0) return;

      // Clear user annotations on left click
      if (this.userSquares.size > 0 || this.userArrows.size > 0) {
        this.userSquares.clear();
        this.userArrows.clear();
        this.render();
      }

      // If a square is already selected and user clicks a legal target square -> move!
      if (this.selectedSq && this.legalTargets.has(sq)) {
        this.tryExecuteMove(this.selectedSq, sq);
        return;
      }

      const piece = this.chess.get(sq);
      if (piece && piece.color === this.chess.turn() && this.callbacks.canMoveColor(piece.color)) {
        this.wasAlreadySelected = this.selectedSq === sq;
        this.selectSquare(sq);
        this.pointerId = e.pointerId;
        this.dragOriginSq = sq;
        this.dragPieceKey = { color: piece.color, type: piece.type };
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.isDragging = false;
        this.boardEl.setPointerCapture(e.pointerId);
        this.render();
      } else {
        this.selectSquare(null);
        this.render();
      }
    });

    this.boardEl.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.pointerId !== e.pointerId || !this.dragOriginSq || !this.dragPieceKey) return;
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (!this.isDragging && Math.hypot(dx, dy) > 5) {
        this.isDragging = true;
        const rect = this.boardEl.getBoundingClientRect();
        const sqSize = rect.width / 8;
        this.dragGhost.style.width = `${sqSize * 1.08}px`;
        this.dragGhost.style.height = `${sqSize * 1.08}px`;
        this.dragGhost.style.backgroundImage = `url("${getPieceDataUri(
          this.dragPieceKey.color,
          this.dragPieceKey.type
        )}")`;
        this.dragGhost.classList.remove('hidden');
        this.render();
      }
      if (this.isDragging) {
        this.dragGhost.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -50%)`;
      }
    });

    const finishPointer = (e: PointerEvent) => {
      if (e.button === 2 && this.rightOriginSq) {
        const targetSq = this.clientPointToSquare(e.clientX, e.clientY);
        if (targetSq) {
          if (targetSq === this.rightOriginSq) {
            if (this.userSquares.has(targetSq)) this.userSquares.delete(targetSq);
            else this.userSquares.add(targetSq);
          } else {
            const key = `${this.rightOriginSq}-${targetSq}`;
            if (this.userArrows.has(key)) this.userArrows.delete(key);
            else {
              this.userArrows.set(key, {
                from: this.rightOriginSq,
                to: targetSq,
                kind: 'user',
              });
            }
          }
          this.render();
        }
        this.rightOriginSq = null;
        return;
      }

      if (this.pointerId !== e.pointerId) return;
      const origin = this.dragOriginSq;
      const wasDragging = this.isDragging;

      this.pointerId = null;
      this.dragOriginSq = null;
      this.dragPieceKey = null;
      this.isDragging = false;
      this.dragGhost.classList.add('hidden');
      try {
        this.boardEl.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const dropSq = this.clientPointToSquare(e.clientX, e.clientY);
      if (wasDragging && origin && dropSq && dropSq !== origin) {
        if (!this.tryExecuteMove(origin, dropSq)) {
          this.render();
        }
      } else if (!wasDragging && origin && dropSq === origin && this.wasAlreadySelected) {
        // Clicking the same selected piece a second time deselects it
        this.selectSquare(null);
        this.render();
      } else {
        this.render();
      }
    };

    this.boardEl.addEventListener('pointerup', finishPointer);
    this.boardEl.addEventListener('pointercancel', finishPointer);
  }

  private findKingInCheckSquare(): Square | null {
    if (!this.chess.inCheck()) return null;
    const turn = this.chess.turn();
    const board = this.chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }

  render(): void {
    this.squaresLayer.innerHTML = '';
    const checkSq = this.findKingInCheckSquare();

    for (let vRow = 0; vRow < 8; vRow++) {
      for (let vCol = 0; vCol < 8; vCol++) {
        const fileIdx = this.orientation === 'w' ? vCol : 7 - vCol;
        const rankIdx = this.orientation === 'w' ? vRow : 7 - vRow;
        const sq = (FILES[fileIdx] + RANKS[rankIdx]) as Square;
        const isLight = (fileIdx + rankIdx) % 2 === 0;

        const sqEl = document.createElement('div');
        sqEl.className = `sq ${isLight ? 'sq-light' : 'sq-dark'}`;
        sqEl.dataset.square = sq;

        if (this.lastMove && (sq === this.lastMove.from || sq === this.lastMove.to)) {
          sqEl.classList.add('sq-last-move');
        }
        if (this.selectedSq === sq) {
          sqEl.classList.add('sq-selected');
        }
        if (checkSq === sq) {
          sqEl.classList.add('sq-check');
        }
        if (this.userSquares.has(sq)) {
          sqEl.classList.add('sq-user-mark');
        }

        // Coordinate labels on left column & bottom row
        if (vCol === 0) {
          const rankLbl = document.createElement('span');
          rankLbl.className = 'coord-rank';
          rankLbl.textContent = RANKS[rankIdx];
          sqEl.appendChild(rankLbl);
        }
        if (vRow === 7) {
          const fileLbl = document.createElement('span');
          fileLbl.className = 'coord-file';
          fileLbl.textContent = FILES[fileIdx];
          sqEl.appendChild(fileLbl);
        }

        const piece = this.chess.get(sq);
        if (piece) {
          const pEl = document.createElement('div');
          pEl.className = 'piece';
          if (this.isDragging && this.dragOriginSq === sq) {
            pEl.classList.add('piece-dragging-origin');
          }
          pEl.style.backgroundImage = `url("${getPieceDataUri(piece.color, piece.type)}")`;
          sqEl.appendChild(pEl);
        }

        if (this.showLegalMoves && this.legalTargets.has(sq)) {
          const hint = document.createElement('div');
          const moves = this.legalTargets.get(sq)!;
          const isCapture = Boolean(piece) || moves.some((m) => m.flags.includes('e'));
          hint.className = isCapture ? 'legal-capture' : 'legal-dot';
          sqEl.appendChild(hint);
        }

        this.squaresLayer.appendChild(sqEl);
      }
    }

    this.renderArrows();
  }

  private renderArrows(): void {
    const arrows: ArrowAnnotation[] = [...this.userArrows.values()];
    if (this.hintArrow) {
      arrows.push({ ...this.hintArrow, kind: 'hint' });
    }

    if (arrows.length === 0) {
      this.svgLayer.innerHTML = '';
      return;
    }

    let svgHtml = `
      <defs>
        <marker id="arrow-user" viewBox="0 0 10 10" refX="5.5" refY="5" markerWidth="3.6" markerHeight="3.6" orient="auto">
          <path d="M 0 1 L 9 5 L 0 9 z" fill="rgba(245, 158, 11, 0.88)" />
        </marker>
        <marker id="arrow-hint" viewBox="0 0 10 10" refX="5.5" refY="5" markerWidth="3.8" markerHeight="3.8" orient="auto">
          <path d="M 0 1 L 9 5 L 0 9 z" fill="rgba(16, 185, 129, 0.94)" />
        </marker>
      </defs>
    `;

    for (const ar of arrows) {
      const c1 = this.squareToVisualCoords(ar.from);
      const c2 = this.squareToVisualCoords(ar.to);
      const x1 = c1.col * 100 + 50;
      const y1 = c1.row * 100 + 50;
      const x2 = c2.col * 100 + 50;
      const y2 = c2.row * 100 + 50;

      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      // Shorten endpoint slightly so arrowhead sits cleanly inside target square center
      const endX = x2 - (dx / len) * 20;
      const endY = y2 - (dy / len) * 20;

      const stroke =
        ar.kind === 'hint' ? 'rgba(16, 185, 129, 0.9)' : 'rgba(245, 158, 11, 0.82)';
      const marker = ar.kind === 'hint' ? 'url(#arrow-hint)' : 'url(#arrow-user)';

      svgHtml += `<line x1="${x1}" y1="${y1}" x2="${endX}" y2="${endY}" stroke="${stroke}" stroke-width="19" stroke-linecap="round" marker-end="${marker}" />`;
    }

    this.svgLayer.innerHTML = svgHtml;
  }
}
