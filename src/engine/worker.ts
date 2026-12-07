import { getBotLevelById } from './levels';
import { GarboEngine, SearchResult } from './search';

export type WorkerRequest =
  | {
      type: 'search';
      requestId: number;
      fen: string;
      levelId: string;
      historyFens: string[];
    }
  | {
      type: 'analyze';
      requestId: number;
      fen: string;
      timeLimitMs?: number;
      maxDepth?: number;
      historyFens: string[];
    }
  | {
      type: 'newgame';
    };

export type WorkerResponse =
  | {
      type: 'searchResult';
      requestId: number;
      result: SearchResult;
    }
  | {
      type: 'analyzeResult';
      requestId: number;
      result: SearchResult;
    };

const engine = new GarboEngine();

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (msg.type === 'newgame') {
    engine.clearTT();
    return;
  }
  if (msg.type === 'search') {
    const level = getBotLevelById(msg.levelId);
    const result = engine.searchBestMove(msg.fen, level, msg.historyFens);
    const resp: WorkerResponse = {
      type: 'searchResult',
      requestId: msg.requestId,
      result,
    };
    self.postMessage(resp);
  } else if (msg.type === 'analyze') {
    const result = engine.analyzePosition(
      msg.fen,
      msg.timeLimitMs ?? 320,
      msg.maxDepth ?? 6,
      msg.historyFens
    );
    const resp: WorkerResponse = {
      type: 'analyzeResult',
      requestId: msg.requestId,
      result,
    };
    self.postMessage(resp);
  }
};
