const MODEL = 'gemini-embedding-001';

export async function generateEmbeddingVector(text: string, options: { apiKey?: string; fetch?: typeof fetch } = {}): Promise<number[]> {
  const apiKey = options.apiKey ?? process.env.GOOGLE_GENAI_API_KEY ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  if (!apiKey) throw new Error('Embedding provider is not configured.');
  const response = await (options.fetch ?? fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({ model: `models/${MODEL}`, content: { parts: [{ text }] } }),
  });
  if (!response.ok) throw new Error(`Embedding provider HTTP ${response.status}`);
  const data = await response.json();
  const values = data?.embedding?.values;
  if (!Array.isArray(values) || values.length < 768 || values.length > 3072 || !values.every(value => typeof value === 'number' && Number.isFinite(value))) {
    throw new Error('Embedding provider returned an invalid vector.');
  }
  // Preserve the model and the first 768 dimensions used by existing activity vectors.
  return values.slice(0, 768);
}
