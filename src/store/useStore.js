import { useState, useEffect, useCallback, useRef } from 'react';
import { getLevelInfo } from '../data/index.js';
import { getLevelInfo as getCourseLevelInfo, getNextLevel as getCourseNextLevel } from '../lib/courseLevels.js';
import { completeQuestionProgress, getQuestQuestions, mergeQuestProgress, migrateSessionLearningProgress } from '../lib/courseProgress.js';
import { DEVOPS_QUESTS } from '../data/devopsIndex.js';

const STORAGE_KEY = 'ai-quest-progress';
const PROGRESS_FIELDS = ['completedQuests', 'devopsCompletedQuests', 'courseCompletedQuests', 'totalXP', 'devopsTotalXP', 'earnedBadges'];
const LEGACY_DEVOPS_QUEST_IDS = new Set(DEVOPS_QUESTS.map(quest => quest.id));

const defaultState = {
  playerName: '',
  avatar: null,
  tutorialShown: false,
  theme: 'dark',
  totalXP: 0,
  completedQuests: {},
  earnedBadges: [],
  devopsCompletedQuests: {},
  courseCompletedQuests: {},
  progressOwner: '',
  devopsTotalXP: 0,
  dbCourses: [],        // not persisted — loaded fresh each session
  teamMembers: [
    { id: 1, name: 'Rajesh A',   xp: 1250, badges: 5, avatarConfig: { presetId: 'engineer',  skinTone: '#ECC898', badgeColorId: 'cyan',    accessoryId: 'headset'    } },
    { id: 2, name: 'Avinash Srinivasamurthy ',   xp: 975,  badges: 4, avatarConfig: { presetId: 'scientist', skinTone: '#D4A373', badgeColorId: 'violet',  accessoryId: 'glasses'    } },
    { id: 3, name: 'RameshKannan Perumal',  xp: 850,  badges: 3, avatarConfig: { presetId: 'wizard',    skinTone: '#A0694A', badgeColorId: 'emerald', accessoryId: 'graduation' } },
    { id: 4, name: 'Deepak  Shintre', xp: 720,  badges: 3, avatarConfig: { presetId: 'superhero', skinTone: '#7D4B35', badgeColorId: 'pink',    accessoryId: 'none'       } },
    { id: 5, name: 'Raghavendra Bhaskar',  xp: 580,  badges: 2, avatarConfig: { presetId: 'detective', skinTone: '#FFDBB4', badgeColorId: 'amber',   accessoryId: 'cap'        } },
  ],
};

const loadState = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return { ...defaultState, ...JSON.parse(saved) };
  } catch {}
  return defaultState;
};

const saveState = (state) => {
  try {
    const { teamMembers, dbCourses, ...toSave } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {}
};

export const useStore = () => {
  const [state, setState] = useState(loadState);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    try {
      document.documentElement.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
      document.body.dataset.theme = state.theme === 'light' ? 'light' : 'dark';
    } catch {}
  }, [state.theme]);

  const setPlayerName = useCallback((name) => {
    setState(s => ({ ...s, playerName: name }));
  }, []);

  const setAvatar = useCallback((avatarConfig) => {
    setState(s => ({ ...s, avatar: avatarConfig }));
  }, []);

  const markTutorialShown = useCallback(() => {
    setState(s => ({ ...s, tutorialShown: true }));
  }, []);

  const completeDevOpsQuest = useCallback((questId, score, xpEarned, badge) => {
    setState(s => {
      const existing = s.devopsCompletedQuests[questId];
      if (existing && existing.score >= score) return s;
      const xpDiff = xpEarned - (existing?.xpEarned || 0);
      return {
        ...s,
        devopsTotalXP: s.devopsTotalXP + xpDiff,
        devopsCompletedQuests: { ...s.devopsCompletedQuests, [questId]: { score, xpEarned, completedAt: Date.now(), badge } },
      };
    });
  }, []);

  const completeQuest = useCallback((questId, score, xpEarned, badge) => {
    setState(s => {
      const existing = s.completedQuests[questId];
      if (existing && existing.score >= score) return s;
      const newBadges = badge && !s.earnedBadges.find(b => b.name === badge.name)
        ? [...s.earnedBadges, badge]
        : s.earnedBadges;
      const xpDiff = xpEarned - (existing?.xpEarned || 0);
      return {
        ...s,
        totalXP: s.totalXP + xpDiff,
        completedQuests: { ...s.completedQuests, [questId]: { score, xpEarned, completedAt: Date.now() } },
        earnedBadges: newBadges,
      };
    });
  }, []);

  const completeCourseQuest = useCallback((courseSlug, questId, score, xpEarned, meta = {}) => {
    if (!courseSlug || !questId) return;
    setState(s => {
      const courseState = s.courseCompletedQuests[courseSlug] || {};
      const existing = courseState[questId];
      if (existing && existing.score >= score) return s;
      const xpDiff = xpEarned - (existing?.xpEarned || 0);
      return {
        ...s,
        totalXP: s.totalXP + xpDiff,
        courseCompletedQuests: {
          ...s.courseCompletedQuests,
          [courseSlug]: {
            ...courseState,
            [questId]: {
              ...existing,
              score,
              xpEarned,
              totalQuestions: Number(meta.totalQuestions) || 1,
              completedAt: Date.now(),
              title: meta.title || '',
            },
          },
        },
      };
    });
  }, []);

  const prepareProgress = useCallback((owner) => {
    const previous = stateRef.current;
    const switchingAccount = previous.progressOwner && previous.progressOwner !== owner;
    let restored = null;
    if (switchingAccount) {
      localStorage.setItem(`${STORAGE_KEY}:${previous.progressOwner}`, JSON.stringify(
        Object.fromEntries(PROGRESS_FIELDS.map(key => [key, previous[key]])),
      ));
      restored = JSON.parse(localStorage.getItem(`${STORAGE_KEY}:${owner}`) || 'null');
    }
    const legacy = previous.progressOwner ? {} : migrateSessionLearningProgress(localStorage, owner);
    setState(s => {
      if (s.progressOwner && s.progressOwner !== owner) {
        return { ...s, progressOwner: owner, ...Object.fromEntries(PROGRESS_FIELDS.map(key => [key, restored?.[key] ?? defaultState[key]])) };
      }
      const courseCompletedQuests = { ...s.courseCompletedQuests };
      for (const [slug, quests] of Object.entries(legacy)) {
        const courseState = { ...courseCompletedQuests[slug] };
        for (const [questId, progress] of Object.entries(quests)) {
          courseState[questId] = mergeQuestProgress(progress, courseState[questId]);
        }
        courseCompletedQuests[slug] = courseState;
      }
      return { ...s, progressOwner: owner, courseCompletedQuests };
    });
  }, []);

  const mergeServerProgress = useCallback((entries) => {
    setState(s => {
      const next = { ...s, completedQuests: { ...s.completedQuests }, devopsCompletedQuests: { ...s.devopsCompletedQuests }, courseCompletedQuests: { ...s.courseCompletedQuests } };
      for (const entry of entries) {
        const { module: slug, questId } = entry;
        const target = slug === 'ai-quest' ? next.completedQuests
          : slug === 'devops-loop' && LEGACY_DEVOPS_QUEST_IDS.has(questId) ? next.devopsCompletedQuests
          : (next.courseCompletedQuests[slug] = { ...next.courseCompletedQuests[slug] });
        const merged = mergeQuestProgress(target[questId], { ...entry, completedAt: new Date(entry.completedAt).getTime() });
        const xpDiff = merged.xpEarned - (target[questId]?.xpEarned || 0);
        if (target === next.devopsCompletedQuests) next.devopsTotalXP += xpDiff;
        else next.totalXP += xpDiff;
        target[questId] = merged;
      }
      return next;
    });
  }, []);

  const completeCourseResource = useCallback((courseSlug, quest, resourceKey) => {
    setState(s => {
      const courseState = s.courseCompletedQuests[courseSlug] || {};
      const existing = courseState[quest.id];
      if (existing?.completedResources?.includes(resourceKey)) return s;
      return {
        ...s,
        courseCompletedQuests: {
          ...s.courseCompletedQuests,
          [courseSlug]: {
            ...courseState,
            [quest.id]: mergeQuestProgress(existing, {
              completedResources: [resourceKey], title: quest.title,
              totalQuestions: getQuestQuestions(quest).length || 1, completedAt: Date.now(),
            }),
          },
        },
      };
    });
  }, []);

  const completeCourseQuestion = useCallback((courseSlug, quest, questionIndex) => {
    setState(s => {
      const courseState = s.courseCompletedQuests[courseSlug] || {};
      const progress = completeQuestionProgress(quest, courseState, questionIndex);
      if (!progress) return s;
      const existing = courseState[quest.id];
      return {
        ...s,
        totalXP: s.totalXP + Math.max(0, progress.xpEarned - (existing?.xpEarned || 0)),
        courseCompletedQuests: {
          ...s.courseCompletedQuests,
          [courseSlug]: { ...courseState, [quest.id]: progress },
        },
      };
    });
  }, []);

  const resetProgress = useCallback(() => {
    setState({ ...defaultState, teamMembers: defaultState.teamMembers });
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  const setDbCourses = useCallback((courses) => {
    setState(s => ({ ...s, dbCourses: courses }));
  }, []);

  const setTheme = useCallback((theme) => {
    setState(s => ({ ...s, theme: theme === 'light' ? 'light' : 'dark' }));
  }, []);

  const aiQuestXP = Object.values(state.completedQuests || {}).reduce((sum, item) => sum + Number(item?.xpEarned || 0), 0);
  const levelInfo = getLevelInfo(aiQuestXP);
  const getCourseXP = useCallback((courseSlug) => {
    if (!courseSlug) return 0;
    if (courseSlug === 'ai-quest') return Object.values(state.completedQuests || {}).reduce((sum, item) => sum + Number(item?.xpEarned || 0), 0);
    const courseXP = Object.values(state.courseCompletedQuests?.[courseSlug] || {}).reduce((sum, item) => sum + Number(item?.xpEarned || 0), 0);
    return courseXP + (courseSlug === 'devops-loop' ? state.devopsTotalXP : 0);
  }, [state.completedQuests, state.courseCompletedQuests, state.devopsTotalXP]);
  const getCourseLevel = useCallback((course, xpOverride) => {
    const courseSlug = typeof course === 'string' ? course : course?.slug;
    const xp = typeof xpOverride === 'number' ? xpOverride : getCourseXP(courseSlug);
    return getCourseLevelInfo(xp, course);
  }, [getCourseXP]);
  const getCourseNextLevelInfo = useCallback((course, xpOverride) => {
    const courseSlug = typeof course === 'string' ? course : course?.slug;
    const xp = typeof xpOverride === 'number' ? xpOverride : getCourseXP(courseSlug);
    return getCourseNextLevel(xp, course);
  }, [getCourseXP]);

  const leaderboard = [
    ...state.teamMembers,
    state.playerName
      ? { id: 0, name: state.playerName + ' (You)', xp: state.totalXP, badges: state.earnedBadges.length, avatarConfig: state.avatar, isYou: true }
      : null,
  ].filter(Boolean).sort((a, b) => b.xp - a.xp);

  return { ...state, levelInfo, leaderboard, getCourseXP, getCourseLevel, getCourseNextLevelInfo, aiQuestXP, setPlayerName, setAvatar, markTutorialShown, completeQuest, completeDevOpsQuest, completeCourseQuest, completeCourseResource, completeCourseQuestion, prepareProgress, mergeServerProgress, resetProgress, setDbCourses, setTheme };
};
