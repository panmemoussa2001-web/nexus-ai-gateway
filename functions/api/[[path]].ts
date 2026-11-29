import { handleEdgeApiRequest, type EdgeEnv } from '../../shared/edgeHandler';

interface PagesContext {
  request: Request;
  env: EdgeEnv;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  return handleEdgeApiRequest(context.request, context.env);
}
