import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, ExternalLink, FileText, Lock, LogOut, ChevronDown, UserCircle, Pencil, GraduationCap, ShieldCheck, Search, BookOpen, Sparkles } from 'lucide-react';
import { clearAuth, getAuth, signOut } from './LoginPage.jsx';
import { useAppStore } from '../App.jsx';
import { api } from '../lib/api.js';
import { QUESTS } from '../data/index.js';
import AvatarDisplay from '../components/AvatarDisplay.jsx';
import HCLSoftwareWordmark from '../components/HCLSoftwareWordmark.jsx';
import { getCourseProgress, getQuestQuizProgress } from '../lib/courseProgress.js';
import ProcessDocumentIcon from '../components/ProcessDocumentIcon.jsx';

// This page is the Course Hub for the entire learning platform.
// It combines hard-coded flagship courses (AI Quest and DevOps Loop) with
// database-managed courses, adds filtering/search/progress awareness, and is
// the main entry point learners and moderators use before entering a course.
const COURSE_FILTERS = [
  { id: 'product', label: 'Product', description: 'Product enablement and product skills' },
  { id: 'technology', label: 'Technology', description: 'Technology and platform training' },
  { id: 'process', label: 'Process', description: 'Process-focused learning tracks' },
  { id: 'all', label: 'All Categories', description: 'Browse every learning category' },
];

const COURSE_CATEGORY_META = {
  product: { label: 'Product', color: '#10b981', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.24)' },
  technology: { label: 'Technology', color: '#06b6d4', bg: 'rgba(6,182,212,0.12)', border: 'rgba(6,182,212,0.24)' },
};

const PLATFORM_FEATURES = [
  { icon: '⚡', title: 'points & Leveling',       desc: 'Earn Points for correct answers on every quest. Unlock exclusive badges as you progress.' },
  { icon: '💡', title: 'Expert Explanations', desc: 'Every answer includes an expert explanation drawn from official docs — learn why.' },
  { icon: '🎭', title: 'Scenario-Based',      desc: 'Every question is a real workplace scenario. Learn what to actually do, not memorize.' },
];

const COURSES = [
  {
    id: 'ai-quest',
    icon: '🤖',
    title: 'AI Quest',
    subtitle: 'Generative AI & Machine Learning',
    desc: '21 gamified quests covering GenAI, ML, NLP, Computer Vision, RAG, AI Security, Prompt Engineering, Python, APIs, and Docker.',
    topics: ['Generative AI', 'Machine Learning', 'NLP', 'RAG Systems', 'AI Security', 'Prompt Engineering', 'Python & APIs'],
    color: '#06b6d4',
    status: 'live',
    category: 'technology',
    route: '/ai-quest',
    badge: '21 Quests',
    totalQuests: 21,
  },
];

const statusPriority = (status) => status === 'live' ? 0 : 1;
const categoryPriority = (category) => ({ product: 1, technology: 2 }[category] ?? 2);
const normalizeCourseCategory = (category) => ['product', 'technology'].includes(String(category || '').toLowerCase())
  ? String(category).toLowerCase()
  : 'technology';
const HARD_CODED_SLUGS = new Set(['ai-quest']);

// Moderators can be assigned to specific courses without having global admin
// access. This sheet gives them a direct jump to the course editor for only the
// courses they are allowed to maintain.
function ModeratedCoursesSheet({ courses, onClose, onSelect, isLight }) {
  return (
    <div className="fixed inset-0 z-[80]" style={{ background: 'rgba(0,0,0,0.52)', backdropFilter: 'blur(4px)' }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`ml-auto h-full w-full max-w-sm border-l ${isLight ? 'bg-white' : 'bg-slate-950'}`}
        style={{ borderColor: isLight ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.08)', boxShadow: '0 16px 48px rgba(0,0,0,0.30)' }}>
        <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.07)' }}>
          <div>
            <p className={`text-sm font-black tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>Moderated Courses</p>
            <p className="text-[11px] text-slate-500 mt-1">Select a course to edit.</p>
          </div>
          <button onClick={onClose} className={`text-xs font-bold px-2 py-1 rounded-lg ${isLight ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>Close</button>
        </div>
        <div className="p-3 space-y-2 max-h-full overflow-y-auto">
          {courses.length ? courses.map(course => (
            <button key={course.slug || course.id} onClick={() => onSelect(course)}
              className={`w-full flex items-center gap-3 rounded-xl px-3 py-3 border text-left transition-colors ${isLight ? 'hover:bg-slate-50' : 'hover:bg-white/5'}`}
              style={{ borderColor: isLight ? 'rgba(148,163,184,0.20)' : 'rgba(255,255,255,0.08)' }}>
              <Pencil size={14} style={{ color: course.color || course.accentColor || '#06b6d4' }} />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{course.title}</p>
                <p className="text-[10px] text-slate-500 truncate">Open course editor</p>
              </div>
              <ChevronRight size={14} className="text-slate-400" />
            </button>
          )) : <div className="px-3 py-4 text-xs text-slate-500">No moderated courses assigned.</div>}
        </div>
      </div>
    </div>
  );
}

// Learners can save a course into a personal learning path from the hub before
// opening it. This modal loads the user's saved paths and posts the selected
// course metadata so planning and execution stay connected in one workflow.
function PathEnrollModal({ course, onClose, isLight }) {
  const navigate = useNavigate();
  const [paths, setPaths]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [addingId, setAddingId] = useState(null);
  const [done, setDone]         = useState({});

  useEffect(() => {
    api.get('/learning-paths').then(data => {
      setPaths(Array.isArray(data) ? data : []);
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const addToPath = async (pathId) => {
    setAddingId(pathId);
    try {
      const slug = course.slug || course.id;
      await api.post(`/learning-paths/${pathId}/items`, {
        type: 'course',
        refId: slug,
        title: course.title || course.name,
        subtitle: course.tagline || course.subtitle || '',
        emoji: course.emoji || '📚',
        accentColor: course.accentColor || course.color || '#06b6d4',
      });
      setDone(previous => ({ ...previous, [pathId]: true }));
    } catch (e) { alert(e?.message || 'Add failed'); }
    finally { setAddingId(null); }
  };

  const accent = course.accentColor || course.color || '#06b6d4';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)' }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="w-full max-w-sm rounded-2xl overflow-hidden"
        style={{
          background: isLight ? 'rgba(226,232,240,0.98)' : 'rgba(6,12,28,0.98)',
          border: isLight ? '1px solid rgba(100,116,139,0.32)' : '1px solid rgba(124,58,237,0.3)',
        }}>
        <div className="flex items-center gap-3 px-5 pt-5 pb-4 border-b"
          style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.06)' }}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-base flex-shrink-0"
            style={{ background: accent + '25', border: `1px solid ${accent}40` }}>
            {course.emoji || '📚'}
          </div>
          <div className="flex-1 min-w-0">
            <h3 className={`text-sm font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>Add to Learning Path</h3>
            <p className="text-[10px] text-slate-500 truncate">{course.title || course.name}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl leading-none">×</button>
        </div>
        <div className="px-4 py-3 max-h-64 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-6">
              <div className="w-5 h-5 border-2 rounded-full animate-spin"
                style={{ borderColor: isLight ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.1)', borderTopColor: '#8b5cf6' }} />
            </div>
          ) : paths.length === 0 ? (
            <div className="text-center py-6">
              <BookOpen size={24} className="text-slate-400 mx-auto mb-2" />
              <p className="text-slate-500 text-xs mb-3">No learning paths yet.</p>
              <button onClick={() => navigate('/my-paths')}
                className="text-xs font-bold text-violet-500 hover:text-violet-400">
                + Create a path first
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {paths.map(path => (
                <div key={path.id} className="flex items-center gap-3 p-3 rounded-xl border"
                  style={{ background: isLight ? 'rgba(203,213,225,0.72)' : 'rgba(255,255,255,0.02)', borderColor: isLight ? 'rgba(100,116,139,0.24)' : 'rgba(255,255,255,0.07)' }}>
                  <span className="text-base">🗺️</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{path.title}</p>
                    {path.description && <p className="text-[10px] text-slate-500 truncate">{path.description}</p>}
                  </div>
                  <button onClick={() => addToPath(path.id)}
                    disabled={!!addingId || done[path.id]}
                    className="text-[10px] font-bold px-2.5 py-1 rounded-lg transition-all disabled:opacity-50 flex-shrink-0"
                    style={done[path.id]
                      ? { background: 'rgba(16,185,129,0.15)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)' }
                      : { background: 'rgba(124,58,237,0.12)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.25)' }}>
                    {addingId === path.id ? '…' : done[path.id] ? '✓ Added' : '+ Add'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="px-4 pb-4 pt-2 border-t"
          style={{ borderColor: isLight ? 'rgba(148,163,184,0.16)' : 'rgba(255,255,255,0.05)' }}>
          <button onClick={() => navigate('/my-paths')}
            className={`w-full py-2 rounded-xl text-xs transition-colors text-center ${isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'}`}>
            Manage Learning Paths →
          </button>
        </div>
      </div>
    </div>
  );
}

// Each course card summarizes what the learner can expect before entering the
// course. The card also branches into admin-only editing, drag-and-drop course
// ordering for database courses, and learner-focused preview/enrollment actions.
function CourseCard({ course, isAdmin, isLight, dragId, dragOverId, onDragStart, onDragOver, onDrop, onDragEnd, onOpen, onNavigateEdit, onEnroll }) {
  const cardRef = useRef(null);
  const [showRight, setShowRight] = useState(true);

  const handleMouseEnter = () => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setShowRight(rect.left + rect.width + 340 < window.innerWidth);
  };

  const isLive = course.status === 'live';
  const boxAccent = course.color || course.accentColor || '#06b6d4';
  const categoryMeta = COURSE_CATEGORY_META[normalizeCourseCategory(course.category)] || COURSE_CATEGORY_META.technology;
  const topics = (course.topics || []).slice(0, 6);
  const previewTopics = topics.slice(0, 4);
  const courseBrief = course.desc || course.description || course.subtitle || 'Explore the next set of modules, resources, and quests in this course.';
  const draggable = isAdmin && course.source === 'db';
  const dragIdValue = dragId === course.id;
  const dropIdValue = dragOverId === course.id;
  const canEdit = isAdmin || course.canEdit;

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleMouseEnter}
      draggable={draggable}
      onDragStart={draggable ? event => onDragStart(event, course.id) : undefined}
      onDragOver={draggable ? event => onDragOver(event, course.id) : undefined}
      onDrop={draggable ? event => onDrop(event, course.id) : undefined}
      onDragEnd={draggable ? onDragEnd : undefined}
      onClick={() => onOpen(course)}
      className={`group relative rounded-2xl border p-4 transition-all duration-200 min-h-[138px] overflow-visible ${isLive ? 'cursor-pointer hover:-translate-y-1 active:scale-[0.99] hover:z-30' : 'cursor-default'} ${dragIdValue ? 'opacity-40' : ''} ${dropIdValue ? 'ring-2 ring-cyan-400' : ''}`}
      style={{
        background: isLight
          ? (isLive ? '#ffffff' : 'rgba(248,250,252,0.85)')
          : (isLive ? `linear-gradient(135deg, ${boxAccent}12, rgba(124,58,237,0.05))` : 'rgba(255,255,255,0.02)'),
        borderColor: isLive ? `${boxAccent}45` : (isLight ? 'rgba(100,116,139,0.18)' : 'rgba(255,255,255,0.08)'),
        opacity: isLive ? 1 : 0.78,
      }}
    >
      <div className="flex items-start gap-3">
        {draggable && <span className="mt-1 text-slate-400 cursor-grab text-xs" title="Drag to reorder">⠿</span>}
        <div className="flex-1 min-w-0 pr-2">
          <div className="flex flex-wrap items-center gap-1.5 mb-2 min-h-[22px]">
            {canEdit && (
              <button
                onClick={event => { event.stopPropagation(); onNavigateEdit(course.slug); }}
                className="text-[10px] px-2.5 py-0.5 rounded-full font-bold border transition-colors hover:text-white"
                style={{ background: 'rgba(6,182,212,0.12)', color: '#22d3ee', border: '1px solid rgba(6,182,212,0.28)' }}>
                Edit
              </button>
            )}
            <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold tracking-wider"
              style={{ background: categoryMeta.bg, color: categoryMeta.color, border: `1px solid ${categoryMeta.border}` }}>
              {categoryMeta.label}
            </span>
            {!isLive && <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold border border-amber-400/30 text-amber-500">Coming soon</span>}
          </div>
          <div className="flex items-start gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0"
                style={{ background: boxAccent + '18', border: `1px solid ${boxAccent}35`, boxShadow: isLive ? `0 0 18px ${boxAccent}16` : 'none' }}>
                {course.icon || course.emoji || '📚'}
              </div>
              <h3 className={`font-orbitron font-bold text-[16px] leading-[1.08] whitespace-normal ${isLight ? 'text-slate-900' : 'text-slate-100'} ${isLive ? 'group-hover:text-cyan-500 transition-colors' : ''}`}
                style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'normal', overflowWrap: 'normal' }}>
                {course.title}
              </h3>
            </div>
          </div>
          <p className={`mt-3 text-[12px] leading-relaxed whitespace-normal break-words ${isLight ? 'text-slate-700' : 'text-slate-300'}`}
            style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
            {course.subtitle || courseBrief}
          </p>
        </div>
      </div>

      <div
        className={`hidden xl:block absolute top-0 w-[26rem] rounded-2xl p-5 opacity-0 pointer-events-none translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 group-hover:pointer-events-auto transition-all duration-200 z-40 ${showRight ? 'left-[calc(100%+0.75rem)]' : 'right-[calc(100%+0.75rem)]'} `}
        style={{ background: isLight ? '#ffffff' : 'rgba(7,15,28,0.98)', border: isLight ? `1px solid rgba(100,116,139,0.2)` : `1px solid ${boxAccent}30`, boxShadow: isLight ? '0 8px 32px rgba(0,0,0,0.14)' : '0 18px 44px rgba(0,0,0,0.24)' }}>
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.18em] font-bold mb-1" style={{ color: boxAccent }}>What you'll learn next</p>
            <h4 className={`font-orbitron text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{course.title}</h4>
          </div>
          <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold tracking-wider flex-shrink-0"
            style={{ background: categoryMeta.bg, color: categoryMeta.color, border: `1px solid ${categoryMeta.border}` }}>
            {categoryMeta.label}
          </span>
        </div>
        <p className={`text-[12px] leading-6 mb-4 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}
          style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {courseBrief}
        </p>
        {course.subtitle && <p className={`text-[11px] font-semibold mb-3 ${isLight ? 'text-slate-800' : 'text-white'}`}>{course.subtitle}</p>}
        <div className="space-y-2.5 mb-4">
          {previewTopics.map(topic => (
            <div key={topic} className="flex items-start gap-2">
              <span className="text-xs mt-0.5" style={{ color: boxAccent }}>✓</span>
              <span className={`text-[12px] leading-5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{topic}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          {isLive ? (
            <span className="text-[11px] font-bold" style={{ color: boxAccent }}>{course.badge || 'Enter'} · Open</span>
          ) : (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Lock size={11} />Coming soon</div>
          )}
          <ChevronRight size={15} style={{ color: boxAccent }} className="group-hover:translate-x-1 transition-transform" />
        </div>
        <button
          disabled={!isLive}
          onClick={event => { event.stopPropagation(); onEnroll({ ...course, accentColor: boxAccent }); }}
          className="mt-3 w-full text-[10px] font-bold py-2 rounded-lg transition-all hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
          style={{ background: isLight ? 'rgba(124,58,237,0.08)' : 'rgba(124,58,237,0.12)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.22)' }}>
          + Add to Learning Path
        </button>
      </div>

      <div className="mt-4 xl:hidden rounded-xl p-3"
        style={{ background: isLight ? 'rgba(203,213,225,0.42)' : 'rgba(255,255,255,0.03)', border: isLight ? '1px solid rgba(71,85,105,0.22)' : '1px solid rgba(255,255,255,0.05)' }}>
        {course.subtitle && <p className={`text-[11px] font-semibold mb-2 ${isLight ? 'text-slate-800' : 'text-white'}`}>{course.subtitle}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold" style={{ color: boxAccent }}>{course.badge || 'Course Track'}</span>
          <button
            disabled={!isLive}
            onClick={event => { event.stopPropagation(); onEnroll({ ...course, accentColor: boxAccent }); }}
            className="text-[10px] font-bold px-2.5 py-1 rounded-lg"
            style={{ background: isLight ? 'rgba(124,58,237,0.08)' : 'rgba(124,58,237,0.12)', color: '#7c3aed', border: '1px solid rgba(124,58,237,0.2)' }}>
            Add to Path
          </button>
        </div>
      </div>
    </div>
  );
}

// CourseSelect is implemented as the shared landing page behind `/courses`.
// It merges static and API-provided course metadata, computes learner progress,
// offers resume targets, and exposes role-based controls for admins/moderators.
export default function CourseSelect() {
  const navigate = useNavigate();
  const auth = getAuth();
  const {
    playerName,
    avatar,
    dbCourses: storeDbCourses,
    setDbCourses,
    theme,
    completedQuests,
    devopsCompletedQuests,
    courseCompletedQuests,
  } = useAppStore();

  const isAdmin = auth?.role === 'ADMIN';
  const isLight = theme === 'light';
  const lightPanel     = 'rgba(255,255,255,0.92)';

  const [enrollingCourse, setEnrollingCourse] = useState(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [moderatedCoursesOpen, setModeratedCoursesOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [myLearningOpen, setMyLearningOpen] = useState(false);
  const [courseQuestMap, setCourseQuestMap] = useState({});
  const [courseProgressDetails, setCourseProgressDetails] = useState({});
  const [courseProgressError, setCourseProgressError] = useState('');
  const requestedProgressCourses = useRef(new Set());
  const [courseFilter, setCourseFilter] = useState('all');
  const [visibleStatuses, setVisibleStatuses] = useState({ live: true, 'coming-soon': true });
  const [courseSearch, setCourseSearch] = useState('');
  const [processSearch, setProcessSearch] = useState('');
  const [dragOverId, setDragOverId] = useState(null);
  const [dragId, setDragId] = useState(null);
  const [sessionInvalid, setSessionInvalid] = useState(false);
  const [processDocs, setProcessDocs] = useState([]);
  const [learningPaths, setLearningPaths] = useState([]);
  const [pathQuestMap, setPathQuestMap] = useState({});

  const profileRef = useRef(null);
  const filterRef = useRef(null);
  const myLearningRef = useRef(null);

  useEffect(() => {
    const handleClick = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) setProfileOpen(false);
      if (filterRef.current && !filterRef.current.contains(event.target)) setFilterOpen(false);
      if (myLearningRef.current && !myLearningRef.current.contains(event.target)) setMyLearningOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    api.get('/courses-api/process-docs').then(data => {
      if (Array.isArray(data)) setProcessDocs(data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    api.get('/learning-paths').then(data => {
      setLearningPaths(Array.isArray(data) ? data : []);
    }).catch(() => setLearningPaths([]));
  }, []);

  useEffect(() => {
    api.get('/courses-api').then(data => {
      const sorted = Array.isArray(data) ? [...data].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
      setSessionInvalid(false);
      setDbCourses(sorted);
    }).catch((error) => {
      if (error?.status === 401 || error?.status === 403) {
        clearAuth();
        setSessionInvalid(true);
        setDbCourses([]);
        return;
      }
    });
  }, [setDbCourses]);

  const scoreSearch = (course) => {
    if (!courseSearch.trim()) return 1;
    const query = courseSearch.trim().toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);
    const title = String(course.title || '').toLowerCase();
    const subtitle = String(course.subtitle || course.tagline || '').toLowerCase();
    const desc = String(course.desc || course.description || '').toLowerCase();
    const topics = (course.topics || []).join(' ').toLowerCase();
    const haystack = `${title} ${subtitle} ${desc} ${topics}`;
    let score = 0;
    if (title.includes(query)) score += 10;
    if (subtitle.includes(query)) score += 7;
    if (topics.includes(query)) score += 5;
    if (desc.includes(query)) score += 3;
    tokens.forEach((token) => {
      if (title.includes(token)) score += 4;
      else if (subtitle.includes(token)) score += 3;
      else if (topics.includes(token)) score += 2;
      else if (desc.includes(token)) score += 1;
      else if (haystack.includes(token.slice(0, Math.max(3, token.length - 1)))) score += 0.5;
    });
    return score;
  };

  // Process is a dedicated library view, never a course-card category.
  const matchesFilter = (category) => courseFilter !== 'process'
    && normalizeCourseCategory(category) !== 'process'
    && (courseFilter === 'all' || normalizeCourseCategory(category) === courseFilter);
  const activeFilter = COURSE_FILTERS.find(filter => filter.id === courseFilter) || COURSE_FILTERS[0];
  const dbCourseMap = Object.fromEntries((storeDbCourses || []).map(course => [course.slug, course]));

  const normalizedDbCourses = useMemo(() => sessionInvalid ? [] : (storeDbCourses || [])
    .filter(course => !HARD_CODED_SLUGS.has(course.slug))
    .map((course, index) => ({
      ...course,
      source: 'db',
      desc: course.description,
      subtitle: course.tagline,
      category: normalizeCourseCategory(course.category),
      topics: (course.weeks || []).flatMap(week => (week.modules || []).map(module => module.title)).slice(0, 6),
      sortOrder: typeof course.order === 'number' ? course.order : 100 + index,
      badge: course._count?.weeks ? `${course._count.weeks} Week${course._count.weeks === 1 ? '' : 's'}` : 'Course Track',
      totalQuests: course._count?.quests || null,
    })), [sessionInvalid, storeDbCourses]);

  const normalizedHardcodedCourses = useMemo(() => sessionInvalid ? [] : COURSES.map((course, index) => ({
    ...course,
    source: 'hardcoded',
    title: dbCourseMap[course.id]?.title || course.title,
    subtitle: dbCourseMap[course.id]?.tagline || course.subtitle,
    desc: dbCourseMap[course.id]?.description || course.desc,
    icon: dbCourseMap[course.id]?.emoji || course.icon,
    emoji: dbCourseMap[course.id]?.emoji || course.emoji,
    color: dbCourseMap[course.id]?.accentColor || course.color,
    accentColor: dbCourseMap[course.id]?.accentColor || course.accentColor || course.color,
    status: dbCourseMap[course.id]?.status || course.status,
    category: normalizeCourseCategory(dbCourseMap[course.id]?.category || course.category),
    canEdit: Boolean(dbCourseMap[course.id]?.canEdit),
    moderatorIds: dbCourseMap[course.id]?.moderatorIds || [],
    order: dbCourseMap[course.id]?.order,
    slug: course.id,
    sortOrder: typeof dbCourseMap[course.id]?.order === 'number' ? dbCourseMap[course.id].order : index,
  })), [dbCourseMap, sessionInvalid]);

  const allCourses = useMemo(() => [...normalizedHardcodedCourses, ...normalizedDbCourses], [normalizedHardcodedCourses, normalizedDbCourses]);

  useEffect(() => {
    if (!learningPaths.length || !allCourses.length) return;
    const neededCourses = new Map();
    learningPaths.forEach(path => (path.items || []).forEach(item => {
      const course = allCourses.find(candidate => {
        const key = candidate.slug || candidate.id;
        return (item.type === 'course' && (key === item.refId || candidate.id === item.refId))
          || (item.type === 'module' && (candidate.weeks || []).some(week => (week.modules || []).some(module => module.id === item.refId)))
          || (item.type === 'scenario' && (candidate.weeks || []).some(week => week.id === item.refId));
      });
      if (course) neededCourses.set(course.id, course);
    }));
    neededCourses.forEach(course => {
      const key = course.slug || course.id;
      if (pathQuestMap[key]) return;
      api.get(`/courses-api/${course.id}/quests`).then(data => {
        setPathQuestMap(previous => ({ ...previous, [key]: Array.isArray(data) ? data : [] }));
      }).catch(() => setPathQuestMap(previous => ({ ...previous, [key]: [] })));
    });
  }, [allCourses, learningPaths, pathQuestMap]);

  const visibleCourses = useMemo(() => allCourses
    .map(course => ({ ...course, searchScore: scoreSearch(course) }))
    .filter(course => course.searchScore > 0
      && matchesFilter(course.category)
      && (visibleStatuses[course.status] ?? (isAdmin || course.canEdit)))
    .sort((a, b) => categoryPriority(a.category) - categoryPriority(b.category)
      || statusPriority(a.status) - statusPriority(b.status)
      || b.searchScore - a.searchScore
      || (a.sortOrder ?? 999) - (b.sortOrder ?? 999)
      || a.title.localeCompare(b.title)), [allCourses, courseSearch, courseFilter, visibleStatuses, isAdmin]);

  const visibleProcessDocs = useMemo(() => {
    const normalize = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const query = normalize(processSearch).replace(/[^a-z0-9]+/g, ' ').trim();
    if (!query) return processDocs;

    const ignoredTerms = new Set(['a', 'an', 'about', 'can', 'details', 'do', 'for', 'give', 'how', 'i', 'in', 'is', 'me', 'of', 'please', 'show', 'tell', 'the', 'to', 'what', 'where', 'with', 'you']);
    const terms = [...new Set(query.split(/\s+/).filter(term => term.length > 1 && !ignoredTerms.has(term)))];
    if (!terms.length) return processDocs;

    return processDocs
      .map(doc => {
        const title = normalize(doc.title);
        const description = normalize(doc.description);
        const tags = normalize(doc.tags);
        const details = normalize(doc.knowledgeText);
        const allText = `${title} ${description} ${tags} ${details}`;
        const matchedTerms = terms.filter(term => allText.includes(term));
        if (!matchedTerms.length) return null;

        const score = matchedTerms.reduce((total, term) => total
          + (title.includes(term) ? 8 : 0)
          + (tags.includes(term) ? 5 : 0)
          + (description.includes(term) ? 3 : 0)
          + (details.includes(term) ? 2 : 0), 0)
          + (matchedTerms.length === terms.length ? 6 : 0)
          + (title.includes(query) ? 12 : 0);
        return { ...doc, searchScore: score };
      })
      .filter(Boolean)
      .sort((a, b) => b.searchScore - a.searchScore || (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));
  }, [processDocs, processSearch]);

  const processGroups = useMemo(() => {
    const toolApplications = visibleProcessDocs.filter(doc =>
      (doc.tags || '').split(',').some(tag => tag.trim().toLowerCase() === 'tools / application'));
    const otherDocuments = visibleProcessDocs.filter(doc =>
      !(doc.tags || '').split(',').some(tag => tag.trim().toLowerCase() === 'tools / application'));
    return [
      { title: 'Tools / Application', documents: toolApplications },
      { title: 'Process Documents', documents: otherDocuments },
    ].filter(group => group.documents.length > 0);
  }, [visibleProcessDocs]);

  const moderatedCourses = useMemo(() => allCourses
    .filter(course => course.canEdit)
    .sort((a, b) => a.title.localeCompare(b.title)), [allCourses]);
  const hasModeratedCourses = moderatedCourses.length > 0;
  const showModeratedCoursesEntry = !isAdmin && hasModeratedCourses;

  useEffect(() => {
    const dbCoursesWithProgress = allCourses.filter(course => course.source === 'db' && Object.keys(courseCompletedQuests?.[course.slug || course.id] || {}).length > 0);
    dbCoursesWithProgress.forEach((course) => {
      const courseKey = course.slug || course.id;
      if (requestedProgressCourses.current.has(courseKey)) return;
      requestedProgressCourses.current.add(courseKey);
      Promise.all([api.get(`/courses-api/${courseKey}`), api.get(`/courses-api/${course.id}/quests`)]).then(([details, data]) => {
        setCourseProgressDetails(previous => ({ ...previous, [courseKey]: details }));
        setCourseQuestMap(previous => ({
          ...previous,
          [courseKey]: Array.isArray(data) ? [...data].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [],
        }));
      }).catch(error => {
        setCourseProgressError(`Could not load course progress: ${error.message}`);
      });
    });
  }, [allCourses, courseCompletedQuests, courseQuestMap]);

  const myLearning = useMemo(() => {
    const entries = allCourses.map(course => {
      const courseKey = course.slug || course.id;
      const progressMap = courseKey === 'ai-quest'
        ? (completedQuests || {})
        : courseKey === 'devops-loop'
        ? { ...(devopsCompletedQuests || {}), ...(courseCompletedQuests?.[courseKey] || {}) }
        : (courseCompletedQuests?.[courseKey] || {});
      const courseQuests = courseQuestMap[courseKey];
      const summary = course.source === 'db' && courseQuests && courseProgressDetails[courseKey]
        ? getCourseProgress(courseProgressDetails[courseKey], courseQuests, progressMap) : null;
      const completed = course.source === 'db' ? summary?.completedQuests || 0 : Object.keys(progressMap).length;
      const completionTimes = Object.values(progressMap || {}).map(item => item?.completedAt || 0);
      const latest = completionTimes.length ? Math.max(...completionTimes) : 0;
      const total = course.source === 'db' ? courseQuests?.length : course.totalQuests || null;
      const percentage = summary?.percentage ?? (course.source === 'db' ? null : total ? Math.min(100, Math.round((completed / total) * 100)) : null);
      const stage = percentage === 100 ? 'Completed' : 'In Progress';
      const progressText = summary
        ? `${percentage}% complete · ${summary.completedResources}/${summary.totalResources} resources · ${summary.correctQuestions}/${summary.totalQuestions} quiz answers correct`
        : course.source === 'db' ? courseProgressError ? 'Progress unavailable - reload to retry' : 'Loading course progress...'
        : total ? `${completed} / ${total} quests done · ${percentage}% complete`
        : `${completed} quest${completed === 1 ? '' : 's'} done`;
      const hasActivity = course.source !== 'db' ? Object.keys(progressMap).length > 0
        : Object.values(progressMap).some(progress =>
          Number(progress.score) > 0 || progress.completedResources?.length || progress.correctAnswers?.length);
      return { ...course, completed, latest, total, percentage, stage, progressText, progressMap, hasActivity };
    });

    return entries
      .filter(course => course.hasActivity)
      .sort((a, b) => b.latest - a.latest
        || a.title.localeCompare(b.title))
      .slice(0, 5);
  }, [allCourses, completedQuests, devopsCompletedQuests, courseCompletedQuests, courseQuestMap, courseProgressDetails, courseProgressError]);

  const currentLearning = myLearning[0] || null;
  const pathLearning = useMemo(() => learningPaths.map(path => {
    const items = (path.items || []).filter(item => item.type !== 'section');
    const isQuestComplete = (questId) => {
      const quest = Object.values(pathQuestMap).flat().find(candidate => candidate.id === questId);
      if (quest) return Object.values(courseCompletedQuests || {}).some(progress => getQuestQuizProgress(quest, progress).complete);
      return [completedQuests?.[questId], devopsCompletedQuests?.[questId], ...Object.values(courseCompletedQuests || {}).map(progress => progress?.[questId])]
        .some(progress => progress && Number(progress.score) >= (Number(progress.totalQuestions) || 1));
    };
    const isItemComplete = (item) => {
      if (item.type === 'quest') return isQuestComplete(item.refId);
      const relatedQuests = item.type === 'module'
        ? Object.values(pathQuestMap).flat().filter(quest => quest.moduleId === item.refId)
        : item.type === 'scenario'
          ? (() => {
              const week = allCourses.flatMap(course => course.weeks || []).find(candidate => candidate.id === item.refId);
              const moduleIds = new Set((week?.modules || []).map(module => module.id));
              return Object.values(pathQuestMap).flat().filter(quest => moduleIds.has(quest.moduleId));
            })()
          : item.type === 'course'
            ? pathQuestMap[item.refId] || pathQuestMap[allCourses.find(course => course.id === item.refId)?.slug] || []
            : [];
      return relatedQuests.length > 0 && relatedQuests.every(quest => isQuestComplete(quest.id));
    };
    const completed = items.filter(isItemComplete).length;
    const total = items.length;
    const percentage = total ? Math.round((completed / total) * 100) : 0;
    return { ...path, completed, total, percentage };
  }), [allCourses, completedQuests, courseCompletedQuests, devopsCompletedQuests, learningPaths, pathQuestMap]);
  const totalVisibleCount = courseFilter === 'process' ? visibleProcessDocs.length : visibleCourses.length;

  // Resume logic is intentionally course-aware because AI Quest, DevOps Loop,
  // and database courses store progress in different structures and route to
  // different entry pages when the learner continues from the hub.
  const getResumeTarget = (course) => {
    const courseKey = course.slug || course.id;
    if (course.source === 'db' || courseKey === 'devops-loop') return `/c/${courseKey}/session/learn`;
    const progressMap = course.progressMap || {};
    const completedIds = Object.keys(progressMap);
    const latestEntry = completedIds
      .map(id => ({ id, completedAt: progressMap[id]?.completedAt || 0 }))
      .sort((a, b) => b.completedAt - a.completedAt)[0];

    if (!latestEntry || course.stage === 'Completed') {
      if (course.route) return course.route;
      if (course.slug) return `/c/${course.slug}`;
      return '/courses';
    }

    const orderedQuests = courseKey === 'ai-quest'
      ? QUESTS
      : (courseQuestMap[courseKey] || []);

    if (!orderedQuests.length) {
      if (course.route) return course.route;
      if (course.slug) return `/c/${course.slug}/quests`;
      return '/courses';
    }

    const latestIndex = orderedQuests.findIndex(quest => (quest.id || quest) === latestEntry.id);
    const nextQuest = orderedQuests.find((quest, index) => index > latestIndex && !progressMap[quest.id || quest])
      || orderedQuests.find(quest => !progressMap[quest.id || quest]);

    if (!nextQuest) {
      if (course.route) return course.route;
      if (course.slug) return `/c/${course.slug}`;
      return '/courses';
    }

    if (courseKey === 'ai-quest') return `/quest/${nextQuest.id}`;
    return `/c/${course.slug}/learn/${nextQuest.id}`;
  };

  const openLearning = (course) => {
    navigate(getResumeTarget(course));
  };

  const handleDragStart = (event, id) => {
    setDragId(id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (event, id) => {
    event.preventDefault();
    setDragOverId(id);
  };

  const handleDrop = async (event, targetId) => {
    event.preventDefault();
    if (!dragId || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const list = [...(storeDbCourses || [])];
    const from = list.findIndex(course => course.id === dragId);
    const to = list.findIndex(course => course.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    const reordered = list.map((course, index) => ({ ...course, order: index }));
    setDbCourses(reordered);
    setDragId(null);
    setDragOverId(null);
    try {
      await api.put('/courses-api/reorder', { orders: reordered.map(course => ({ id: course.id, order: course.order })) });
    } catch {}
  };

  const openCourse = (course) => {
    if (course.status !== 'live') return;
    try {
      const targetPath = course.route || (course.slug ? `/c/${course.slug}` : null);
      if (targetPath) sessionStorage.setItem('hcl-launch-route', targetPath);
    } catch {}
    if (course.route) navigate(course.route);
    else if (course.slug) navigate(`/c/${course.slug}`);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen" style={{ background: isLight ? 'linear-gradient(160deg, #f0f9ff 0%, #f8fafc 60%, #f5f0ff 100%)' : undefined }}>
      <header className="sticky top-0 z-40 backdrop-blur-md border-b"
        style={{ background: isLight ? 'rgba(248,250,252,0.97)' : 'rgba(3,10,20,0.88)', borderColor: isLight ? 'rgba(100,116,139,0.18)' : 'rgba(255,255,255,0.05)' }}>
        <div className="max-w-[92rem] mx-auto px-4 py-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex items-center gap-2 shrink-0">
              <HCLSoftwareWordmark textClassName={`text-base ${isLight ? 'text-slate-950' : 'text-white'}`} />
              <span className={`font-orbitron font-bold text-sm tracking-wide whitespace-nowrap ${isLight ? 'text-slate-900' : 'text-white'}`}>Learning Hub</span>
            </div>
            <div className="flex-1 min-w-[14rem] max-w-2xl relative">
              <Search size={14} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-600'}`} />
              <input
                value={courseSearch}
                onChange={event => setCourseSearch(event.target.value)}
                placeholder="Smart search courses, skills, modules..."
                className={`w-full pl-9 pr-10 py-2.5 rounded-xl text-sm focus:outline-none ${isLight ? 'text-slate-900 placeholder:text-slate-500' : 'text-slate-200 placeholder:text-slate-600'}`}
                style={{ background: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.04)', border: isLight ? '1px solid rgba(100,116,139,0.25)' : '1px solid rgba(255,255,255,0.08)' }}
              />
              {courseSearch && <button onClick={() => setCourseSearch('')} className={`absolute right-3 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-600 hover:text-slate-300'}`}>✕</button>}
            </div>
          </div>

          <div className="flex items-center gap-2 justify-end">
            {/* ── My Learning dropdown ── */}
            <div className="relative" ref={myLearningRef}>
              <button
                onClick={() => setMyLearningOpen(open => !open)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-all ${isLight ? 'text-slate-700 hover:text-slate-900' : 'text-slate-300 hover:text-white'}`}
                style={{ border: isLight ? '1px solid rgba(100,116,139,0.3)' : '1px solid rgba(255,255,255,0.07)', background: isLight ? lightPanel : 'rgba(255,255,255,0.03)' }}>
                <GraduationCap size={13} className="text-cyan-400" />
                <span className="hidden sm:block">My Learning</span>
                <ChevronDown size={12} className={`transition-transform ${myLearningOpen ? 'rotate-180' : ''}`} />
              </button>
              {myLearningOpen && (
                <div className="absolute left-0 top-full mt-2 w-80 rounded-2xl overflow-hidden z-50"
                  style={{ background: isLight ? '#ffffff' : 'rgba(8,18,32,0.97)', border: isLight ? '1px solid rgba(100,116,139,0.2)' : '1px solid rgba(255,255,255,0.1)', boxShadow: isLight ? '0 8px 32px rgba(0,0,0,0.14)' : '0 16px 48px rgba(0,0,0,0.4)', backdropFilter: 'blur(16px)' }}>
                  <div className="px-4 py-3 border-b" style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.07)' }}>
                    <p className={`text-xs font-black tracking-widest uppercase ${isLight ? 'text-slate-800' : 'text-white'}`}>My Learning</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">Your courses and saved learning paths.</p>
                  </div>
                  <div className="py-2 max-h-[60vh] overflow-y-auto">
                    {currentLearning ? (
                      <button onClick={() => { setMyLearningOpen(false); openLearning(currentLearning); }} className="mx-4 mb-3 w-[calc(100%-2rem)] rounded-2xl p-4 text-left transition-all hover:opacity-90" style={{ background: isLight ? 'rgba(248,250,252,0.8)' : 'rgba(6,182,212,0.1)', border: `1px solid ${(currentLearning.color || currentLearning.accentColor || '#06b6d4')}33` }}>
                        <p className="text-[10px] font-black tracking-widest uppercase text-slate-500 mb-1">Current Course</p>
                        <p className={`font-bold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>{currentLearning.title}</p>
                        <p className="text-[11px] mt-1" style={{ color: currentLearning.color || currentLearning.accentColor || '#06b6d4' }}>{currentLearning.stage}</p>
                        <p className="text-[11px] text-slate-500 mt-1">{currentLearning.progressText}</p>
                      </button>
                    ) : pathLearning.length === 0 ? (
                      <div className="mx-4 mb-3 rounded-2xl p-4" style={{ background: isLight ? '#f8fafc' : 'rgba(255,255,255,0.02)', border: isLight ? '1px solid rgba(100,116,139,0.18)' : '1px solid rgba(255,255,255,0.05)' }}>
                        <p className={`text-sm font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>No learning progress yet</p>
                        <p className="text-[11px] text-slate-500 mt-1">Start a course and your recent progress will appear here.</p>
                      </div>
                    ) : null}
                    <div className="px-4 pb-2 space-y-2">
                      {myLearning.map(course => (
                        <button key={course.slug || course.id} onClick={() => { setMyLearningOpen(false); openLearning(course); }} className="w-full rounded-xl px-3 py-2.5 text-left transition-all hover:opacity-90" style={{ background: isLight ? '#f8fafc' : 'rgba(255,255,255,0.02)', border: isLight ? '1px solid rgba(100,116,139,0.18)' : '1px solid rgba(255,255,255,0.05)' }}>
                          <div className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center text-sm flex-shrink-0" style={{ background: (course.color || course.accentColor || '#06b6d4') + '18', border: `1px solid ${(course.color || course.accentColor || '#06b6d4')}35` }}>{course.icon || course.emoji || '📚'}</div>
                            <div className="min-w-0 flex-1">
                              <p className={`text-xs font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{course.title}</p>
                              <p className="text-[10px] mt-0.5" style={{ color: course.color || course.accentColor || '#06b6d4' }}>{course.stage}</p>
                              <p className="text-[10px] text-slate-500 mt-1 truncate">{course.progressText}</p>
                            </div>
                            {course.percentage != null && <span className="text-[10px] font-bold text-slate-500">{course.percentage}%</span>}
                          </div>
                        </button>
                      ))}
                    </div>
                    {pathLearning.length > 0 && <div className="px-4 pt-2 pb-2">
                      <p className={`mb-2 text-[10px] font-black tracking-widest uppercase ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>My Paths</p>
                      <div className="space-y-2">
                        {pathLearning.map(path => (
                          <button key={path.id} onClick={() => { setMyLearningOpen(false); navigate(`/my-paths/${path.id}/edit`); }}
                            className="w-full rounded-xl px-3 py-2.5 text-left transition-all hover:opacity-90"
                            style={{ background: isLight ? '#f8fafc' : 'rgba(255,255,255,0.02)', border: isLight ? '1px solid rgba(100,116,139,0.18)' : '1px solid rgba(255,255,255,0.05)' }}>
                            <div className="flex items-center justify-between gap-3">
                              <span className={`min-w-0 truncate text-xs font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>{path.title}</span>
                              <span className="shrink-0 text-[10px] font-bold text-slate-500">{path.percentage}%</span>
                            </div>
                            <div className={`mt-2 h-1.5 overflow-hidden rounded-full ${isLight ? 'bg-slate-200' : 'bg-white/10'}`}>
                              <div className="h-full rounded-full transition-all" style={{ width: `${path.percentage}%`, background: '#06b6d4' }} />
                            </div>
                            <p className="mt-1.5 text-[10px] text-slate-500">{path.completed} of {path.total} items complete</p>
                          </button>
                        ))}
                      </div>
                    </div>}
                  </div>
                </div>
              )}
            </div>

            <div className="relative" ref={filterRef}>
              <button
                onClick={() => setFilterOpen(open => !open)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs transition-all ${isLight ? 'text-slate-700 hover:text-slate-900' : 'text-slate-300 hover:text-white'}`}
                style={{ border: isLight ? '1px solid rgba(100,116,139,0.3)' : '1px solid rgba(255,255,255,0.07)', background: isLight ? lightPanel : 'rgba(255,255,255,0.03)' }}>
                <Sparkles size={13} className="text-cyan-400" />
                {activeFilter.label}
                <ChevronDown size={12} className={`transition-transform ${filterOpen ? 'rotate-180' : ''}`} />
              </button>
              {filterOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 rounded-2xl overflow-hidden z-50"
                  style={{ background: isLight ? '#ffffff' : 'rgba(8,18,32,0.97)', border: isLight ? '1px solid rgba(100,116,139,0.2)' : '1px solid rgba(255,255,255,0.1)', boxShadow: isLight ? '0 8px 24px rgba(0,0,0,0.12)' : '0 16px 48px rgba(0,0,0,0.18)', backdropFilter: 'blur(16px)' }}>
                  {COURSE_FILTERS.map(option => (
                    <button key={option.id} onClick={() => { setCourseFilter(option.id); setFilterOpen(false); }} className={`w-full px-4 py-3 text-left transition-colors ${isLight ? 'hover:bg-slate-300/60' : 'hover:bg-white/5'}`}>
                      <p className={`text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{option.label}</p>
                      <p className="text-[10px] text-slate-500">{option.description}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {courseFilter !== 'process' && (
              <div role="group" aria-label="Course availability" className={`flex items-center gap-1 rounded-xl border p-1 ${isLight ? 'border-slate-300 bg-white' : 'border-white/10 bg-white/[0.03]'}`}>
                {[
                  { status: 'live', label: 'Live' },
                  { status: 'coming-soon', label: 'Coming Soon' },
                ].map(({ status, label }) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={visibleStatuses[status]}
                    onClick={() => setVisibleStatuses(previous => ({ ...previous, [status]: !previous[status] }))}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${visibleStatuses[status]
                      ? isLight ? 'bg-cyan-100 text-cyan-900' : 'bg-cyan-500/20 text-cyan-200'
                      : isLight ? 'text-slate-400 hover:text-slate-600' : 'text-slate-500 hover:text-slate-300'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative" ref={profileRef}>
              <button onClick={() => setProfileOpen(open => !open)} className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all ${isLight ? 'text-slate-700 hover:text-slate-900' : 'text-slate-300 hover:text-white'}`} style={{ border: isLight ? '1px solid rgba(100,116,139,0.3)' : '1px solid rgba(255,255,255,0.07)', background: isLight ? lightPanel : 'rgba(255,255,255,0.03)' }}>
                {avatar ? <AvatarDisplay avatar={avatar} size="xs" /> : <UserCircle size={18} className={isLight ? 'text-slate-500' : 'text-slate-400'} />}
                <span className={`text-xs hidden sm:block max-w-[120px] truncate ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{playerName || auth?.name || 'Commander'}</span>
                <ChevronDown size={12} className="text-slate-500 transition-transform" style={{ transform: profileOpen ? 'rotate(180deg)' : 'rotate(0deg)' }} />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 rounded-xl overflow-hidden z-50" style={{ background: isLight ? '#ffffff' : 'rgba(8,18,32,0.97)', border: isLight ? '1px solid rgba(100,116,139,0.2)' : '1px solid rgba(255,255,255,0.1)', boxShadow: isLight ? '0 8px 32px rgba(0,0,0,0.14)' : '0 16px 48px rgba(0,0,0,0.4)', backdropFilter: 'blur(16px)' }}>
                  <div className="px-4 py-3 border-b" style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.07)' }}>
                    <div className="flex items-center gap-3">
                      {avatar ? <AvatarDisplay avatar={avatar} size="sm" /> : <div className="w-9 h-9 rounded-xl bg-cyan-500/20 flex items-center justify-center"><UserCircle size={20} className="text-cyan-400" /></div>}
                      <div className="min-w-0">
                        <p className={`text-sm font-bold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{playerName || auth?.name || 'Commander'}</p>
                        {auth?.email && <p className="text-[10px] text-slate-500 truncate">{auth.email}</p>}
                      </div>
                    </div>
                  </div>
                  <div className="py-1 max-h-[70vh] overflow-y-auto">
                    <button onClick={() => { setProfileOpen(false); navigate('/avatar'); }} className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs transition-colors text-left ${isLight ? 'text-slate-700 hover:bg-slate-300/50 hover:text-slate-900' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}><Pencil size={13} className="text-cyan-400" />Edit Commander</button>
                    {auth?.role === 'ADMIN' && <button onClick={() => { setProfileOpen(false); navigate('/admin'); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-red-300 hover:bg-red-500/10 hover:text-red-200 transition-colors text-left"><ShieldCheck size={13} className="text-red-400" />Settings</button>}
                    {auth?.role === 'MANAGER' && <button onClick={() => { setProfileOpen(false); navigate('/tracker'); }} className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-amber-300 hover:bg-amber-500/10 hover:text-amber-200 transition-colors text-left"><GraduationCap size={13} className="text-amber-400" />Learner Tracker</button>}
                    {showModeratedCoursesEntry && (
                      <>
                        <div className="my-1 border-t" style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.07)' }} />
                        <button onClick={() => { setProfileOpen(false); setModeratedCoursesOpen(true); }} className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs transition-colors text-left ${isLight ? 'text-slate-700 hover:bg-slate-300/50 hover:text-slate-900' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
                          <Pencil size={13} className="text-cyan-400" />
                          <span className="flex-1">Moderated Courses</span>
                          <ChevronRight size={13} className="text-slate-400" />
                        </button>
                      </>
                    )}
                    <div className="my-1 border-t" style={{ borderColor: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.07)' }} />
                    <button onClick={() => { setProfileOpen(false); handleLogout(); }} className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs transition-colors text-left ${isLight ? 'text-slate-500 hover:bg-red-50 hover:text-red-500' : 'text-slate-400 hover:bg-red-500/8 hover:text-red-400'}`}><LogOut size={13} />Sign out</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-[92rem] mx-auto px-4 pt-6 pb-16">
        <div className="lg:flex lg:gap-8 items-start">
          <aside className="hidden lg:block w-64 shrink-0">
            <div className="sticky top-20 flex flex-col gap-2">
              <p className="text-[10px] font-black tracking-widest text-slate-500 uppercase mb-1 px-1">Quick Access</p>
              <button onClick={() => navigate('/my-paths')} className="flex items-center gap-3 rounded-xl px-3 py-2.5 w-full text-left transition-all hover:opacity-90 active:scale-95" style={{ background: isLight ? 'rgba(124,58,237,0.16)' : 'rgba(124,58,237,0.15)', border: '1px solid rgba(124,58,237,0.28)' }}><BookOpen size={16} className="text-violet-400" /><span className={`text-sm font-semibold ${isLight ? 'text-violet-900' : 'text-violet-300'}`}>Learning Paths</span><ChevronRight size={13} className="ml-auto text-violet-500" /></button>
              <p className="text-[10px] font-black tracking-widest text-slate-500 uppercase mt-6 mb-1 px-1">Platform Features</p>
              {PLATFORM_FEATURES.map(feature => (
                <div key={feature.title} className="rounded-xl px-3 py-2.5 border" style={{ background: isLight ? 'rgba(148,163,184,0.18)' : 'rgba(255,255,255,0.02)', borderColor: isLight ? 'rgba(71,85,105,0.22)' : 'rgba(255,255,255,0.05)' }}>
                  <div className="flex items-center gap-2 mb-1"><span className="text-base leading-none">{feature.icon}</span><span className={`text-xs font-bold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>{feature.title}</span></div>
                  <p className={`text-[11px] leading-snug ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>{feature.desc}</p>
                </div>
              ))}
              <div className="mt-4 self-start rounded-xl px-3 py-2 text-[11px] font-bold" style={{ background: isLight ? 'rgba(124,58,237,0.16)' : 'rgba(124,58,237,0.14)', border: '1px solid rgba(124,58,237,0.25)', color: isLight ? '#4c1d95' : '#c4b5fd' }}>Help Session → bottom right</div>
            </div>
          </aside>

          <div className="flex-1 min-w-0 mt-4 lg:mt-0">
            <div className="min-w-0">
              <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
                <div>
                  <p className={`font-orbitron text-xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}></p>
                  <p className="text-xs text-slate-500">{totalVisibleCount} result{totalVisibleCount !== 1 ? 's' : ''} · {activeFilter.description}</p>
                </div>
              </div>

              {sessionInvalid && (
                <div className="mb-5 rounded-2xl border px-4 py-3" style={{ background: isLight ? 'rgba(254,242,242,0.95)' : 'rgba(127,29,29,0.18)', borderColor: isLight ? 'rgba(248,113,113,0.30)' : 'rgba(248,113,113,0.25)' }}>
                  <p className={`text-sm font-semibold ${isLight ? 'text-red-700' : 'text-red-200'}`}>Session expired — please log in again.</p>
                  <button onClick={() => navigate('/login', { replace: true })} className="mt-2 text-xs font-bold text-cyan-500 hover:text-cyan-400">Go to login</button>
                </div>
              )}

              <div className="grid sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
                {visibleCourses.map(course => (
                  <CourseCard
                    key={course.id || course.slug}
                    course={course}
                    isAdmin={isAdmin}
                    isLight={isLight}
                    dragId={dragId}
                    dragOverId={dragOverId}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onDragEnd={() => { setDragId(null); setDragOverId(null); }}
                    onOpen={openCourse}
                    onNavigateEdit={(slug) => navigate(`/admin/courses/${slug}/edit`)}
                    onEnroll={setEnrollingCourse}
                  />
                ))}

                {totalVisibleCount === 0 && courseFilter !== 'process' && (
                  <div className="sm:col-span-2 xl:col-span-3 2xl:col-span-4 rounded-2xl p-10 text-center border border-dashed" style={{ borderColor: isLight ? 'rgba(71,85,105,0.28)' : 'rgba(255,255,255,0.08)', background: isLight ? 'rgba(148,163,184,0.16)' : 'transparent' }}>
                    <Search size={24} className="text-slate-400 mx-auto mb-3" />
                    <p className="text-slate-500 text-sm">
                      {!visibleStatuses.live && !visibleStatuses['coming-soon']
                        ? 'Select Live or Coming Soon to show courses.'
                        : courseSearch
                          ? <>No courses match "<span className={isLight ? 'text-slate-700' : 'text-slate-300'}>{courseSearch}</span>"</>
                          : 'No courses match the selected filters.'}
                    </p>
                    {courseSearch && <button onClick={() => setCourseSearch('')} className="text-xs text-cyan-500 hover:text-cyan-400 mt-2">Clear search</button>}
                  </div>
                )}
              </div>
            </div>

            {courseFilter === 'process' && (
              <div className="mt-10">
                <div className="flex items-center gap-3 mb-5">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(249,115,22,0.14)', border: '1px solid rgba(249,115,22,0.28)' }}>
                    <FileText size={18} className="text-orange-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className={`font-orbitron text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Process</p>
                    <p className="text-xs text-slate-500">Your team’s processes, policies, and shared reference documents</p>
                  </div>
                </div>
                <div className="relative max-w-2xl mb-5">
                  <Search size={15} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <input value={processSearch} onChange={event => setProcessSearch(event.target.value)}
                    placeholder="Search process documents..."
                    className={`w-full rounded-xl py-3 pl-10 pr-10 text-sm outline-none ${isLight ? 'text-slate-900 placeholder:text-slate-500' : 'text-slate-200 placeholder:text-slate-500'}`}
                    style={{ background: isLight ? '#ffffff' : 'rgba(255,255,255,0.04)', border: isLight ? '1px solid rgba(100,116,139,0.28)' : '1px solid rgba(255,255,255,0.1)' }} />
                  {processSearch && <button onClick={() => setProcessSearch('')} aria-label="Clear process search" className={`absolute right-3 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-500 hover:text-slate-200'}`}>✕</button>}
                </div>
                <div className="space-y-8">
                  {processGroups.map(group => (
                    <section key={group.title}>
                      <h2 className={`font-orbitron text-base font-bold mb-3 ${isLight ? 'text-slate-900' : 'text-white'}`}>{group.title}</h2>
                      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                        {group.documents.map(doc => (
                          <a key={doc.id} href={doc.url} target="_blank" rel="noopener noreferrer"
                            className={`flex items-start gap-4 rounded-2xl p-5 border transition-all hover:opacity-90 active:scale-[0.99] no-underline ${isLight ? 'bg-white/85' : 'bg-white/[0.02]'}`}
                            style={{ borderColor: isLight ? 'rgba(249,115,22,0.28)' : 'rgba(249,115,22,0.22)' }}>
                            <div className={`mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${isLight ? 'bg-orange-50 text-orange-700' : 'bg-orange-500/10 text-orange-300'}`}>
                              <ProcessDocumentIcon icon={doc.icon} title={doc.title} tags={doc.tags} size={20} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className={`text-sm font-bold leading-snug ${isLight ? 'text-slate-900' : 'text-white'}`}>{doc.title}</p>
                                {doc.isArchived && <span className="rounded border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700 dark:text-amber-300">Archived</span>}
                                {doc.isRestricted && isAdmin && <span className="rounded border border-red-400/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-red-700 dark:text-red-300">Admin only</span>}
                                {doc.team?.name && <span className="rounded border border-cyan-400/50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">{doc.team.name}</span>}
                                {(doc.tags || '').split(',').some(tag => tag.trim().toLowerCase() === 'needs review') && <span className="rounded border border-sky-400/50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-700 dark:text-sky-300">Needs review</span>}
                              </div>
                              {doc.description && <p className={`text-[11px] mt-1.5 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{doc.description}</p>}
                              {processSearch.trim() && doc.knowledgeText && (
                                <div className={`mt-2 rounded-lg px-3 py-2 text-[11px] leading-relaxed ${isLight ? 'bg-orange-50 text-slate-700' : 'bg-white/[0.04] text-slate-300'}`}>
                                  <span className="font-bold">{doc.knowledgeText.startsWith('No app-specific guide') ? 'Documentation status: ' : 'Source details: '}</span>
                                  {doc.knowledgeText}
                                </div>
                              )}
                              {doc.tags && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'rgba(249,115,22,0.14)', border: '1px solid rgba(249,115,22,0.3)', color: '#f97316' }}>Process</span>
                                  {doc.tags.split(',').filter(tag => tag.trim().toLowerCase() !== 'tools / application').filter(Boolean).map(tag => (
                                    <span key={tag.trim()} className={`text-[10px] px-1.5 py-0.5 rounded-full border ${isLight ? 'text-slate-500 border-slate-200' : 'text-slate-500 border-white/10'}`}>{tag.trim()}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                            <ExternalLink size={14} className="text-slate-400 flex-shrink-0 mt-0.5" />
                          </a>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
                {visibleProcessDocs.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No process documents match your search.</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      {enrollingCourse && (
        <PathEnrollModal course={enrollingCourse} onClose={() => setEnrollingCourse(null)} isLight={isLight} />
      )}
      {moderatedCoursesOpen && (
        <ModeratedCoursesSheet
          courses={moderatedCourses}
          isLight={isLight}
          onClose={() => setModeratedCoursesOpen(false)}
          onSelect={(course) => {
            setModeratedCoursesOpen(false);
            navigate(`/admin/courses/${course.slug}/edit`);
          }}
        />
      )}
    </div>
  );
}
