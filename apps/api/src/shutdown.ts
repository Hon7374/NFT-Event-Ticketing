import type { Server } from 'node:http';

type ShutdownResources = {
  begin(): void;
  stopIndexer(): Promise<void>;
  disconnect(): Promise<void>;
  destroy(): void;
  timeoutMs: number;
  forceExit(): void;
};

export function createShutdown(server: Server, resources: ShutdownResources) {
  let pending: Promise<boolean> | undefined;
  async function drain() {
    resources.begin();
    let phase = 'http';
    let ok = true;
    const timeout = setTimeout(() => {
      console.error('Shutdown deadline exceeded during', phase);
      server.closeAllConnections();
      resources.forceExit();
    }, resources.timeoutMs);
    // Connections busy at close() can become idle afterwards (HTTP keep-alive).
    const reapIdle = setInterval(() => server.closeIdleConnections(), Math.min(100, resources.timeoutMs));
    try {
      console.info('Shutdown started');
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
    } catch { ok = false; }
    try { phase = 'indexer'; await resources.stopIndexer(); } catch { ok = false; }
    try { phase = 'database'; await resources.disconnect(); } catch { ok = false; }
    try { phase = 'rpc'; resources.destroy(); } catch { ok = false; }
    clearInterval(reapIdle);
    clearTimeout(timeout);
    console.info('Shutdown completed', ok ? 'cleanly' : 'with errors');
    return ok;
  }
  return () => pending ??= drain();
}
