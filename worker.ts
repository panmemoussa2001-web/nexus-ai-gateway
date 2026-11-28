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
    if (url.pathname.startsWith('/api/')) {
      return handleEdgeApiRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
