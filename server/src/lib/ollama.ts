import { z } from 'zod';

export function normalizeEndpoint(value: string): string {
  let endpoint: URL;
  try { endpoint = new URL(value); }
  catch { throw new Error('Enter a valid Ollama HTTP or HTTPS endpoint.'); }
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password ||
      endpoint.search || endpoint.hash || endpoint.pathname !== '/' ||
      /^(169\.254\.|0\.|\[?fe80:|\[?::ffff:169\.254\.)/i.test(endpoint.hostname) ||
      endpoint.hostname === 'metadata.google.internal') {
    throw new Error('Use an Ollama server origin without credentials, paths, or query parameters.');
  }
  return endpoint.origin;
}

export async function ollamaRequest(
  endpoint: string,
  path: '/api/tags' | '/api/ps' | '/api/chat' | '/api/show',
  body?: unknown,
  requestOptions?: { timeoutMs?: number },
) {
  const origin = normalizeEndpoint(endpoint);
  const hostname = new URL(origin).hostname;
  if (hostname === 'ollama.com' || hostname.endsWith('.ollama.com')) {
    throw new Error('Ollama cloud endpoints are disabled. Use your local or self-hosted Ollama server.');
  }
  let response: Response;
  try {
    response = await fetch(`${origin}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(requestOptions?.timeoutMs ?? (path === '/api/chat' ? 300_000 : 10_000)),
      redirect: 'error',
    });
  } catch (error) {
    if ((error as Error).name === 'TimeoutError') {
      throw new Error('Ollama request timed out. Check connectivity, choose a smaller/faster model, or shorten the prompt.');
    }
    throw new Error(`Ollama request failed. Check that the backend server can reach the configured endpoint and that the Ollama server is running. ${(error as Error).message || ''}`.trim());
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Ollama returned HTTP ${response.status}. Check the endpoint and installed model.`);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Ollama returned an empty response.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4_000_000) {
      await reader.cancel();
      throw new Error('Ollama response exceeded the size limit.');
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function discoverModels(endpoint: string) {
  const installed = await ollamaRequest(endpoint, '/api/tags');
  if (!Array.isArray(installed.models)) throw new Error('The endpoint did not return an Ollama model list.');
  const running = await ollamaRequest(endpoint, '/api/ps').catch(error => {
    console.warn('[ai] could not read loaded Ollama models:', error);
    return null;
  });
  const loaded = new Set((running?.models || []).map((model: { name: string }) => model.name));
  return installed.models
    .filter((model: { name?: string }) => typeof model.name === 'string' && model.name.length > 0)
    .map((model: { name: string; size?: number; remote_host?: string; remote_model?: string }) => ({
      name: model.name, size: model.size, running: running ? loaded.has(model.name) : null,
      cloud: Boolean(model.remote_host || model.remote_model || /(?:[:\-])cloud(?:$|[-:])/i.test(model.name)),
    }));
}

const modelInfoSchema = z.object({
  capabilities: z.array(z.string()),
  model_info: z.record(z.unknown()).default({}),
  details: z.object({ parameter_size: z.string().optional() }).optional(),
  thinking: z.object({ values: z.array(z.union([z.boolean(), z.string()])) }).optional(),
  remote_host: z.string().optional(),
  remote_model: z.string().optional(),
});

type LocalModelInfo = { contextLength: number | null; parameterSize: string | null; thinkingValues: Array<boolean | string> };
const modelInfoCache = new Map<string, { expiresAt: number; info: LocalModelInfo }>();

export async function inspectLocalChatModel(endpoint: string, model: string, reuseRecent = false): Promise<LocalModelInfo> {
  const cacheKey = JSON.stringify([normalizeEndpoint(endpoint), model]);
  const cached = modelInfoCache.get(cacheKey);
  if (reuseRecent && cached && cached.expiresAt > Date.now()) return cached.info;
  const parsed = modelInfoSchema.safeParse(await ollamaRequest(endpoint, '/api/show', { model }));
  if (!parsed.success) throw new Error('Ollama did not return model capabilities. Update Ollama and select an installed chat model.');
  const info = parsed.data;
  if (info.remote_host || info.remote_model || /(?:[:\-])cloud(?:$|[-:])/i.test(model)) {
    throw new Error('Ollama cloud models are disabled. Select a model with weights installed on your own server.');
  }
  if (!info.capabilities.includes('completion')) throw new Error('Ollama model cannot answer chat requests. Select a chat model, not an embedding model.');
  const contextLengths = Object.entries(info.model_info)
    .filter(([key, value]) => key.endsWith('.context_length') && typeof value === 'number' && value > 0)
    .map(([, value]) => Number(value));
  const result = {
    contextLength: contextLengths.length ? Math.min(...contextLengths) : null,
    parameterSize: info.details?.parameter_size || null,
    thinkingValues: info.thinking?.values || [],
  };
  if (reuseRecent) {
    for (const [key, entry] of modelInfoCache) if (entry.expiresAt <= Date.now()) modelInfoCache.delete(key);
    const oldestKey = modelInfoCache.keys().next().value;
    if (modelInfoCache.size >= 16 && oldestKey) modelInfoCache.delete(oldestKey);
    modelInfoCache.set(cacheKey, { expiresAt: Date.now() + 60_000, info: result });
  }
  return result;
}

export function getThinkingOption(values: Array<boolean | string>, reasoning: 'automatic' | 'low' | 'medium' | 'high') {
  if (reasoning === 'automatic') return undefined;
  if (values.includes(reasoning)) return reasoning;
  if (values.includes(true)) return reasoning === 'low' && values.includes(false) ? false : true;
  return undefined;
}
