# ♞ Garbo Chess

A fast, zero-backend static web chess app hosted on GitHub Pages with calibrated bot difficulty levels from **400 Elo** up to **1800+ Elo**, smart Undo/Redo move navigation, live evaluation bar, tactical hints, chess clocks, ECO opening recognition, and PGN/FEN import/export.

🔗 **Play Live:** [https://wolfe88.github.io/garbo_chess/](https://wolfe88.github.io/garbo_chess/)

## Features

- **6 Calibrated Bot Personalities (400 – 1800+ Elo)** running in a dedicated **Web Worker** (`0x88` mailbox board + Zobrist hashing + Transposition Table + Principal Variation Search + Quiescence Search + Peesto Tapered Evaluation + Opening Book):
  - 🐣 **Rusty Pawn (400 Elo)** — Beginner
  - 🐴 **Casual Knight (700 Elo)** — Novice
  - 🦊 **Club Bishop (1000 Elo)** — Casual Club
  - 🦉 **Tactical Rook (1250 Elo)** — Intermediate
  - 🐺 **Garbo Challenger (1500 Elo)** — Strong Club
  - 🤖 **Garbo Grandmaster (1800+ Elo)** — Full Uncapped Engine
- **Undo / Redo & Interactive Move Timeline**:
  - Smart turn-aware **Undo** (`Z` / `Ctrl+Z`) and **Redo** (`Y` / `Ctrl+Y`), single-ply scrubbing (`⏮ ◀ ▶ ⏭`), and click-any-move jumping.
  - Play a new move from any historical position to cleanly branch the game.
- **Modern Chessboard UX**:
  - Smooth **Drag-and-Drop** + **Click-to-Move** (desktop & mobile touch).
  - **Right-click drag** to draw tactical arrows & right-click squares to highlight.
  - Inline **Pawn Promotion Chooser**, legal move indicators, last-move & check highlights, and **4 Board Themes** (Tournament Green, Classic Maple, Ocean Slate, Royal Amethyst).
- **Live Evaluation Bar & Tactical Hints (`H`)**:
  - Real-time engine evaluation bar + best-move hint arrow on demand.
- **Game Modes, Clocks & Tools**:
  - **Play vs Bot** (White / Black / Random) or **2-Player Pass & Play**.
  - Bullet, Blitz, Rapid, and Unlimited time controls (`1+0`, `3+0`, `3+2`, `5+0`, `10+0`, `15+10`).
  - Live **ECO Opening Detector**, **Captured Pieces & Material Diff**, **Procedural Web Audio Sounds**, and **Copy / Load FEN & PGN**.

## Local Development

```bash
npm install
npm run dev      # Start local dev server
npm test         # Run Perft, engine tactics, and history tests
npm run build    # Build static site into ./dist
```
