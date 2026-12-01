import test from 'node:test';
import assert from 'node:assert/strict';
import { completeQuestionProgress, getCourseProgress, getCourseResourceMap, getQuestQuizProgress, mergeQuestProgress, migrateSessionLearningProgress } from '../../src/lib/courseProgress.js';

const course = { weeks: [{ modules: [{ id: 'm1', resources: [{ id: 'fallback', url: '/module.pdf' }] }] }] };
const quest = {
  id: 'q1', moduleId: 'm1',
  learnResources: [{ id: 'video', url: '/video.mp4' }, { id: 'guide', url: '/guide.pdf' }, { id: 'duplicate', url: '/guide.pdf' }, { id: 'placeholder', isPlaceholder: true }],
  quizQuestions: [{ correct: 'A' }, { correct: 'B' }, { correct: 'C' }],
};

test('resource learning and partial quizzes share one denominator and gate 100%', () => {
  const resources = ['q1:resource:video', 'q1:resource:guide'];
  const progress = { q1: { completedResources: [resources[0]], score: 0 } };
  assert.equal(getCourseProgress(course, [quest], progress).percentage, 20);
  assert.equal(getCourseProgress(course, [quest], { q1: { completedResources: resources, score: 0 } }).percentage, 40);
  assert.equal(getCourseProgress(course, [quest], { q1: { score: 3 } }).percentage, 60);
  const partial = { q1: { completedResources: resources, score: 1, correctAnswers: [0] }, 'q1:question-2': { score: 1 } };
  assert.equal(getCourseProgress(course, [quest], partial).percentage, 80);
  assert.equal(getQuestQuizProgress(quest, partial).complete, false);
  const complete = { ...partial, 'q1:question-3': { score: 1 } };
  assert.equal(getCourseProgress(course, [quest], complete).percentage, 100);
  assert.equal(getCourseProgress(course, [quest], complete).completedQuests, 1);
});

test('module fallbacks, placeholder filtering and empty courses use the same outline', () => {
  const quests = [quest, { id: 'q2', moduleId: 'm1', correct: 'A' }, { id: 'q3', moduleId: 'm1', correct: 'A' }];
  const resources = getCourseResourceMap(course, quests);
  assert.deepEqual(Object.values(resources).map(items => items.length), [2, 1, 0]);
  assert.equal(resources.q2[0].id, 'fallback');
  assert.equal(getCourseProgress(course, [], {}).percentage, 0);
});

test('saved resource and quiz progress is an idempotent union, not double counted or downgraded', () => {
  const previous = { score: 1, xpEarned: 50, completedAt: 20, correctAnswers: [0], completedResources: ['q1:resource:video'] };
  const incoming = { score: 1, xpEarned: 50, completedAt: 10, correctAnswers: [1], completedResources: ['q1:resource:guide'] };
  const merged = mergeQuestProgress(previous, incoming);
  assert.equal(merged.score, 2);
  assert.equal(merged.xpEarned, 50);
  assert.equal(merged.completedAt, 20);
  assert.equal(getCourseProgress(course, [quest], { q1: merged }).percentage, 80);
  assert.deepEqual(mergeQuestProgress(merged, incoming), merged);
});

test('rounding never reports 100% while one required quiz question remains', () => {
  const manyQuestions = { id: 'many', quizQuestions: Array.from({ length: 201 }, () => ({ correct: 'A' })) };
  assert.equal(getCourseProgress({}, [manyQuestions], { many: { score: 200 } }).percentage, 99);
  assert.equal(getCourseProgress({}, [manyQuestions], { many: { score: 201 } }).percentage, 100);
});

test('individual and continuous quiz answers accumulate without re-awarding XP or losing resource checks', () => {
  const progress = { q1: { score: 0, xpEarned: 0, completedResources: ['q1:resource:video'] } };
  const first = completeQuestionProgress(quest, progress, 0);
  assert.equal(first.score, 1);
  assert.equal(first.xpEarned, 10);
  assert.deepEqual(first.completedResources, ['q1:resource:video']);
  const next = { q1: first };
  assert.equal(completeQuestionProgress(quest, next, 0), null);
  next.q1 = completeQuestionProgress(quest, next, 1);
  assert.equal(next.q1.score, 2);
  assert.equal(next.q1.xpEarned, 20);
  next.q1 = completeQuestionProgress(quest, next, 2);
  assert.equal(getCourseProgress(course, [quest], next).percentage, 80);
  assert.equal(next.q1.xpEarned, 30);
});

test('legacy question XP is retained on its original rows instead of being awarded twice', () => {
  const previous = { 'q1:question-1': { score: 1, xpEarned: 10 } };
  const next = completeQuestionProgress(quest, previous, 1);
  assert.equal(next.score, 2);
  assert.deepEqual(next.correctAnswers, [0, 1]);
  assert.equal(next.xpEarned, 10);
});

test('legacy session import keeps only resource checks, combines modes, and scopes bookmarks to the account', () => {
  const storage = {
    'course-session-progress:course:learn': JSON.stringify({ completedStepKeys: ['q1:resource:video', 'q1:quiz', 'q1:topic-0'], stepIndex: 2 }),
    'course-session-progress:course:practice': JSON.stringify({ completedStepKeys: ['q1:resource:video', 'q1:resource:guide'] }),
    'course-session-progress:other:learn:other@example.invalid': JSON.stringify({ completedStepKeys: ['other:resource:one'] }),
  };
  Object.defineProperties(storage, {
    getItem: { value: (key: string) => storage[key] ?? null },
    setItem: { value: (key: string, value: string) => { storage[key] = value; } },
  });
  const imported = migrateSessionLearningProgress(storage, 'learner@example.invalid');
  assert.deepEqual(imported.course.q1.completedResources, ['q1:resource:guide', 'q1:resource:video']);
  assert.equal(imported.course.q1.score, 0);
  assert.equal(imported.course.q1.xpEarned, 0);
  assert.equal(imported.other, undefined);
  assert.equal(JSON.parse(storage['course-session-progress:course:learn:learner@example.invalid']).stepIndex, 2);
});
