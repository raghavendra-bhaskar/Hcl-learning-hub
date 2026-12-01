export function getQuestQuestions(quest) {
  const questions = Array.isArray(quest?.quizQuestions) && quest.quizQuestions.length
    ? quest.quizQuestions
    : quest?.correct ? [quest] : [];
  return questions.map(question => ({ ...question, xp: Number(question.xp) || 10 }));
}

export function getQuestResources(quest, module) {
  const raw = Array.isArray(quest?.learnResources) && quest.learnResources.length
    ? quest.learnResources : module?.resources || [];
  const seen = new Set();
  return raw.map((resource, index) => {
    if (typeof resource === 'string') resource = { label: resource, url: resource, type: 'link' };
    if (!resource || typeof resource !== 'object') return null;
    return {
      ...resource,
      id: resource.id || `resource-${index}`,
      label: String(resource.label ?? resource.title ?? `Resource ${index + 1}`),
      url: String(resource.url ?? ''),
      type: resource.type || 'link',
    };
  }).filter(resource => {
    if (!resource || resource.isPlaceholder || (!resource.label && !resource.url)) return false;
    const identity = (resource.url || `${resource.type}:${resource.label}`).replace(/\s+/g, ' ').trim().toLowerCase();
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

export const getResourceKey = (questId, resource) => `${questId}:resource:${resource.id}`;

// Module fallback resources belong to the first quest that needs them, in either mode.
export function getCourseResourceMap(course, quests) {
  const modules = Object.fromEntries((course?.weeks || []).flatMap(week =>
    (week.modules || []).map(module => [module.id, module])));
  const usedModules = new Set();
  return Object.fromEntries(quests.map(quest => {
    const inline = Array.isArray(quest.learnResources) && quest.learnResources.length > 0;
    const module = !inline && !usedModules.has(quest.moduleId) ? modules[quest.moduleId] : null;
    if (module) usedModules.add(quest.moduleId);
    return [quest.id, getQuestResources(quest, module)];
  }));
}

export function getCorrectQuestionIndices(quest, progressMap = {}) {
  const questions = getQuestQuestions(quest);
  const progress = progressMap[quest.id];
  if (Number(progress?.score) >= questions.length) return questions.map((_, index) => index);
  const indices = new Set(progress?.correctAnswers || []);
  questions.forEach((_, index) => {
    if (Number(progressMap[`${quest.id}:question-${index + 1}`]?.score) >= 1) indices.add(index);
  });
  return [...indices].filter(index => Number.isInteger(index) && index >= 0 && index < questions.length);
}

export function getQuestQuizProgress(quest, progressMap = {}) {
  const total = getQuestQuestions(quest).length;
  const correct = Math.min(total, Math.max(
    Number(progressMap[quest.id]?.score) || 0,
    getCorrectQuestionIndices(quest, progressMap).length,
  ));
  return { total, correct, complete: total === 0 || correct === total };
}

export function getCourseProgress(course, quests, progressMap = {}, resourcesByQuest = getCourseResourceMap(course, quests)) {
  let totalResources = 0;
  let completedResources = 0;
  let totalQuestions = 0;
  let correctQuestions = 0;
  let completedQuests = 0;
  quests.forEach(quest => {
    const resources = resourcesByQuest[quest.id];
    const saved = new Set(progressMap[quest.id]?.completedResources || []);
    const done = resources.filter(resource => saved.has(getResourceKey(quest.id, resource))).length;
    const quiz = getQuestQuizProgress(quest, progressMap);
    totalResources += resources.length;
    completedResources += done;
    totalQuestions += quiz.total;
    correctQuestions += quiz.correct;
    if (done === resources.length && quiz.complete) completedQuests += 1;
  });
  const total = totalResources + totalQuestions;
  const completed = completedResources + correctQuestions;
  // Rounding must not present an unfinished course as 100%.
  const percentage = total === 0 ? 0 : completed === total ? 100
    : Math.min(99, Math.max(completed > 0 ? 1 : 0, Math.round(completed / total * 100)));
  return { total, completed, percentage, totalResources, completedResources, totalQuestions, correctQuestions, completedQuests };
}

export function mergeQuestProgress(previous = {}, incoming = {}) {
  const correctAnswers = [...new Set([...(previous.correctAnswers || []), ...(incoming.correctAnswers || [])])].sort((a, b) => a - b);
  return {
    ...previous,
    ...incoming,
    score: Math.max(Number(previous.score) || 0, Number(incoming.score) || 0, correctAnswers.length),
    xpEarned: Math.max(Number(previous.xpEarned) || 0, Number(incoming.xpEarned) || 0),
    correctAnswers,
    completedResources: [...new Set([...(previous.completedResources || []), ...(incoming.completedResources || [])])].sort(),
    completedAt: Math.max(Number(previous.completedAt) || 0, Number(incoming.completedAt) || 0),
  };
}

export function completeQuestionProgress(quest, progressMap, questionIndex) {
  const questions = getQuestQuestions(quest);
  if (!questions[questionIndex]) throw new Error('Cannot complete a question outside the quest quiz');
  const indices = getCorrectQuestionIndices(quest, progressMap);
  if (indices.includes(questionIndex)) return null;
  indices.push(questionIndex);
  const earned = indices.reduce((total, index) => total + questions[index].xp, 0);
  const legacyXP = questions.reduce((total, _, index) => total + (progressMap[`${quest.id}:question-${index + 1}`]?.xpEarned || 0), 0);
  return mergeQuestProgress(progressMap[quest.id], {
    correctAnswers: indices, score: indices.length, xpEarned: Math.max(0, earned - legacyXP),
    totalQuestions: questions.length, title: quest.title, completedAt: Date.now(),
  });
}

export function migrateSessionLearningProgress(storage, owner) {
  const progress = {};
  for (const key of Object.keys(storage)) {
    const match = key.match(/^course-session-progress:(.+):(learn|practice)$/);
    if (!match) continue;
    const saved = JSON.parse(storage.getItem(key) || '{}');
    for (const stepKey of saved.completedStepKeys || []) {
      if (typeof stepKey !== 'string' || !stepKey.includes(':resource:')) continue;
      const questId = stepKey.split(':resource:')[0];
      progress[match[1]] ||= {};
      progress[match[1]][questId] = mergeQuestProgress(progress[match[1]][questId], {
        completedResources: [stepKey], completedAt: Date.now(), totalQuestions: 1,
      });
    }
    storage.setItem(`${key}:${owner}`, JSON.stringify(saved));
  }
  return progress;
}
