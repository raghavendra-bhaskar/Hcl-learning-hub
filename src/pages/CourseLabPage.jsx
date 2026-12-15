import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, ExternalLink, FlaskConical, ListChecks, Pencil } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAppStore } from '../App.jsx';

function LabSection({ id, title, children, isLight }) {
  return (
    <section id={id} className="scroll-mt-24 border-t pt-8" style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)' }}>
      <h2 className={`mb-4 [overflow-wrap:anywhere] text-xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{title}</h2>
      <div className={`whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-7 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{children}</div>
    </section>
  );
}

export default function CourseLabPage() {
  const { slug } = useParams();
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get(`/courses-api/${slug}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setCourse(result); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message || 'Could not load the Lab'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    if (loading || !course) return;
    const section = document.getElementById(window.location.hash.slice(1));
    if (section) section.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [loading, course]);

  if (loading) return <div role="status" className="flex min-h-screen items-center justify-center">Loading Lab...</div>;
  const lab = course?.lab;
  if (error || !lab || ((!lab.enabled || course.status !== 'live') && !course.canEdit)) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4">
      <p className={error ? 'text-red-500' : 'text-slate-500'} role={error ? 'alert' : 'status'}>{error || 'This course Lab is not available yet.'}</p>
      <Link to={`/c/${slug}`} className="text-cyan-500">Return to Course</Link>
    </div>
  );

  const panel = isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-slate-900/70';
  const muted = isLight ? 'text-slate-600' : 'text-slate-400';
  const headings = [
    { id: 'lab-overview', title: 'Overview' },
    { id: 'lab-objectives', title: 'Objectives' },
    { id: 'lab-setup', title: 'Setup and requirements' },
    ...lab.tasks.map((task, index) => ({ id: `lab-task-${task.id}`, title: `Task ${index + 1}. ${task.title}` })),
    { id: 'lab-completion', title: 'Completion' },
  ];
  const taskNavigation = <nav aria-label="Lab instructions and tasks" className="space-y-1">
    {headings.map(section => <a key={section.id} href={`#${section.id}`}
      className={`block rounded-lg px-3 py-2 [overflow-wrap:anywhere] text-xs leading-5 transition-colors ${isLight ? 'text-slate-600 hover:bg-slate-100 hover:text-cyan-700' : 'text-slate-400 hover:bg-white/5 hover:text-cyan-300'}`}>
      {section.title}
    </a>)}
  </nav>;

  return (
    <div className={`min-h-screen pb-24 ${isLight ? 'bg-slate-50 text-slate-900' : 'text-slate-100'}`}>
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${isLight ? 'border-slate-200 bg-white/95' : 'border-white/10 bg-slate-950/95'}`}>
        <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center gap-3 px-4 py-3 pr-16 text-xs">
          <Link to="/courses" className={`inline-flex items-center gap-1.5 ${muted}`}><ArrowLeft size={14} /> Home</Link>
          <span className={muted}>/</span>
          <Link to={`/c/${slug}`} className={muted}>{course.title}</Link>
          <span className={muted}>/</span><span className="font-semibold">Lab</span>
          {course.canEdit && <Link to={`/admin/courses/${slug}/edit#course-lab-editor`}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 ${panel}`}>
            <Pencil size={12} /> Edit Lab
          </Link>}
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-8 px-4 pt-8 lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_210px]">
        <aside className="space-y-4 lg:sticky lg:top-24">
          <a href="#lab-setup" className="inline-flex items-center gap-2 text-sm font-semibold"><ListChecks size={18} /> Lab setup and requirements</a>
          <div className={`rounded-2xl border p-5 ${panel}`}>
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><FlaskConical size={18} /> Hands-on Lab</div>
            <div className={`mb-4 flex items-center gap-2 text-sm ${muted}`}><Clock size={16} /> {lab.durationMinutes} minutes
              <span className="text-xs">estimated</span>
            </div>
            {lab.enabled && course.status === 'live'
              ? <a href={lab.launchUrl} target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500">
                  Start Lab <ExternalLink size={15} />
                </a>
              : <button disabled className="w-full rounded-xl bg-slate-500/20 px-4 py-3 text-sm font-bold text-slate-500">Lab not published</button>}
            <p className={`mt-3 text-xs leading-5 ${muted}`}>The lab environment opens in a new tab so you can keep these instructions beside it.</p>
          </div>
          <details className={`rounded-xl border p-4 xl:hidden ${panel}`}>
            <summary className="cursor-pointer text-sm font-semibold">Lab instructions and tasks</summary>
            <div className="mt-3">{taskNavigation}</div>
          </details>
        </aside>
        <main className="min-w-0 space-y-8">
          <div>
            {(!lab.enabled || course.status !== 'live') && <p role="status" className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-600">Editor preview. This Lab is not published to learners.</p>}
            <p className="mb-3 text-xs font-bold uppercase tracking-widest text-cyan-500">{course.title} Lab</p>
            <h1 className="mb-5 [overflow-wrap:anywhere] text-3xl font-bold leading-tight sm:text-4xl">{lab.title}</h1>
            <div className={`mb-5 flex flex-wrap gap-4 text-sm ${muted}`}>
              <span className="inline-flex items-center gap-1.5"><FlaskConical size={16} /> Lab</span>
              <span className="inline-flex items-center gap-1.5"><Clock size={16} /> {lab.durationMinutes} minutes</span>
              <span>{lab.difficulty}</span><span>{lab.tasks.length} {lab.tasks.length === 1 ? 'task' : 'tasks'}</span>
            </div>
            <p className={`whitespace-pre-wrap text-sm leading-7 ${muted}`}>{lab.description}</p>
            <p className={`mt-5 rounded-xl border p-4 text-xs leading-6 ${panel} ${muted}`}>Use only your assigned lab account and approved environment. Start Lab opens the environment; it does not provision resources, start a countdown, or automatically grade tasks.</p>
          </div>
          <LabSection id="lab-overview" title="Overview" isLight={isLight}>{lab.overview || 'The course moderator will add the lab overview here.'}</LabSection>
          <LabSection id="lab-objectives" title="Objectives" isLight={isLight}>{lab.objectives || 'Learning objectives will be added here.'}</LabSection>
          <LabSection id="lab-setup" title="Setup and requirements" isLight={isLight}>{lab.setup || 'Confirm the required account and environment access with your course moderator before starting.'}</LabSection>
          {!lab.tasks.length && <p className={`rounded-xl border p-5 text-sm ${panel} ${muted}`}>Lab tasks are being prepared. The course editor can add tasks one at a time.</p>}
          {lab.tasks.map((task, index) => <LabSection key={task.id} id={`lab-task-${task.id}`} title={`Task ${index + 1}. ${task.title}`} isLight={isLight}>
            {task.instructions || 'Instructions for this task will be added by the course moderator.'}
          </LabSection>)}
          <LabSection id="lab-completion" title="Completion" isLight={isLight}>{lab.completion || 'Review the tasks with your course moderator when you finish.'}</LabSection>
        </main>
        <aside className={`sticky top-24 hidden max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border p-4 xl:block ${panel}`}>
          <h2 className="mb-3 text-xs font-bold text-cyan-500">Lab instructions and tasks</h2>
          {taskNavigation}
        </aside>
      </div>
    </div>
  );
}
