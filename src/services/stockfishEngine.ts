import type { EngineEval } from '../types/chess';
import { parseUciInfoLine } from '../utils/classification';

type Listener = (line: string) => void;

function supportsWasm(): boolean {
  try {
    return (
      typeof WebAssembly === 'object' &&
      typeof WebAssembly.validate === 'function' &&
      WebAssembly.validate(Uint8Array.of(0x0, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00))
    );
  } catch {
    return false;
  }
}

/**
 * Manages a dedicated single-threaded Stockfish Web Worker (non-blocking UI).
 * Serializes UCI commands cleanly and supports instant cancellation for rapid board scrubbing.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private listeners = new Set<Listener>();
  private activeJobId = 0;
  private queue: Promise<unknown> = Promise.resolve();

  private spawnWorker(scriptPath: string): Promise<Worker> {
    return new Promise((resolve, reject) => {
      try {
        const w = new Worker(scriptPath);
        let settled = false;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            w.terminate();
            reject(new Error(`Stockfish worker timed out loading ${scriptPath}`));
          }
        }, 8000);

        const onBootMessage = (e: MessageEvent) => {
          const line = typeof e.data === 'string' ? e.data : String(e.data ?? '');
          if (line.includes('uciok') && !settled) {
            settled = true;
            window.clearTimeout(timeout);
            w.removeEventListener('message', onBootMessage);
            w.addEventListener('message', (evt: MessageEvent) => {
              const msg = typeof evt.data === 'string' ? evt.data : String(evt.data ?? '');
              for (const fn of this.listeners) {
                fn(msg);
              }
            });
            resolve(w);
          }
        };

        w.addEventListener('error', (err) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            w.terminate();
            reject(err);
          }
        });

        w.addEventListener('message', onBootMessage);
        w.postMessage('uci');
      } catch (err) {
        reject(err);
      }
    });
  }

  public async init(): Promise<void> {
    if (this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const base = import.meta.env.BASE_URL.endsWith('/')
        ? import.meta.env.BASE_URL
        : `${import.meta.env.BASE_URL}/`;
      const primary = supportsWasm()
        ? `${base}engine/stockfish.wasm.js`
        : `${base}engine/stockfish.js`;
      try {
        this.worker = await this.spawnWorker(primary);
      } catch {
        // Fallback to pure JS Stockfish build if WASM fails to instantiate
        this.worker = await this.spawnWorker(`${base}engine/stockfish.js`);
      }
      await this.waitReady();
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private waitReady(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.worker) {
        resolve();
        return;
      }
      const onLine: Listener = (line) => {
        if (line.trim() === 'readyok') {
          this.listeners.delete(onLine);
          resolve();
        }
      };
      this.listeners.add(onLine);
      this.send('isready');
    });
  }

  /**
   * Immediately halts any currently running search.
   */
  public stop(): void {
    this.activeJobId++;
    this.send('stop');
  }

  /**
   * Computes a bot move for the given FEN at Skill Level 1..20.
   */
  public async getBotMove(
    fen: string,
    skillLevel: number
  ): Promise<{ bestMove: string }> {
    const jobId = ++this.activeJobId;
    this.send('stop');

    const run = async (): Promise<{ bestMove: string }> => {
      await this.init();
      if (jobId !== this.activeJobId) {
        return { bestMove: '' };
      }

      const clampedLevel = Math.max(1, Math.min(20, Math.round(skillLevel)));
      // Scale depth & think time smoothly so low levels play quickly & make realistic errors
      // while high levels play strongly without lagging the UX.
      const depth =
        clampedLevel <= 3
          ? 2 + clampedLevel
          : clampedLevel <= 8
          ? 6 + Math.floor((clampedLevel - 3) / 2)
          : clampedLevel <= 14
          ? 10 + Math.floor((clampedLevel - 8) / 2)
          : 13 + Math.min(4, Math.floor((clampedLevel - 14) / 2));

      const movetime =
        clampedLevel <= 5 ? 250 : clampedLevel <= 12 ? 550 : 950;

      this.send('setoption name UCI_AnalyseMode value false');
      this.send(`setoption name Skill Level value ${clampedLevel}`);
      await this.waitReady();

      if (jobId !== this.activeJobId) {
        return { bestMove: '' };
      }

      return new Promise<{ bestMove: string }>((resolve) => {
        const timeout = window.setTimeout(() => {
          this.send('stop');
        }, movetime + 1200);

        const onLine: Listener = (line) => {
          if (line.startsWith('bestmove')) {
            window.clearTimeout(timeout);
            this.listeners.delete(onLine);
            const parts = line.trim().split(/\s+/);
            const best = parts[1] && parts[1] !== '(none)' ? parts[1] : '';
            resolve({ bestMove: best });
          }
        };

        this.listeners.add(onLine);
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth} movetime ${movetime}`);
      });
    };

    const chained = this.queue.then(run, run);
    this.queue = chained.catch(() => undefined);
    return chained;
  }

  /**
   * Evaluates a position to the requested depth, streaming live EngineEval updates
   * (White-perspective scores) to onProgress.
   */
  public async analyzePosition(
    fen: string,
    depth = 13,
    onProgress?: (ev: EngineEval) => void,
    maxTimeMs = 1500
  ): Promise<EngineEval | null> {
    const jobId = ++this.activeJobId;
    this.send('stop');

    const sideToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';

    const run = async (): Promise<EngineEval | null> => {
      await this.init();
      if (jobId !== this.activeJobId) {
        return null;
      }

      // Always analyze at full strength with neutral contempt & analysis mode
      this.send('setoption name UCI_AnalyseMode value true');
      this.send('setoption name Contempt value 0');
      this.send('setoption name Skill Level value 20');
      await this.waitReady();

      if (jobId !== this.activeJobId) {
        return null;
      }

      return new Promise<EngineEval | null>((resolve) => {
        let latestEval: EngineEval = {
          depth: 0,
          evalScore: 0,
          mateIn: null,
          bestMoveUci: '',
          pv: [],
        };

        const timeout = window.setTimeout(() => {
          this.send('stop');
        }, maxTimeMs);

        const onLine: Listener = (line) => {
          if (jobId !== this.activeJobId && !line.startsWith('bestmove')) {
            return;
          }

          if (line.startsWith('info ')) {
            const parsed = parseUciInfoLine(line, sideToMove);
            if (parsed && parsed.depth >= latestEval.depth) {
              latestEval = parsed;
              if (jobId === this.activeJobId) {
                onProgress?.(parsed);
              }
            }
          } else if (line.startsWith('bestmove')) {
            window.clearTimeout(timeout);
            this.listeners.delete(onLine);
            const parts = line.trim().split(/\s+/);
            const best = parts[1] && parts[1] !== '(none)' ? parts[1] : latestEval.bestMoveUci;
            const finalEval: EngineEval = {
              ...latestEval,
              bestMoveUci: best || latestEval.bestMoveUci,
            };
            if (jobId === this.activeJobId) {
              resolve(finalEval);
            } else {
              resolve(null);
            }
          }
        };

        this.listeners.add(onLine);
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth} movetime ${maxTimeMs}`);
      });
    };

    const chained = this.queue.then(run, run);
    this.queue = chained.catch(() => undefined);
    return chained;
  }

  public terminate(): void {
    this.activeJobId++;
    this.listeners.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
      this.initPromise = null;
    }
  }
}

export const sharedStockfish = new StockfishEngine();
