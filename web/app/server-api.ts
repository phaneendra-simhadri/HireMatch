/** Where the Express API lives. Read at run time, so one build works in every environment. */
export const API_URL = process.env.API_URL ?? 'http://localhost:4000';

export async function fromApi<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}/api${path}`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`);
  return response.json();
}
