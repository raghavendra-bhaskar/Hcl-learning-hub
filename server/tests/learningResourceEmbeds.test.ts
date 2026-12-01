import test from 'node:test';
import assert from 'node:assert/strict';
import { getEmbedUrl, resolvePlayableUrl, validateEmbeddableVideoResource, validateQuestResourceChanges } from '../../src/lib/learningResourceEmbeds.js';
import { DEFAULT_QUEST_VIDEO_URL, withDefaultQuestVideo } from '../src/lib/questResourceDefaults.js';

const search = 'https://www.youtube.com/results?search_query=IBM+DevOps+Loop+overview';
const original = [
  { type: 'video', label: 'Overview', url: 'https://drive.google.com/file/d/example/preview' },
  { type: 'youtube', label: 'Legacy search', url: search },
  { type: 'playlist', label: 'Legacy search 2', url: search },
];
const loaded = original.map((resource, _originalIndex) => ({ ...resource, _originalIndex }));

test('saving unrelated quest edits preserves existing search-result links', () => {
  const edited = loaded.map(resource => ({ ...resource }));
  edited[1].label = 'Renamed lesson';
  assert.deepEqual(validateQuestResourceChanges(edited, original), { valid: true, message: '' });
  assert.equal(edited[1].url, search);
  assert.equal(validateQuestResourceChanges([...edited].reverse(), original).valid, true);
});

test('new and modified search-result video URLs are rejected', () => {
  const added = [...loaded, { type: 'youtube', label: 'New search', url: search }];
  assert.match(validateQuestResourceChanges(added, original).message, /New search: YouTube search-result URLs are not allowed/);
  const replaced = loaded.map(resource => ({ ...resource }));
  replaced[1].url = 'https://www.youtube.com/results?search_query=other';
  assert.equal(validateQuestResourceChanges(replaced, original).valid, false);
  replaced[1].type = 'link';
  assert.equal(validateQuestResourceChanges(replaced, original).valid, true);
});

test('a legacy invalid URL cannot be duplicated by changing another resource', () => {
  const duplicated = loaded.map(resource => ({ ...resource }));
  duplicated[0].type = 'youtube';
  duplicated[0].url = search;
  assert.equal(validateQuestResourceChanges(duplicated, original).valid, false);
  const replacedAndAdded = [loaded[0], { ...loaded[1], url: 'https://www.youtube.com/watch?v=dIfBc2nbq3Y' }, { type: 'youtube', label: 'New search', url: search }];
  assert.equal(validateQuestResourceChanges(replacedAndAdded, original).valid, false);
});

test('playback uses the edited Drive URL, never a hard-coded video associated with its label', () => {
  const edited = { type: 'video', label: 'DevOps Loop Overview', url: 'https://drive.google.com/file/d/111snDr-ydQbnhOfurwK_hSwoslzl5xjl/view?usp=sharing' };
  assert.equal(resolvePlayableUrl(edited), edited.url);
  assert.equal(getEmbedUrl(edited), 'https://drive.google.com/file/d/111snDr-ydQbnhOfurwK_hSwoslzl5xjl/preview');
  assert.equal(validateEmbeddableVideoResource(edited).valid, true);
  assert.equal(resolvePlayableUrl({ type: 'link', label: 'TeamSpace Setup', url: search }), search);
});

test('new quests and legacy search links receive one replaceable default while custom links remain', () => {
  const defaultResource = withDefaultQuestVideo([]);
  assert.equal(defaultResource.length, 1);
  assert.equal(defaultResource[0].url, DEFAULT_QUEST_VIDEO_URL);
  assert.equal(getEmbedUrl(defaultResource[0]), 'https://drive.google.com/file/d/1SQQvrj2hn46poviNmip_jrh-Aza3EFMi/preview');
  const custom = { type: 'video', label: 'DevOps Loop Overview', url: 'https://drive.google.com/file/d/111snDr-ydQbnhOfurwK_hSwoslzl5xjl/view?usp=sharing', order: 0 };
  const original = [custom, { type: 'youtube', label: 'Old search', url: search, order: 1 }, { type: 'playlist', label: 'Another search', url: search, order: 2 }];
  const replaced = withDefaultQuestVideo(original);
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].url, custom.url);
  assert.equal(replaced[1].url, DEFAULT_QUEST_VIDEO_URL);
  assert.equal(replaced[1].type, 'video');
  assert.equal(withDefaultQuestVideo([custom])[0].url, custom.url);
});
