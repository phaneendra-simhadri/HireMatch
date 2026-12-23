import { API_URL } from '../../server-api';

/** Passes browser requests on to the Express API, so the browser only ever talks to one address. */
async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.map(encodeURIComponent).join('/');
  try {
    const response = await fetch(`${API_URL}/api/${path}${new URL(request.url).search}`, {
      method: request.method,
      headers: { 'content-type': request.headers.get('content-type') ?? 'application/json' },
      body: request.method === 'POST' ? await request.text() : undefined,
      cache: 'no-store',
    });
    return new Response(response.body, { status: response.status, headers: { 'content-type': 'application/json' } });
  } catch {
    return Response.json({ error: 'The matching service is not reachable.' }, { status: 502 });
  }
}

export { forward as GET, forward as POST };
