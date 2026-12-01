import assert from 'node:assert/strict';
import test from 'node:test';
import { getPlatformCourseQuests } from '../src/seed/platformCourseQuests.js';
import { DEFAULT_QUEST_VIDEO_URL } from '../src/lib/questResourceDefaults.js';

test('DevOps Loop Fundamentals is seeded as one quest with three questions', async () => {
  const questsByCourse = await getPlatformCourseQuests();
  const fundamentals = questsByCourse['devops-loop'].find(quest => quest.title === 'DevOps Loop Fundamentals');

  assert.ok(fundamentals);
  assert.equal(fundamentals.pathId, 'loop-setup');
  assert.equal(fundamentals.quizQuestions.length, 3);
  assert.equal(questsByCourse['devops-loop'].filter(quest => quest.title.startsWith('DevOps Loop Fundamentals — Q')).length, 0);
  assert.equal(fundamentals.xp, fundamentals.quizQuestions.reduce((total, question) => total + question.xp, 0));
  assert.ok(fundamentals.learnResources.every(resource => !('stepIndex' in resource)));
});

test('DevOps Loop quests retain their learning path assignments', async () => {
  const questsByCourse = await getPlatformCourseQuests();
  const pathIds = [...new Set(questsByCourse['devops-loop'].map(quest => quest.pathId))].sort();

  assert.deepEqual(pathIds, [
    'devops-build',
    'devops-control',
    'devops-deploy-test-measure',
    'devops-plan',
    'loop-setup',
  ]);
});

test('new platform quests use one replaceable video instead of legacy search-result resources', async () => {
  const questsByCourse = await getPlatformCourseQuests();
  for (const quests of Object.values(questsByCourse)) {
    for (const quest of quests) {
      assert.ok(quest.learnResources.length > 0, `Missing default resource: ${quest.title}`);
      assert.equal(quest.learnResources.filter(resource => resource.url === DEFAULT_QUEST_VIDEO_URL).length, 1, quest.title);
      assert.ok(quest.learnResources.every(resource => !resource.url.includes('youtube.com/results?search_query=')), quest.title);
    }
  }
});
