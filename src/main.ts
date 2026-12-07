import { Chess, Color, PieceSymbol, Square } from 'chess.js';
import { detectOpening } from './engine/book';
import { BOT_LEVELS, BotLevel, getBotLevelById } from './engine/levels';
import { SearchResult } from './engine/search';
import type { WorkerRequest, WorkerResponse } from './engine/worker';
import { GameHistory, START_FEN } from './game/history';
import './styles.css';
import { BoardView } from './ui/board';
import { getPieceDataUri } from './ui/pieces';
import { sounds } from './ui/sound';

type GameMode = 'bot' | 'local';
type ColorPref = 'w' | 'b' | 'random';

interface GameOverState {
  title: string;
  subtitle: string;
}

class GarboChessApp {
  private history = new GameHistory();
  private boardView!: BoardView;
  private worker: Worker;

  // Game settings
  private mode: GameMode = 'bot';
  private botLevel: BotLevel = getBotLevelById('elo-1500');
  private colorPref: ColorPref = 'w';
  private humanColor: Color = 'w';
  private baseTimeSec = 0;
  private incrementSec = 0;

  // Pending modal selections
  private draftMode: GameMode = 'bot';
  private draftBotId = 'elo-1500';
  private draftColorPref: ColorPref = 'w';
  private draftTimeStr = '0|0';

  // Live runtime state
  private botThinking = false;
  private gameOver: GameOverState | null = null;
  private showEvalBar = true;
  private showLegalMoves = true;

  // Clocks (ms)
  private clockWhiteMs = 0;
  private clockBlackMs = 0;
  private lastTickPerf = 0;
  private clockTimer: number | null = null;

  // Worker request tracking
  private reqCounter = 1;
  private activeBotReqId = 0;
  private activeEvalReqId = 0;
  private activeHintReqId = 0;
  private botDelayTimer: number | null = null;

  private toastTimer: number | null = null;

  constructor() {
    this.loadPreferences();

    this.worker = new Worker(new URL('./engine/worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => this.handleWorkerMessage(ev.data);

    const mount = document.getElementById('board-mount')!;
    this.boardView = new BoardView(mount, {
      canMoveColor: (color) => this.canHumanMoveColor(color),
      onMove: (from, to, promo) => this.handleHumanMove(from, to, promo),
    });
    this.boardView.setShowLegalMoves(this.showLegalMoves);

    this.populateBotGrid();
    this.bindUiEvents();
    this.startNewGame(START_FEN, false);
  }

  private loadPreferences(): void {
    try {
      const theme = localStorage.getItem('garbo_theme') || 'green';
      document.body.dataset.theme = theme;
      const themeSelect = document.getElementById('select-theme') as HTMLSelectElement | null;
      if (themeSelect) themeSelect.value = theme;

      const savedBot = localStorage.getItem('garbo_bot_id');
      if (savedBot) {
        this.botLevel = getBotLevelById(savedBot);
        this.draftBotId = this.botLevel.id;
      }

      const savedEval = localStorage.getItem('garbo_eval');
      if (savedEval === '0') this.showEvalBar = false;

      const savedLegal = localStorage.getItem('garbo_legal');
      if (savedLegal === '0') this.showLegalMoves = false;
    } catch {
      // ignore localStorage restrictions
    }
  }

  private canHumanMoveColor(color: Color): boolean {
    if (this.gameOver) return false;
    if (this.mode === 'local') return true;
    if (this.botThinking) return false;
    return color === this.humanColor;
  }

  private cancelPendingBot(): void {
    this.activeBotReqId = 0;
    this.botThinking = false;
    if (this.botDelayTimer !== null) {
      window.clearTimeout(this.botDelayTimer);
      this.botDelayTimer = null;
    }
  }

  private startNewGame(startFen = START_FEN, playSound = true): void {
    this.cancelPendingBot();
    this.activeHintReqId = 0;
    this.gameOver = null;

    if (this.mode === 'bot') {
      if (this.colorPref === 'random') {
        this.humanColor = Math.random() < 0.5 ? 'w' : 'b';
      } else {
        this.humanColor = this.colorPref;
      }
      this.boardView.setOrientation(this.humanColor);
    } else {
      this.humanColor = 'w';
      this.boardView.setOrientation('w');
    }

    this.history.reset(startFen);
    this.worker.postMessage({ type: 'newgame' } satisfies WorkerRequest);

    this.clockWhiteMs = this.baseTimeSec * 1000;
    this.clockBlackMs = this.baseTimeSec * 1000;
    this.setupClockInterval();

    this.resetEvalBar();
    this.hideHintBanner();
    this.syncAllUi();

    if (playSound) sounds.play('gameStart');

    this.maybeTriggerBotMove();
    this.requestEvalUpdate();
  }

  private setupClockInterval(): void {
    if (this.clockTimer !== null) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.baseTimeSec <= 0) return;

    this.lastTickPerf = performance.now();
    this.clockTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - this.lastTickPerf;
      this.lastTickPerf = now;

      // Clocks run after first move is made, while viewing the live tip and game isn't over
      if (
        this.gameOver ||
        this.history.cursor === 0 ||
        this.history.cursor < this.history.nodes.length - 1
      ) {
        return;
      }

      const turn = this.history.current().turn;
      if (turn === 'w') {
        this.clockWhiteMs = Math.max(0, this.clockWhiteMs - dt);
        if (this.clockWhiteMs <= 0) {
          this.declareTimeout('w');
        }
      } else {
        this.clockBlackMs = Math.max(0, this.clockBlackMs - dt);
        if (this.clockBlackMs <= 0) {
          this.declareTimeout('b');
        }
      }
      this.renderClocks();
    }, 100);
  }

  private declareTimeout(flaggedColor: Color): void {
    this.cancelPendingBot();
    const winner = flaggedColor === 'w' ? 'Black' : 'White';
    this.gameOver = {
      title: 'Time Out!',
      subtitle: `${winner} wins on time`,
    };
    sounds.play('gameEnd');
    this.syncAllUi();
  }

  private handleHumanMove(from: Square, to: Square, promotion?: PieceSymbol): void {
    if (this.gameOver) return;
    const movingColor = this.history.current().turn;
    const move = this.history.makeMove(from, to, promotion);
    if (!move) {
      sounds.play('illegal');
      return;
    }

    if (this.baseTimeSec > 0 && this.incrementSec > 0) {
      if (movingColor === 'w') this.clockWhiteMs += this.incrementSec * 1000;
      else this.clockBlackMs += this.incrementSec * 1000;
      this.lastTickPerf = performance.now();
    }

    this.playMoveSound(move.flags, Boolean(move.captured), Boolean(move.promotion), this.history.current().inCheck);
    this.hideHintBanner();
    this.checkNaturalGameOver();
    this.syncAllUi();

    if (!this.gameOver) {
      this.maybeTriggerBotMove();
      if (this.mode === 'local') {
        this.requestEvalUpdate();
      } else {
        // Also run a quick eval update so eval bar updates right after human's move
        this.requestEvalUpdate();
      }
    }
  }

  private maybeTriggerBotMove(): void {
    if (this.mode !== 'bot' || this.gameOver) return;
    // Only auto-move at the live tip of the timeline so Undo/Redo browsing isn't overwritten
    if (this.history.cursor < this.history.nodes.length - 1) return;

    const cur = this.history.current();
    if (cur.turn === this.humanColor) return;

    this.botThinking = true;
    const reqId = ++this.reqCounter;
    this.activeBotReqId = reqId;
    this.syncStatusAndPlayers();

    const msg: WorkerRequest = {
      type: 'search',
      requestId: reqId,
      fen: cur.fen,
      levelId: this.botLevel.id,
      historyFens: this.history.getActiveFens(),
    };
    this.worker.postMessage(msg);
  }

  private handleWorkerMessage(msg: WorkerResponse): void {
    if (msg.type === 'searchResult') {
      if (msg.requestId !== this.activeBotReqId) return;
      const minVisualDelay = Math.max(0, 220 - msg.result.timeMs);
      this.botDelayTimer = window.setTimeout(() => {
        if (msg.requestId !== this.activeBotReqId) return;
        this.applyBotResult(msg.result);
      }, minVisualDelay);
    } else if (msg.type === 'analyzeResult') {
      if (msg.requestId === this.activeEvalReqId) {
        this.updateEvalBarFromResult(msg.result);
      } else if (msg.requestId === this.activeHintReqId) {
        this.displayHintResult(msg.result);
      }
    }
  }

  private applyBotResult(res: SearchResult): void {
    this.botThinking = false;
    this.activeBotReqId = 0;
    if (this.gameOver || !res.bestMoveUci) {
      this.syncAllUi();
      return;
    }

    const botColor = this.history.current().turn;
    let applied = this.history.makeUciMove(res.bestMoveUci);
    if (!applied) {
      // Safety fallback: pick first legal move from chess.js if ever needed
      const chess = this.history.getChess();
      const legal = chess.moves({ verbose: true });
      if (legal.length > 0) {
        applied = this.history.makeMove(legal[0].from, legal[0].to, legal[0].promotion);
      }
    }

    if (applied) {
      if (this.baseTimeSec > 0 && this.incrementSec > 0) {
        if (botColor === 'w') this.clockWhiteMs += this.incrementSec * 1000;
        else this.clockBlackMs += this.incrementSec * 1000;
        this.lastTickPerf = performance.now();
      }
      this.playMoveSound(
        applied.flags,
        Boolean(applied.captured),
        Boolean(applied.promotion),
        this.history.current().inCheck
      );
      this.updateEvalBarFromResult(res);
      this.checkNaturalGameOver();
    }

    this.syncAllUi();
  }

  private playMoveSound(flags: string, captured: boolean, promoted: boolean, inCheck: boolean): void {
    if (inCheck) {
      sounds.play('check');
    } else if (promoted) {
      sounds.play('promote');
    } else if (flags.includes('k') || flags.includes('q')) {
      sounds.play('castle');
    } else if (captured || flags.includes('e')) {
      sounds.play('capture');
    } else {
      sounds.play('move');
    }
  }

  private checkNaturalGameOver(): void {
    const chess = this.history.getChess();
    if (chess.isCheckmate()) {
      const winner = chess.turn() === 'w' ? 'Black' : 'White';
      this.gameOver = {
        title: 'Checkmate!',
        subtitle: `${winner} wins by checkmate`,
      };
      sounds.play('gameEnd');
    } else if (chess.isStalemate()) {
      this.gameOver = {
        title: 'Draw — Stalemate',
        subtitle: 'No legal moves available',
      };
      sounds.play('gameEnd');
    } else if (chess.isInsufficientMaterial()) {
      this.gameOver = {
        title: 'Draw — Insufficient Material',
        subtitle: 'Neither side has mating material',
      };
      sounds.play('gameEnd');
    } else if (this.history.isThreefoldRepetition()) {
      this.gameOver = {
        title: 'Draw — Threefold Repetition',
        subtitle: 'Same position repeated 3 times',
      };
      sounds.play('gameEnd');
    } else if (chess.isDraw()) {
      this.gameOver = {
        title: 'Draw — 50-Move Rule',
        subtitle: '50 moves without pawn push or capture',
      };
      sounds.play('gameEnd');
    } else {
      // Clear gameOver if user undid out of checkmate!
      this.gameOver = null;
    }
  }

  private requestEvalUpdate(): void {
    if (!this.showEvalBar) return;
    const chess = this.history.getChess();
    if (chess.isCheckmate()) {
      const whiteWon = chess.turn() === 'b';
      this.renderEvalBar(whiteWon ? 100 : 0, whiteWon ? '1-0' : '0-1');
      return;
    }
    if (chess.isDraw() || this.history.isThreefoldRepetition()) {
      this.renderEvalBar(50, '0.0');
      return;
    }

    const reqId = ++this.reqCounter;
    this.activeEvalReqId = reqId;
    this.worker.postMessage({
      type: 'analyze',
      requestId: reqId,
      fen: this.history.current().fen,
      timeLimitMs: 180,
      maxDepth: 5,
      historyFens: this.history.getActiveFens(),
    } satisfies WorkerRequest);
  }

  private resetEvalBar(): void {
    this.renderEvalBar(50, '0.0');
  }

  private updateEvalBarFromResult(res: SearchResult): void {
    if (res.mateIn !== null) {
      const pct = res.mateIn > 0 ? 98 : 2;
      const label = `M${Math.abs(res.mateIn)}`;
      this.renderEvalBar(pct, label);
      return;
    }
    const cp = res.scoreWhiteCp;
    const whitePct = Math.min(96, Math.max(4, 50 + 50 * (2 / (1 + Math.exp(-0.0038 * cp)) - 1)));
    const pawns = cp / 100;
    const sign = pawns > 0.04 ? '+' : '';
    this.renderEvalBar(whitePct, `${sign}${pawns.toFixed(1)}`);
  }

  private renderEvalBar(whitePercent: number, text: string): void {
    const bar = document.getElementById('eval-bar')!;
    const fill = document.getElementById('eval-fill')!;
    const label = document.getElementById('eval-label')!;
    bar.classList.toggle('hidden', !this.showEvalBar);
    bar.classList.toggle('flipped', this.boardView.getOrientation() === 'b');
    fill.style.height = `${whitePercent.toFixed(1)}%`;
    label.textContent = text;
  }

  private requestHint(): void {
    if (this.gameOver) return;
    const reqId = ++this.reqCounter;
    this.activeHintReqId = reqId;
    const banner = document.getElementById('hint-banner')!;
    banner.textContent = '🔍 Calculating best move…';
    banner.classList.remove('hidden');

    this.worker.postMessage({
      type: 'analyze',
      requestId: reqId,
      fen: this.history.current().fen,
      timeLimitMs: 480,
      maxDepth: 7,
      historyFens: this.history.getActiveFens(),
    } satisfies WorkerRequest);
  }

  private displayHintResult(res: SearchResult): void {
    if (!res.bestMoveUci) return;
    const from = res.bestMoveUci.slice(0, 2) as Square;
    const to = res.bestMoveUci.slice(2, 4) as Square;
    const promo = res.bestMoveUci.length >= 5 ? (res.bestMoveUci[4] as PieceSymbol) : undefined;

    const chess = this.history.getChess();
    const mv = chess.move({ from, to, promotion: promo });
    const san = mv ? mv.san : res.bestMoveUci;

    const evalStr =
      res.mateIn !== null
        ? `Mate in ${Math.abs(res.mateIn)}`
        : `${res.scoreWhiteCp >= 0 ? '+' : ''}${(res.scoreWhiteCp / 100).toFixed(2)}`;

    this.boardView.setHintArrow({ from, to });
    const banner = document.getElementById('hint-banner')!;
    banner.textContent = `💡 Hint: ${san} (${evalStr} · depth ${res.depth})`;
    banner.classList.remove('hidden');
  }

  private hideHintBanner(): void {
    document.getElementById('hint-banner')!.classList.add('hidden');
  }

  private handleUndo(): void {
    const wasThinking = this.botThinking;
    this.cancelPendingBot();
    if (this.history.undoTurn(this.mode === 'bot', this.humanColor, wasThinking)) {
      this.checkNaturalGameOver();
      sounds.play('move');
      this.hideHintBanner();
      this.syncAllUi();
      this.requestEvalUpdate();
    }
  }

  private handleRedo(): void {
    this.cancelPendingBot();
    if (this.history.redoTurn(this.mode === 'bot', this.humanColor)) {
      this.checkNaturalGameOver();
      sounds.play('move');
      this.hideHintBanner();
      this.syncAllUi();
      this.requestEvalUpdate();
      // If redoing reached the end and it happens to be bot's turn, let bot play
      if (this.history.cursor === this.history.nodes.length - 1) {
        this.maybeTriggerBotMove();
      }
    }
  }

  private syncAllUi(): void {
    const cur = this.history.current();
    const lastMove = cur.from && cur.to ? { from: cur.from, to: cur.to } : null;
    this.boardView.setState(this.history.getChess(), lastMove);

    this.syncStatusAndPlayers();
    this.renderClocks();
    this.renderMoveList();
    this.renderNavButtons();
    this.renderEvalOrientation();
  }

  private renderEvalOrientation(): void {
    const bar = document.getElementById('eval-bar')!;
    bar.classList.toggle('hidden', !this.showEvalBar);
    bar.classList.toggle('flipped', this.boardView.getOrientation() === 'b');
  }

  private syncStatusAndPlayers(): void {
    const cur = this.history.current();
    const orient = this.boardView.getOrientation();
    const topColor: Color = orient === 'w' ? 'b' : 'w';
    const bottomColor: Color = orient;

    const describeSide = (c: Color) => {
      if (this.mode === 'local') {
        return {
          name: c === 'w' ? 'White Player' : 'Black Player',
          badge: c === 'w' ? 'White' : 'Black',
          avatar: c === 'w' ? '⬜' : '⬛',
          isBot: false,
        };
      }
      if (c === this.humanColor) {
        return {
          name: 'You',
          badge: c === 'w' ? 'White' : 'Black',
          avatar: '👤',
          isBot: false,
        };
      }
      return {
        name: this.botLevel.name,
        badge: `${this.botLevel.elo} Elo`,
        avatar: this.botLevel.avatar,
        isBot: true,
      };
    };

    const topInfo = describeSide(topColor);
    const botInfo = describeSide(bottomColor);

    document.getElementById('avatar-top')!.textContent = topInfo.avatar;
    document.getElementById('name-top')!.textContent = topInfo.name;
    const badgeTop = document.getElementById('badge-top')!;
    badgeTop.textContent = topInfo.badge;
    badgeTop.classList.toggle('subtle', !topInfo.isBot);
    document
      .getElementById('thinking-top')!
      .classList.toggle('hidden', !(topInfo.isBot && this.botThinking));

    document.getElementById('avatar-bottom')!.textContent = botInfo.avatar;
    document.getElementById('name-bottom')!.textContent = botInfo.name;
    const badgeBottom = document.getElementById('badge-bottom')!;
    badgeBottom.textContent = botInfo.badge;
    badgeBottom.classList.toggle('subtle', !botInfo.isBot);
    document
      .getElementById('thinking-bottom')!
      .classList.toggle('hidden', !(botInfo.isBot && this.botThinking));

    // Material & Captured Pieces
    const mat = this.history.getMaterialBalance();
    this.renderCapturedStrip(
      document.getElementById('captured-top')!,
      topColor === 'w' ? mat.capturedByWhite : mat.capturedByBlack,
      topColor === 'w' ? 'b' : 'w',
      topColor === 'w' ? mat.whiteAdvantage : -mat.whiteAdvantage
    );
    this.renderCapturedStrip(
      document.getElementById('captured-bottom')!,
      bottomColor === 'w' ? mat.capturedByWhite : mat.capturedByBlack,
      bottomColor === 'w' ? 'b' : 'w',
      bottomColor === 'w' ? mat.whiteAdvantage : -mat.whiteAdvantage
    );

    // Mode chip & Status
    const chipLabel = document.getElementById('chip-bot-label')!;
    chipLabel.textContent =
      this.mode === 'bot'
        ? `${this.botLevel.avatar} ${this.botLevel.elo} Elo ▾`
        : '👥 Pass & Play ▾';

    const statusEl = document.getElementById('status-text')!;
    if (this.gameOver) {
      statusEl.textContent = this.gameOver.title;
    } else if (this.botThinking) {
      statusEl.textContent = `${this.botLevel.name} is thinking…`;
    } else {
      const checkSuffix = cur.inCheck ? ' · Check!' : '';
      statusEl.textContent = `${cur.turn === 'w' ? 'White' : 'Black'} to move${checkSuffix}`;
    }

    // Opening Detector
    const sanHist = this.history.getActiveSanHistory();
    const opening = detectOpening(sanHist);
    const opBar = document.getElementById('opening-bar')!;
    if (opening) {
      opBar.textContent = `${opening.eco} · ${opening.name}`;
    } else if (sanHist.length === 0) {
      opBar.textContent =
        this.history.initialFen === START_FEN ? 'Starting Position' : 'Custom FEN Position';
    }

    // Game Over Banner
    const goBanner = document.getElementById('gameover-banner')!;
    if (this.gameOver) {
      document.getElementById('gameover-title')!.textContent = this.gameOver.title;
      document.getElementById('gameover-sub')!.textContent = this.gameOver.subtitle;
      goBanner.classList.remove('hidden');
    } else {
      goBanner.classList.add('hidden');
    }

    // Resume Bot Banner when paused on bot's turn inside history
    const resumeBanner = document.getElementById('resume-bot-banner')!;
    const showResume =
      !this.gameOver &&
      this.mode === 'bot' &&
      !this.botThinking &&
      this.history.cursor < this.history.nodes.length - 1 &&
      cur.turn !== this.humanColor;
    resumeBanner.classList.toggle('hidden', !showResume);
  }

  private renderCapturedStrip(
    el: HTMLElement,
    pieces: PieceSymbol[],
    pieceColor: Color,
    advantage: number
  ): void {
    el.innerHTML = '';
    for (const pt of pieces) {
      const icon = document.createElement('span');
      icon.className = 'cap-icon';
      icon.style.backgroundImage = `url("${getPieceDataUri(pieceColor, pt)}")`;
      el.appendChild(icon);
    }
    if (advantage > 0) {
      const diff = document.createElement('span');
      diff.className = 'mat-diff';
      diff.textContent = `+${advantage}`;
      el.appendChild(diff);
    }
  }

  private formatClock(ms: number): string {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private renderClocks(): void {
    const topEl = document.getElementById('clock-top')!;
    const botEl = document.getElementById('clock-bottom')!;

    if (this.baseTimeSec <= 0) {
      topEl.classList.add('hidden');
      botEl.classList.add('hidden');
      return;
    }

    topEl.classList.remove('hidden');
    botEl.classList.remove('hidden');

    const orient = this.boardView.getOrientation();
    const topColor: Color = orient === 'w' ? 'b' : 'w';
    const topMs = topColor === 'w' ? this.clockWhiteMs : this.clockBlackMs;
    const botMs = topColor === 'w' ? this.clockBlackMs : this.clockWhiteMs;

    topEl.textContent = this.formatClock(topMs);
    botEl.textContent = this.formatClock(botMs);

    const liveRunning =
      !this.gameOver &&
      this.history.cursor > 0 &&
      this.history.cursor === this.history.nodes.length - 1;
    const turn = this.history.current().turn;

    topEl.classList.toggle('clock-active', liveRunning && turn === topColor);
    botEl.classList.toggle('clock-active', liveRunning && turn !== topColor);
    topEl.classList.toggle('clock-low', topMs <= 20000);
    botEl.classList.toggle('clock-low', botMs <= 20000);
  }

  private renderMoveList(): void {
    const emptyEl = document.getElementById('moves-empty')!;
    const listEl = document.getElementById('moves-list')!;
    const nodes = this.history.nodes;

    if (nodes.length <= 1) {
      emptyEl.classList.remove('hidden');
      listEl.innerHTML = '';
      return;
    }

    emptyEl.classList.add('hidden');
    listEl.innerHTML = '';

    const firstMoveBlack = nodes[0].turn === 'b';
    let idx = 1;
    let moveNum = 1;

    if (firstMoveBlack && idx < nodes.length) {
      const row = document.createElement('div');
      row.className = 'move-row';
      row.innerHTML = `<span class="move-num">1.</span><span class="move-ply">…</span>`;
      row.appendChild(this.createPlyButton(idx));
      listEl.appendChild(row);
      idx++;
      moveNum++;
    }

    while (idx < nodes.length) {
      const row = document.createElement('div');
      row.className = 'move-row';
      const numSpan = document.createElement('span');
      numSpan.className = 'move-num';
      numSpan.textContent = `${moveNum}.`;
      row.appendChild(numSpan);

      row.appendChild(this.createPlyButton(idx));
      idx++;

      if (idx < nodes.length) {
        row.appendChild(this.createPlyButton(idx));
        idx++;
      } else {
        row.appendChild(document.createElement('span'));
      }

      listEl.appendChild(row);
      moveNum++;
    }

    const activeBtn = listEl.querySelector('.move-ply.active') as HTMLElement | null;
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }

  private createPlyButton(nodeIdx: number): HTMLButtonElement {
    const node = this.history.nodes[nodeIdx];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'move-ply';
    if (nodeIdx === this.history.cursor) btn.classList.add('active');
    if (nodeIdx > this.history.cursor) btn.classList.add('undone');
    btn.textContent = node.san ?? '';
    btn.addEventListener('click', () => {
      this.cancelPendingBot();
      this.history.jumpTo(nodeIdx);
      this.checkNaturalGameOver();
      sounds.play('move');
      this.hideHintBanner();
      this.syncAllUi();
      this.requestEvalUpdate();
    });
    return btn;
  }

  private renderNavButtons(): void {
    const canBack = this.history.canUndo();
    const canFwd = this.history.canRedo();
    (document.getElementById('btn-first') as HTMLButtonElement).disabled = !canBack;
    (document.getElementById('btn-prev') as HTMLButtonElement).disabled = !canBack;
    (document.getElementById('btn-undo') as HTMLButtonElement).disabled = !canBack;
    (document.getElementById('btn-next') as HTMLButtonElement).disabled = !canFwd;
    (document.getElementById('btn-last') as HTMLButtonElement).disabled = !canFwd;
    (document.getElementById('btn-redo') as HTMLButtonElement).disabled = !canFwd;
    (document.getElementById('btn-resign') as HTMLButtonElement).disabled = Boolean(this.gameOver);
  }

  private populateBotGrid(): void {
    const grid = document.getElementById('bot-grid')!;
    grid.innerHTML = '';
    for (const bot of BOT_LEVELS) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `bot-option ${bot.id === this.draftBotId ? 'selected' : ''}`;
      card.dataset.botId = bot.id;
      card.innerHTML = `
        <span class="bot-opt-avatar">${bot.avatar}</span>
        <div class="bot-opt-info">
          <div class="bot-opt-top">
            <span class="bot-opt-name">${bot.name}</span>
            <span class="bot-opt-elo">${bot.elo} Elo</span>
          </div>
          <div class="bot-opt-desc">${bot.tagline}</div>
        </div>
      `;
      card.addEventListener('click', () => {
        this.draftBotId = bot.id;
        grid.querySelectorAll('.bot-option').forEach((el) => {
          el.classList.toggle('selected', (el as HTMLElement).dataset.botId === bot.id);
        });
      });
      grid.appendChild(card);
    }
  }

  private openNewGameModal(): void {
    this.draftMode = this.mode;
    this.draftBotId = this.botLevel.id;
    this.draftColorPref = this.colorPref;
    this.draftTimeStr = `${this.baseTimeSec}|${this.incrementSec}`;

    this.populateBotGrid();
    document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn as HTMLElement).dataset.mode === this.draftMode);
    });
    document.getElementById('bot-config-section')!.classList.toggle('hidden', this.draftMode !== 'bot');
    document.querySelectorAll('#color-selector .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn as HTMLElement).dataset.color === this.draftColorPref);
    });
    document.querySelectorAll('#time-selector .time-btn').forEach((btn) => {
      btn.classList.toggle('active', (btn as HTMLElement).dataset.time === this.draftTimeStr);
    });

    document.getElementById('modal-newgame')!.classList.remove('hidden');
  }

  private closeNewGameModal(): void {
    document.getElementById('modal-newgame')!.classList.add('hidden');
  }

  private showToast(text: string): void {
    const toast = document.getElementById('toast')!;
    toast.textContent = text;
    toast.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => toast.classList.add('hidden'), 2000);
  }

  private bindUiEvents(): void {
    // Header buttons
    document.getElementById('btn-open-newgame')!.addEventListener('click', () => this.openNewGameModal());
    document.getElementById('btn-change-bot')!.addEventListener('click', () => this.openNewGameModal());
    document.getElementById('btn-gameover-new')!.addEventListener('click', () => this.openNewGameModal());

    document.getElementById('btn-rematch')!.addEventListener('click', () => {
      if (this.mode === 'bot' && this.colorPref === 'random') {
        this.humanColor = this.humanColor === 'w' ? 'b' : 'w';
      }
      this.startNewGame(START_FEN, true);
    });

    document.getElementById('select-theme')!.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      document.body.dataset.theme = val;
      try {
        localStorage.setItem('garbo_theme', val);
      } catch {}
    });

    const evalBtn = document.getElementById('btn-toggle-eval')!;
    evalBtn.classList.toggle('active', this.showEvalBar);
    evalBtn.addEventListener('click', () => {
      this.showEvalBar = !this.showEvalBar;
      evalBtn.classList.toggle('active', this.showEvalBar);
      try {
        localStorage.setItem('garbo_eval', this.showEvalBar ? '1' : '0');
      } catch {}
      this.renderEvalOrientation();
      if (this.showEvalBar) this.requestEvalUpdate();
    });

    const legalBtn = document.getElementById('btn-toggle-legal')!;
    legalBtn.classList.toggle('active', this.showLegalMoves);
    legalBtn.addEventListener('click', () => {
      this.showLegalMoves = !this.showLegalMoves;
      legalBtn.classList.toggle('active', this.showLegalMoves);
      this.boardView.setShowLegalMoves(this.showLegalMoves);
      try {
        localStorage.setItem('garbo_legal', this.showLegalMoves ? '1' : '0');
      } catch {}
    });

    const soundBtn = document.getElementById('btn-toggle-sound')!;
    const refreshSoundBtn = () => {
      const muted = sounds.isMuted();
      soundBtn.textContent = muted ? '🔇' : '🔊';
      soundBtn.classList.toggle('active', !muted);
    };
    refreshSoundBtn();
    soundBtn.addEventListener('click', () => {
      sounds.toggleMute();
      refreshSoundBtn();
    });

    // Scrubber & Undo/Redo
    document.getElementById('btn-first')!.addEventListener('click', () => {
      this.cancelPendingBot();
      if (this.history.jumpTo(0)) {
        this.checkNaturalGameOver();
        sounds.play('move');
        this.syncAllUi();
        this.requestEvalUpdate();
      }
    });
    document.getElementById('btn-prev')!.addEventListener('click', () => {
      this.cancelPendingBot();
      if (this.history.stepBack()) {
        this.checkNaturalGameOver();
        sounds.play('move');
        this.syncAllUi();
        this.requestEvalUpdate();
      }
    });
    document.getElementById('btn-next')!.addEventListener('click', () => {
      this.cancelPendingBot();
      if (this.history.stepForward()) {
        this.checkNaturalGameOver();
        sounds.play('move');
        this.syncAllUi();
        this.requestEvalUpdate();
      }
    });
    document.getElementById('btn-last')!.addEventListener('click', () => {
      this.cancelPendingBot();
      if (this.history.jumpTo(this.history.nodes.length - 1)) {
        this.checkNaturalGameOver();
        sounds.play('move');
        this.syncAllUi();
        this.requestEvalUpdate();
        this.maybeTriggerBotMove();
      }
    });

    document.getElementById('btn-undo')!.addEventListener('click', () => this.handleUndo());
    document.getElementById('btn-redo')!.addEventListener('click', () => this.handleRedo());

    document.getElementById('btn-resume-here')!.addEventListener('click', () => {
      // Truncate redo tail at current cursor and let bot play from here
      this.history.nodes = this.history.nodes.slice(0, this.history.cursor + 1);
      this.syncAllUi();
      this.maybeTriggerBotMove();
    });

    // Tools
    document.getElementById('btn-hint')!.addEventListener('click', () => this.requestHint());
    document.getElementById('btn-flip')!.addEventListener('click', () => {
      this.boardView.flip();
      this.syncAllUi();
    });
    document.getElementById('btn-resign')!.addEventListener('click', () => {
      if (this.gameOver) return;
      this.cancelPendingBot();
      const loser =
        this.mode === 'bot'
          ? this.humanColor === 'w'
            ? 'White'
            : 'Black'
          : this.history.current().turn === 'w'
          ? 'White'
          : 'Black';
      const winner = loser === 'White' ? 'Black' : 'White';
      this.gameOver = {
        title: `${winner} Wins`,
        subtitle: `${loser} resigned`,
      };
      sounds.play('gameEnd');
      this.syncAllUi();
    });

    document.getElementById('btn-copy-pgn')!.addEventListener('click', () => {
      const wName =
        this.mode === 'bot' ? (this.humanColor === 'w' ? 'Player' : this.botLevel.name) : 'White';
      const bName =
        this.mode === 'bot' ? (this.humanColor === 'b' ? 'Player' : this.botLevel.name) : 'Black';
      const pgn = this.history.exportPgn(wName, bName);
      navigator.clipboard?.writeText(pgn).then(() => this.showToast('PGN copied to clipboard!'));
    });

    document.getElementById('btn-copy-fen')!.addEventListener('click', () => {
      const fen = this.history.current().fen;
      navigator.clipboard?.writeText(fen).then(() => this.showToast('FEN copied to clipboard!'));
    });

    // New Game Modal Controls
    document.getElementById('btn-close-newgame')!.addEventListener('click', () => this.closeNewGameModal());
    document.getElementById('btn-cancel-newgame')!.addEventListener('click', () => this.closeNewGameModal());
    document.getElementById('modal-newgame')!.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.closeNewGameModal();
    });

    document.querySelectorAll('#mode-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draftMode = ((btn as HTMLElement).dataset.mode as GameMode) || 'bot';
        document.querySelectorAll('#mode-selector .seg-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        document
          .getElementById('bot-config-section')!
          .classList.toggle('hidden', this.draftMode !== 'bot');
      });
    });

    document.querySelectorAll('#color-selector .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draftColorPref = ((btn as HTMLElement).dataset.color as ColorPref) || 'w';
        document.querySelectorAll('#color-selector .seg-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    document.querySelectorAll('#time-selector .time-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.draftTimeStr = (btn as HTMLElement).dataset.time || '0|0';
        document.querySelectorAll('#time-selector .time-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
      });
    });

    document.getElementById('btn-start-game')!.addEventListener('click', () => {
      this.mode = this.draftMode;
      this.botLevel = getBotLevelById(this.draftBotId);
      this.colorPref = this.draftColorPref;
      const [base, inc] = this.draftTimeStr.split('|').map((n) => parseInt(n, 10) || 0);
      this.baseTimeSec = base;
      this.incrementSec = inc;
      try {
        localStorage.setItem('garbo_bot_id', this.botLevel.id);
      } catch {}
      this.closeNewGameModal();
      this.startNewGame(START_FEN, true);
    });

    // Import FEN / PGN Modal
    const importModal = document.getElementById('modal-import')!;
    const importText = document.getElementById('textarea-import') as HTMLTextAreaElement;
    const importErr = document.getElementById('import-error')!;

    document.getElementById('btn-open-import')!.addEventListener('click', () => {
      importText.value = this.history.current().fen;
      importErr.classList.add('hidden');
      importModal.classList.remove('hidden');
      importText.focus();
      importText.select();
    });

    const closeImport = () => importModal.classList.add('hidden');
    document.getElementById('btn-close-import')!.addEventListener('click', closeImport);
    importModal.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeImport();
    });

    document.getElementById('btn-reset-startfen')!.addEventListener('click', () => {
      importText.value = START_FEN;
      importErr.classList.add('hidden');
    });

    document.getElementById('btn-apply-import')!.addEventListener('click', () => {
      const raw = importText.value.trim();
      if (!raw) return;

      // Try as FEN first
      try {
        const testChess = new Chess(raw);
        const validFen = testChess.fen();
        closeImport();
        if (this.mode === 'bot') {
          this.colorPref = testChess.turn();
        }
        this.startNewGame(validFen, true);
        return;
      } catch {
        // Fall through to PGN parser
      }

      this.cancelPendingBot();
      if (this.history.loadPgn(raw)) {
        closeImport();
        this.gameOver = null;
        this.checkNaturalGameOver();
        sounds.play('gameStart');
        this.syncAllUi();
        this.requestEvalUpdate();
        this.maybeTriggerBotMove();
      } else {
        importErr.classList.remove('hidden');
      }
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!document.getElementById('modal-newgame')!.classList.contains('hidden')) {
        if (e.key === 'Escape') this.closeNewGameModal();
        return;
      }
      if (!importModal.classList.contains('hidden')) {
        if (e.key === 'Escape') closeImport();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.handleRedo();
        else this.handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.handleRedo();
        return;
      }

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          document.getElementById('btn-prev')!.click();
          break;
        case 'ArrowRight':
          e.preventDefault();
          document.getElementById('btn-next')!.click();
          break;
        case 'ArrowUp':
          e.preventDefault();
          document.getElementById('btn-first')!.click();
          break;
        case 'ArrowDown':
          e.preventDefault();
          document.getElementById('btn-last')!.click();
          break;
        case 'z':
        case 'Z':
          this.handleUndo();
          break;
        case 'y':
        case 'Y':
          this.handleRedo();
          break;
        case 'f':
        case 'F':
          document.getElementById('btn-flip')!.click();
          break;
        case 'h':
        case 'H':
          this.requestHint();
          break;
        case 'n':
        case 'N':
          this.openNewGameModal();
          break;
        case 'e':
        case 'E':
          evalBtn.click();
          break;
        case 'm':
        case 'M':
          soundBtn.click();
          break;
      }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new GarboChessApp();
});
