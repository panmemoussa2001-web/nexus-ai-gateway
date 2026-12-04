import { handleEdgeApiRequest, type EdgeEnv } from './shared/edgeHandler';

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv extends EdgeEnv {
  ASSETS: AssetsFetcher;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleEdgeApiRequest(request, env);
    }
    if (!env.ASSETS) {
      return new Response(
        JSON.stringify({
          error: 'Binding ASSETS manquant dans la configuration Worker.',
          code: 'ASSETS_NOT_BOUND',
        }),
        { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }
    return env.ASSETS.fetch(request);
  },
};
