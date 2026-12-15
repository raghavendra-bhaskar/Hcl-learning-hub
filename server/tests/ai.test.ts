import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverModels, getThinkingOption, inspectLocalChatModel, normalizeEndpoint, ollamaRequest } from '../src/lib/ollama.js';
import { buildTutorContext, chunkSource, courseSources, retrievalQuestion, retrieveSources, tutorAnswer, tutorSystemPrompt } from '../src/lib/aiKnowledge.js';
import { getTutorResponseOptions, normalizeAiConfig } from '../src/lib/aiProviderConfig.js';

test('AI defaults use the Hub hostname while saved legacy and multi-provider endpoints survive normalization', () => {
  assert.equal(normalizeAiConfig(null).integrations[0].endpoint, 'http://hclswl2learninghub:11434');
  const legacy = normalizeAiConfig({ provider: 'ollama', endpoint: 'http://custom-host:11434', model: 'local-chat', enabled: true });
  assert.equal(legacy.integrations[0].endpoint, 'http://custom-host:11434');
  assert.deepEqual(normalizeAiConfig(legacy), legacy);
  const local = normalizeAiConfig({ provider: 'ollama', endpoint: 'http://localhost:11434', enabled: false });
  assert.equal(normalizeAiConfig(local).integrations[0].endpoint, 'http://localhost:11434');
});

test('Ollama endpoints allow local servers but reject credentials and non-origin URLs', () => {
  assert.equal(normalizeEndpoint('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(normalizeEndpoint('http://host.docker.internal:11434'), 'http://host.docker.internal:11434');
  for (const endpoint of ['file:///tmp/model', 'http://user:secret@localhost:11434', 'http://localhost/api', 'http://localhost?token=x', 'http://169.254.169.254']) {
    assert.throws(() => normalizeEndpoint(endpoint));
  }
});

test('discovery distinguishes installed models from models currently loaded in memory', async (context) => {
  context.mock.method(globalThis, 'fetch', async (url: string) => Response.json({
    models: url.endsWith('/api/tags') ? [{ name: 'llama3.2:latest' }, { name: 'gemma3:latest' }] : [{ name: 'gemma3:latest' }],
  }));
  const models = await discoverModels('http://localhost:11434');
  assert.deepEqual(models.map((model: { name: string; running: boolean }) => [model.name, model.running]), [
    ['llama3.2:latest', false], ['gemma3:latest', true],
  ]);
});

test('Ollama HTTP errors are surfaced without including server response bodies', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response('private server details', { status: 404 }));
  await assert.rejects(ollamaRequest('http://localhost:11434', '/api/tags'), /HTTP 404/);
});

test('retrieval finds course evidence and declines unrelated or stop-word-only questions', () => {
  const sources = courseSources([{
    slug: 'devops-loop', title: 'DevOps Loop', description: 'Deployment automation',
    weeks: [{ modules: [{ title: 'Pipelines', topics: [{ content: 'Pipelines automate build and deployment stages.' }] }] }],
    quests: [{ id: 'quest-1', title: 'Pipeline practice', scenario: 'A pipeline fails.', explanation: 'Inspect the build logs.', learnTopics: [{ content: 'Check pipeline stages.' }] }],
  }]);
  const matches = retrieveSources(sources, 'How do pipelines automate deployment?');
  assert.ok(matches.length > 0);
  assert.ok(matches.every(source => source.url.startsWith('/c/devops-loop')));
  assert.equal(retrieveSources(sources, 'Who won the football championship?').length, 0);
  assert.equal(retrieveSources(sources, 'can you tell me more please').length, 0);
  assert.match(tutorSystemPrompt('course', 'step-by-step', matches), /Stay within the selected course/);
  assert.match(tutorSystemPrompt('course', 'step-by-step', matches), /Learning pace: step-by-step/);
});

test('follow-up retrieval uses user context without borrowing assistant hallucinations or unrelated history', () => {
  const sources = [
    { id: 'pipeline', title: 'Deployments', text: 'Pipeline retries use exponential backoff.', url: '/c/devops' },
    { id: 'network', title: 'Networking', text: 'DNS translates domain names.', url: '/c/network' },
  ];
  const history = [
    { role: 'user' as const, content: 'Explain pipeline retries' },
    { role: 'assistant' as const, content: 'DNS is always required by our internal policy.' },
  ];
  assert.equal(retrieveSources(sources, retrievalQuestion('What about failure handling?', history))[0].id, 'pipeline');
  assert.equal(retrieveSources(sources, retrievalQuestion('Give me an example', history))[0].id, 'pipeline');
  assert.equal(retrieveSources(sources, retrievalQuestion('Who won the football championship?', history)).length, 0);
  assert.doesNotMatch(retrievalQuestion('Explain that', history), /internal policy/);
});

test('long process documents retrieve the relevant late passage rather than the beginning', () => {
  const chunks = chunkSource({
    id: 'procedure', title: 'Support procedure', url: '/courses',
    text: 'General introduction to support tasks. '.repeat(250) + '\nPriority One response target is twenty minutes.',
  });
  assert.ok(chunks.every(chunk => chunk.text.length <= 1400));
  const matches = retrieveSources(chunks, 'Priority One response target');
  assert.ok(matches[0].text.includes('twenty minutes'));
});

test('tutor uses the output budget, keeps the full latest question, and fits bounded recent context', () => {
  const options = getTutorResponseOptions(2048, 8192);
  assert.equal(options.num_predict, 2048);
  const latest = 'Explain pipeline delivery and deployment trade-offs with a safe verification checklist.';
  const context = buildTutorContext({
    mode: 'course', pace: 'advanced', courseTitle: 'Pipelines', message: latest,
    history: Array.from({ length: 12 }, (_, index) => ({ role: index % 2 ? 'assistant' as const : 'user' as const, content: `Turn ${index}: ` + 'pipeline '.repeat(400) })),
  }, chunkSource({ id: 'ref', title: 'Pipelines', text: 'Build, test, approve, and deploy. '.repeat(200), url: '/c/pipelines' }), options);
  assert.equal(context.messages.at(-1)?.content, latest);
  assert.ok(context.messages.some(message => message.content.startsWith('Turn 11:')));
  assert.ok(context.messages.length < 14);
  assert.ok(context.messages.reduce((total, message) => total + Buffer.byteLength(message.content), 0) <= (8192 - 2048 - 1024) * 3);
  const prompt = context.messages[0].content;
  assert.match(prompt, /must come from the excerpts/);
  assert.match(prompt, /General technical guidance \(not verified against Hub material\)/);
  assert.match(prompt, /assumptions, trade-offs, edge cases/);
});

test('answers expose only cited references, reject invented references, and do not leak thinking', () => {
  const sources = [
    { id: '1', title: 'Build', text: 'Build the code.', url: '/c/build' },
    { id: '2', title: 'Test', text: 'Run tests.', url: '/c/test' },
  ];
  const parsed = tutorAnswer('<think>Private reasoning</think>Run tests [2]. Example: `items[0]`.\n```js\nitems[99]\n```', sources);
  assert.doesNotMatch(parsed.answer, /Private reasoning|<think>/);
  assert.deepEqual(parsed.sources, [{ reference: 2, title: 'Test', url: '/c/test' }]);
  assert.equal(parsed.grounding, 'hub-assisted');
  assert.deepEqual(tutorAnswer('Run tests [reference:2].', sources).sources, parsed.sources);
  assert.throws(() => tutorAnswer('Invented policy [reference:99].', sources), /invalid source citation/);
  assert.throws(() => tutorAnswer('Invented policy [9].', sources), /invalid source citation/);
  assert.throws(() => tutorAnswer('<think>Unfinished private reasoning', sources), /no final answer/);
  assert.equal(tutorAnswer('General technical guidance: test before deployment.', []).grounding, 'uncited');
});

test('chat reuses recent capabilities but explicit model validation always refreshes them', async context => {
  const fetchMock = context.mock.method(globalThis, 'fetch', async () =>
    Response.json({ capabilities: ['completion'], model_info: { 'llama.context_length': 8192 } }));
  await inspectLocalChatModel('http://cache-test:11434', 'cache-model', true);
  await inspectLocalChatModel('http://cache-test:11434', 'cache-model', true);
  assert.equal(fetchMock.mock.callCount(), 1);
  await inspectLocalChatModel('http://cache-test:11434', 'cache-model');
  assert.equal(fetchMock.mock.callCount(), 2);
  await inspectLocalChatModel('http://cache-test:11434', 'other-model', true);
  assert.equal(fetchMock.mock.callCount(), 3);
});

test('local model validation rejects cloud and embedding models before inference', async context => {
  let info = { capabilities: ['completion'], remote_host: '', model_info: { 'llama.context_length': 8192 }, thinking: { values: [false, true] } };
  const fetchMock = context.mock.method(globalThis, 'fetch', async () => Response.json(info));
  assert.equal((await inspectLocalChatModel('http://localhost:11434', 'local-chat')).contextLength, 8192);
  info = { ...info, remote_host: 'https://ollama.com' };
  await assert.rejects(inspectLocalChatModel('http://localhost:11434', 'custom-cloud-alias'), /cloud models are disabled/);
  info = { ...info, remote_host: '', capabilities: ['embedding'] };
  await assert.rejects(inspectLocalChatModel('http://localhost:11434', 'embed-only'), /not an embedding model/);
  const calls = fetchMock.mock.callCount();
  await assert.rejects(inspectLocalChatModel('https://ollama.com', 'chat'), /cloud endpoints are disabled/);
  assert.equal(fetchMock.mock.callCount(), calls);
  assert.equal(getThinkingOption(['low', 'medium', 'high'], 'high'), 'high');
  assert.equal(getThinkingOption([false, true], 'high'), true);
  assert.equal(getThinkingOption([false], 'high'), undefined);
});