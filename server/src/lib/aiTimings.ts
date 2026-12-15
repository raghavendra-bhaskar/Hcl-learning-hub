import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const timingsFile = fileURLToPath(new URL('../../../data/ai-query-timings.jsonl', import.meta.url));

export interface AiQueryTiming {
  timestamp: string;
  mode: 'course' | 'help';
  courseSlug?: string;
  status: number;
  responseMs: number;
  model?: string;
  loadMs?: number;
  promptMs?: number;
  generationMs?: number;
  outputTokens?: number;
}

export async function recordAiQueryTiming(timing: AiQueryTiming) {
  try {
    await fs.mkdir(dirname(timingsFile), { recursive: true });
    await fs.appendFile(timingsFile, JSON.stringify(timing) + '\n', { mode: 0o600 });
  } catch (error) {
    console.error('[ai] Could not persist query timing:', error);
  }
  console.info('[ai] query timing:', JSON.stringify(timing));
}
