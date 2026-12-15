import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Bot, ExternalLink, FileText, Film, GraduationCap, KeyRound, Pencil, Plus, Rocket, Settings, ShieldCheck, Trash2, UserCog, Users, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { getAuth } from './LoginPage.jsx';
import { useAppStore } from '../App.jsx';
import LearnerTracker from './LearnerTracker.jsx';
import AIProviderTab from '../components/AIProviderTab.jsx';
import ProcessDocumentIcon, { getProcessDocumentIconKey, PROCESS_ICON_OPTIONS } from '../components/ProcessDocumentIcon.jsx';

const ROLE_LABELS = { ADMIN: 'Administrator', MANAGER: 'Manager', MODERATOR: 'Course Moderator', USER: 'Learner' };
const ROLE_ORDER  = ['USER', 'MODERATOR', 'MANAGER', 'ADMIN'];

const ROLE_BADGE = {
  ADMIN:   { bg: 'rgba(239,68,68,0.15)',  border: 'rgba(239,68,68,0.4)',   text: '#f87171' },
  MANAGER: { bg: 'rgba(251,191,36,0.12)', border: 'rgba(251,191,36,0.35)', text: '#fbbf24' },
  MODERATOR: { bg: 'rgba(167,139,250,0.12)', border: 'rgba(167,139,250,0.35)', text: '#a78bfa' },
  USER:    { bg: 'rgba(6,182,212,0.12)',  border: 'rgba(6,182,212,0.3)',   text: '#67e8f9' },
};

function RoleBadge({ role }) {
  const s = ROLE_BADGE[role] || ROLE_BADGE.USER;
  return (
    <span
      className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full"
      style={{ background: s.bg, border: `1px solid ${s.border}`, color: s.text }}
    >
      {ROLE_LABELS[role] || role}
    </span>
  );
}

function RoleSelect({ userId, currentRole, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [value, setValue]     = useState(currentRole);

  useEffect(() => { setValue(currentRole); }, [currentRole]);

  const save = async () => {
    if (value === currentRole) { setEditing(false); return; }
    setSaving(true);
    try {
      const updated = await api.patch(`/admin/users/${userId}`, { role: value });
      onUpdated(updated);
      setEditing(false);
    } catch (err) {
      alert(err?.message || 'Failed to update role');
      setValue(currentRole);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <button onClick={() => setEditing(true)} title="Click to change role">
        <RoleBadge role={currentRole} />
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={value}
        onChange={e => setValue(e.target.value)}
        autoFocus
        className="text-xs font-bold text-white rounded-lg px-2 py-1 focus:outline-none"
        style={{ background: 'rgba(6,182,212,0.15)', border: '1px solid rgba(6,182,212,0.4)' }}
      >
        {ROLE_ORDER.map(r => (
          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
        ))}
      </select>
      <button
        onClick={save}
        disabled={saving}
        className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 transition-colors disabled:opacity-50"
      >
        {saving ? '…' : 'Save'}
      </button>
      <button
        onClick={() => { setValue(currentRole); setEditing(false); }}
        className="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
      >
        Cancel
      </button>
    </div>
  );
}

function UserRow({ user, onUpdated, onDelete, allManagers, isLight = false }) {
  const initials = (user.name || user.email || '?')
    .split(' ').slice(0, 2).map(p => p[0]?.toUpperCase()).join('');  

  return (
    <tr className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
            style={{ background: 'linear-gradient(135deg, #06b6d4, #7c3aed)' }}
          >
            {initials}
          </div>
          <div>
            <p className={`text-sm font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>{user.name}</p>
            <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>{user.email}</p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <RoleSelect userId={user.id} currentRole={user.role} onUpdated={onUpdated} />
      </td>
      <td className="px-4 py-3">
        <ManagerAssign
          userId={user.id}
          assignedManagers={user.assignedManagers || []}
          allManagers={allManagers || []}
          onSaved={(newMgrs) => onUpdated({ ...user, assignedManagers: newMgrs.map(m => ({ manager: m })) })}
        />
      </td>
      <td className={`px-4 py-3 text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-600'}`}>
        {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
      </td>
      <td className="px-4 py-3">
        <span
          className="text-[10px] px-2 py-0.5 rounded font-medium"
          style={{ background: 'rgba(255,255,255,0.04)', color: '#64748b' }}
        >
          {user.oktaSub ? 'Okta' : 'Local'}
        </span>
      </td>
      <td className="px-4 py-3 text-right">
        <button
          onClick={() => onDelete(user.id, user.name)}
          title="Delete user"
          className="text-slate-700 hover:text-red-400 transition-colors text-xs px-2 py-1 rounded hover:bg-red-500/10"
        >
          ✕
        </button>
      </td>
    </tr>
  );
}

// ── Manager multi-select component ──────────────────────────────────────────
function ManagerAssign({ userId, assignedManagers, allManagers, onSaved }) {
  const [open, setOpen]           = useState(false);
  const [saving, setSaving]       = useState(false);
  const [emailDraft, setEmailDraft] = useState('');
  const [emailMode, setEmailMode] = useState(false);
  const current = (assignedManagers || []).map(am => am.manager || am).filter(Boolean);
  const [selected, setSelected] = useState(current);

  const toggle = (mgr) =>
    setSelected(prev =>
      prev.some(m => m.id === mgr.id) ? prev.filter(m => m.id !== mgr.id) : [...prev, mgr]
    );

  const save = async () => {
    setSaving(true);
    try {
      await api.post(`/admin/users/${userId}/managers`, { managerIds: selected.map(m => m.id) });
      onSaved(selected);
      setOpen(false);
    } catch (err) { alert(err?.message || 'Failed to save managers'); }
    finally { setSaving(false); }
  };

  const saveByEmail = async () => {
    if (!emailDraft.trim()) return;
    setSaving(true);
    try {
      const updated = await api.patch(`/admin/users/${userId}`, { managerEmail: emailDraft.trim().toLowerCase() });
      const newMgrs = (updated.assignedManagers || []).map(am => am.manager).filter(Boolean);
      setSelected(newMgrs);
      onSaved(newMgrs);
      setEmailDraft('');
      setEmailMode(false);
      setOpen(false);
    } catch (err) { alert(err?.message || 'Failed to set manager'); }
    finally { setSaving(false); }
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex flex-wrap gap-1 items-center min-w-[6rem] text-left"
      >
        {selected.length === 0
          ? <span className="text-[11px] text-slate-700 hover:text-slate-500">— Assign</span>
          : selected.map(m => (
              <span key={m.id}
                className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                style={{ background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.3)', color: '#fbbf24' }}
              >{m.name}</span>
            ))
        }
      </button>
      {open && (
        <div
          className="absolute z-30 top-full left-0 mt-1 w-64 rounded-xl py-2 shadow-2xl"
          style={{ background: 'rgba(3,10,25,0.98)', border: '1px solid rgba(255,255,255,0.1)' }}
        >
          {emailMode ? (
            <div className="px-3 py-2">
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-600 pb-1.5">Set Manager by Email</p>
              <input
                autoFocus
                type="email"
                value={emailDraft}
                onChange={e => setEmailDraft(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') saveByEmail(); if (e.key === 'Escape') setEmailMode(false); }}
                placeholder="manager@company.com"
                className="w-full text-xs rounded-lg px-2.5 py-1.5 text-white focus:outline-none mb-2"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(251,191,36,0.35)' }}
              />
              <div className="flex gap-2">
                <button onClick={saveByEmail} disabled={saving || !emailDraft.trim()}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-40"
                  style={{ background: 'linear-gradient(135deg,#f59e0b,#ea580c)' }}>
                  {saving ? '…' : 'Assign'}
                </button>
                <button onClick={() => setEmailMode(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-300">Back</button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[9px] font-bold uppercase tracking-widest text-slate-600 px-3 pb-1">Select Managers</p>
              <div className="max-h-32 overflow-y-auto">
                {allManagers.length === 0
                  ? <p className="text-[11px] text-slate-600 px-3 py-2">No managers in system yet.</p>
                  : allManagers.map(mgr => (
                      <label key={mgr.id}
                        className="flex items-center gap-2.5 px-3 py-1.5 cursor-pointer hover:bg-white/5 transition-colors"
                      >
                        <input
                          type="checkbox"
                          className="accent-amber-400 w-3.5 h-3.5 shrink-0"
                          checked={selected.some(m => m.id === mgr.id)}
                          onChange={() => toggle(mgr)}
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-white truncate">{mgr.name}</p>
                          <p className="text-[10px] text-slate-600 truncate">{mgr.email}</p>
                        </div>
                      </label>
                    ))
                }
              </div>
              <div className="px-3 pt-1.5 pb-1">
                <button onClick={() => setEmailMode(true)}
                  className="text-[10px] text-amber-600 hover:text-amber-400 transition-colors">
                  + Set by email (Okta manager)
                </button>
              </div>
              <div className="flex gap-2 px-3 pt-2 border-t border-white/5 mt-1">
                <button onClick={save} disabled={saving}
                  className="flex-1 py-1.5 rounded-lg text-xs font-bold text-white transition-all"
                  style={{ background: saving ? 'rgba(6,182,212,0.3)' : 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}
                >{saving ? '…' : 'Save'}</button>
                <button onClick={() => { setSelected(current); setOpen(false); }}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-300 transition-colors"
                >Cancel</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ── Shared style helpers ─────────────────────────────────────────────────────
const getCardStyle  = (L) => L
  ? { background: '#ffffff', border: '1px solid rgba(100,116,139,0.20)', boxShadow: '0 2px 14px rgba(0,0,0,0.07)' }
  : { background: 'rgba(3,10,20,0.60)', border: '1px solid rgba(255,255,255,0.06)' };
// Use a solid dark select background so browser-native dropdown menus stay readable on the VM.
const getInputStyle = (L) => L
  ? { background: '#f1f5f9', border: '1px solid rgba(100,116,139,0.28)', color: '#0f172a' }
  : { background: '#0f172a', border: '1px solid rgba(148,163,184,0.18)', color: '#f8fafc' };
const getOnBlur  = (L) => (e) => (e.target.style.border = L ? '1px solid rgba(100,116,139,0.28)' : '1px solid rgba(255,255,255,0.08)');
const onFocus    = (e) => (e.target.style.border = '1px solid rgba(6,182,212,0.4)');

// ── Okta Users tab ───────────────────────────────────────────────────────────
function OktaUsersTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [users, setUsers]     = useState([]);
  const [appRoles, setAppRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  const [search, setSearch]   = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [syncing, setSyncing]   = useState(false);
  const [syncResult, setSyncResult] = useState(null);
  const [transferringOkta, setTransferringOkta] = useState(false);

  useEffect(() => {
    api.get('/admin/roles').then(setAppRoles).catch(err => setError(err?.message || 'Failed to load app roles'));
  }, []);

  const fetchUsers = useCallback(async () => {
    setLoading(true); setError('');
    try { setUsers(Array.isArray(await api.get('/admin/users')) ? await api.get('/admin/users') : []); }
    catch (err) { setError(err?.message || 'Failed to load users'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    (async () => {
      setLoading(true); setError('');
      try { const d = await api.get('/admin/users'); setUsers(Array.isArray(d) ? d : []); }
      catch (err) { setError(err?.message || 'Failed to load users'); }
      finally { setLoading(false); }
    })();
  }, []);

  const handleUpdated = (u) => setUsers(prev => prev.map(p => p.id === u.id ? { ...p, ...u } : p));

  const syncManagers = async () => {
    setSyncing(true); setSyncResult(null);
    try {
      const r = await api.post('/admin/users/sync-okta-managers', {});
      setSyncResult(r);
      const d = await api.get('/admin/users');
      if (Array.isArray(d)) setUsers(d);
    } catch (err) { setSyncResult({ error: err?.message || 'Sync failed' }); }
    finally { setSyncing(false); }
  };

  const transferOktaUsers = async () => {
    const password = window.prompt('Enter a password for the transferred local users (minimum 6 characters).');
    if (password == null) return;
    if (password.trim().length < 6) {
      alert('Password must be at least 6 characters');
      return;
    }
    setTransferringOkta(true);
    try {
      const result = await api.post('/admin/local-users/transfer-okta', { password: password.trim() });
      const d = await api.get('/admin/users');
      if (Array.isArray(d)) setUsers(d);
      alert(`${result?.transferred || 0} Okta user(s) transferred to local accounts.`);
    } catch (err) {
      alert(err?.message || 'Transfer failed');
    } finally {
      setTransferringOkta(false);
    }
  };

  const allManagers = users.filter(u => u.role === 'MANAGER');
  const oktaUserCount = users.filter(u => !!u.oktaSub).length;

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete user "${name}"? This will remove all their progress data and cannot be undone.`)) return;
    try { await api.delete(`/admin/users/${id}`); setUsers(prev => prev.filter(u => u.id !== id)); }
    catch (err) { alert(err?.message || 'Failed to delete user'); }
  };

  const filtered = users.filter(u => {
    const ms = !search || u.name?.toLowerCase().includes(search.toLowerCase()) || u.email?.toLowerCase().includes(search.toLowerCase());
    return ms && (filterRole === 'ALL' || u.role === filterRole);
  });
  const counts = { ADMIN: 0, MANAGER: 0, MODERATOR: 0, USER: 0 };
  users.forEach(u => { if (counts[u.role] !== undefined) counts[u.role]++; });

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[['Learners','USER','#67e8f9'],['Moderators','MODERATOR','#a78bfa'],['Managers','MANAGER','#fbbf24'],['Admins','ADMIN','#f87171']].map(([label,role,color]) => (
          <button key={role} onClick={() => setFilterRole(p => p === role ? 'ALL' : role)}
            className="rounded-xl p-4 text-left hover:scale-[1.02] transition-all"
            style={{ background: filterRole===role ? `${color}22` : (isLight ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.03)'), border: `1px solid ${filterRole===role ? color+'55' : (isLight ? 'rgba(100,116,139,0.18)' : 'rgba(255,255,255,0.06)')}`, boxShadow: isLight ? '0 1px 6px rgba(0,0,0,0.06)' : 'none' }}>
            <p className="text-2xl font-black" style={{color}}>{counts[role]}</p>
            <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>{label}</p>
          </button>
        ))}
      </div>
      <details className="rounded-xl p-4 mb-4 text-xs" style={getCardStyle(isLight)}>
        <summary className="font-bold cursor-pointer">Learning Hub roles and Okta mapping</summary>
        <p className="mt-3 text-slate-500">Use these exact names in the Okta groups or roles claim for global Hub roles. Team process access is assigned separately in Administration → Process using each team's Okta group mapping. Assign moderators to individual courses in the course editor.</p>
        {appRoles.map(role => (
          <div key={role.name} className="mt-3">
            <p className={isLight ? 'text-slate-900 font-bold' : 'text-white font-bold'}>{role.label} <code className="font-normal text-cyan-600">{role.name}</code></p>
            <p className="mt-1 text-slate-500">{role.description}</p>
          </div>
        ))}
      </details>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or email…"
          className={`flex-1 rounded-xl px-4 py-2.5 text-sm placeholder-slate-500 focus:outline-none ${isLight ? 'text-slate-900' : 'text-white'}`}
          style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
        <div className="flex gap-2 flex-wrap">
          {['ALL',...ROLE_ORDER].map(r => (
            <button key={r} onClick={() => setFilterRole(r)} className="px-3 py-2 rounded-xl text-xs font-bold transition-all"
              style={{ background: filterRole===r?'rgba(6,182,212,0.2)':(isLight?'rgba(255,255,255,0.8)':'rgba(255,255,255,0.04)'), border: filterRole===r?'1px solid rgba(6,182,212,0.4)':(isLight?'1px solid rgba(100,116,139,0.2)':'1px solid rgba(255,255,255,0.08)'), color: filterRole===r?'#0891b2':(isLight?'#475569':'#64748b') }}>
              {r==='ALL'?'All':ROLE_LABELS[r]}
            </button>
          ))}
          <button onClick={syncManagers} disabled={syncing}
            className="px-3 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
            style={{ background:'rgba(251,191,36,0.12)', border:'1px solid rgba(251,191,36,0.3)', color:'#fbbf24' }}
            title="Sync manager assignments from Okta Management API (requires API token in Authentication Realm)">
            {syncing ? '⏳ Syncing…' : '⟳ Sync Managers from Okta'}
          </button>
          <button onClick={transferOktaUsers} disabled={transferringOkta || oktaUserCount === 0}
            className="px-3 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
            style={{ background:'rgba(124,58,237,0.12)', border:'1px solid rgba(124,58,237,0.3)', color:'#8b5cf6' }}
            title="Convert every Okta-sourced user into a local account using one admin-provided password">
            {transferringOkta ? '⏳ Transferring…' : `⇄ Transfer Okta to Local${oktaUserCount ? ` (${oktaUserCount})` : ''}`}
          </button>
          <button onClick={() => { setLoading(true); setUsers([]); setTimeout(() => window.location.reload(), 10); }}
            className="px-3 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-300" style={getInputStyle(isLight)} title="Refresh">↻</button>
        </div>
      </div>
      {syncResult && (
        <div className="rounded-xl p-4 mb-4 text-xs"
          style={{ background: syncResult.error ? 'rgba(248,113,113,0.08)' : 'rgba(16,185,129,0.08)', border: `1px solid ${syncResult.error ? 'rgba(248,113,113,0.3)' : 'rgba(16,185,129,0.3)'}` }}>
          {syncResult.error ? (
            <p className="text-red-400">⚠ {syncResult.error}</p>
          ) : (
            <>
              <p className="text-emerald-400 font-bold mb-2">✓ Sync complete — {syncResult.assigned}/{syncResult.total} managers assigned</p>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {(syncResult.results || []).map((r, i) => (
                  <p key={i} className={r.status === 'assigned' ? 'text-emerald-300' : r.status === 'error' || r.status === 'okta-error' ? 'text-red-400' : 'text-slate-500'}>
                    {r.status === 'assigned' ? `✓ ${r.email} → ${r.managerEmail}` :
                     r.status === 'no-manager' || r.status === 'no-manager-in-okta' ? `– ${r.email} (no manager in Okta)` :
                     `✗ ${r.email}: ${r.detail || r.status}`}
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div className="rounded-2xl overflow-hidden" style={getCardStyle(isLight)}>
        {loading ? <div className="flex items-center justify-center py-20 gap-3"><div className="w-6 h-6 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin"/><span className={`text-sm ${isLight?'text-slate-500':'text-slate-500'}`}>Loading…</span></div>
         : error   ? <div className="py-20 text-center"><p className="text-red-400 text-sm mb-3">⚠ {error}</p></div>
         : filtered.length===0 ? <div className={`py-20 text-center text-sm ${isLight?'text-slate-500':'text-slate-600'}`}>No users match.</div>
         : <div className="overflow-x-auto"><table className="w-full">
              <thead><tr className={`border-b ${isLight?'border-slate-200':'border-white/5'}`}>{['User','Role','Manager','Joined','Source',''].map(h => <th key={h} className={`px-4 py-3 text-left text-[10px] font-bold uppercase tracking-widest ${isLight?'text-slate-500':'text-slate-600'}`}>{h}</th>)}</tr></thead>
              <tbody>{filtered.map(u => <UserRow key={u.id} user={u} onUpdated={handleUpdated} onDelete={handleDelete} allManagers={allManagers} isLight={isLight}/>)}</tbody>
           </table></div>}
      </div>
      <p className={`text-center text-xs mt-3 ${isLight?'text-slate-500':'text-slate-700'}`}>{filtered.length} of {users.length} users · Click any role badge to change it</p>
    </>
  );
}

// ── Local Users tab ──────────────────────────────────────────────────────────
function LocalUsersTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [localUsers, setLocalUsers] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [form, setForm]             = useState({ name:'', email:'', password:'', role:'USER' });
  const [saving, setSaving]         = useState(false);
  const [msg, setMsg]               = useState({ text:'', ok: true });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all = await api.get('/admin/users');
      setLocalUsers((all || []).filter(u => u.isLocalUser));
    } catch {}
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.password) { setMsg({ text:'All fields required', ok:false }); return; }
    setSaving(true); setMsg({ text:'', ok:true });
    try {
      await api.post('/admin/local-users', form);
      setMsg({ text:'User created successfully', ok:true });
      setForm({ name:'', email:'', password:'', role:'USER' });
      load();
    } catch(err) {
      setMsg({ text: err?.message || 'Failed to create user', ok:false });
    } finally { setSaving(false); }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`Delete local user "${name}"? This cannot be undone.`)) return;
    try { await api.delete(`/admin/local-users/${id}`); load(); }
    catch(err) { alert(err?.message || 'Failed to delete'); }
  };

  const handleResetPassword = async (user) => {
    const password = window.prompt(`Enter a new password for ${user.name || user.email} (minimum 6 characters).`);
    if (password == null) return;
    if (password.trim().length < 6) {
      alert('Password must be at least 6 characters');
      return;
    }
    try {
      await api.patch(`/admin/local-users/${user.id}/password`, { password: password.trim() });
      setMsg({ text: `Password reset for ${user.email}`, ok: true });
    } catch (err) {
      setMsg({ text: err?.message || 'Failed to reset password', ok: false });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Create form */}
      <div className="rounded-2xl p-6" style={getCardStyle(isLight)}>
        <h3 className={`font-bold mb-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>Create Internal Security User</h3>
        <p className={`text-xs mb-5 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Accounts not linked to Okta — authenticated with email + password.</p>
        <form onSubmit={handleCreate} className="space-y-3">
          {[['Name','text','name','Full name'],['Email','email','email','user@example.com'],['Password','password','password','Min 6 characters']].map(([label,type,field,ph]) => (
            <div key={field}>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">{label}</label>
              <input type={type} value={form[field]} placeholder={ph}
                onChange={e => setForm(f => ({...f,[field]:e.target.value}))}
                className="w-full rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none"
                style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)}/>
            </div>
          ))}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">Role</label>
            <select value={form.role} onChange={e => setForm(f => ({...f,role:e.target.value}))}
              className="w-full rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none"
              style={getInputStyle(isLight)}>
              {ROLE_ORDER.map(r => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          {msg.text && <p className={`text-xs ${msg.ok?'text-emerald-400':'text-red-400'}`}>{msg.ok?'✓':' ⚠'} {msg.text}</p>}
          <button type="submit" disabled={saving}
            className="w-full py-2.5 rounded-xl font-bold text-white text-sm transition-all hover:opacity-90"
            style={{ background: saving?'rgba(6,182,212,0.3)':'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
            {saving ? 'Creating…' : 'Create Internal Security User'}
          </button>
        </form>
      </div>

      {/* Local users list */}
      <div className="rounded-2xl overflow-hidden" style={getCardStyle(isLight)}>
        <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">Internal Security Accounts</span>
          <span className="text-[10px] text-slate-600">{localUsers.length} users</span>
        </div>
        {loading ? <div className="py-10 flex justify-center"><div className="w-5 h-5 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin"/></div>
         : localUsers.length === 0 ? <div className="py-10 text-center text-slate-600 text-sm">No internal security users yet.</div>
         : <div className="divide-y divide-white/5">
            {localUsers.map(u => (
              <div key={u.id} className="px-4 py-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  style={{ background:'rgba(251,191,36,0.2)', color:'#fbbf24', border:'1px solid rgba(251,191,36,0.3)' }}>
                  {(u.name||u.email)[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-medium truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{u.name}</p>
                  <p className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>{u.email}</p>
                </div>
                <RoleBadge role={u.role}/>
                <button onClick={() => handleResetPassword(u)} className="text-[10px] font-bold px-2 py-1 rounded-lg transition-colors" style={{ background: 'rgba(6,182,212,0.12)', color: '#0891b2', border: '1px solid rgba(6,182,212,0.24)' }} title="Reset password">Reset Password</button>
                <button onClick={() => handleDelete(u.id, u.name)} className="text-slate-600 hover:text-red-400 text-xs transition-colors ml-2" title="Delete">✕</button>
              </div>
            ))}
          </div>}
      </div>
    </div>
  );
}

// ── Courses tab ──────────────────────────────────────────────────────────────
const ACCENT_COLORS_PREVIEW = { '#06b6d4':'Cyan','#f97316':'Orange','#7c3aed':'Violet','#10b981':'Emerald','#f59e0b':'Amber','#f43f5e':'Rose','#3b82f6':'Blue','#6366f1':'Indigo' };
// Process documents are administered in their own library, so course metadata only offers these categories.
const COURSE_CATEGORIES = [
  { id: 'product', label: 'Product' },
  { id: 'technology', label: 'Technology' },
];
const COURSE_CATEGORY_STYLES = {
  product: { color: '#10b981', bg: 'rgba(16,185,129,0.12)', border: 'rgba(16,185,129,0.24)' },
  technology: { color: '#06b6d4', bg: 'rgba(6,182,212,0.12)', border: 'rgba(6,182,212,0.24)' },
};
const normalizeCourseCategory = (value) => COURSE_CATEGORIES.some(option => option.id === value) ? value : 'technology';
const getSelectOptionStyle = (L) => ({ background: L ? '#ffffff' : '#0f172a', color: L ? '#0f172a' : '#f8fafc' });

const PLATFORM_ROUTES = { 'devops-loop': '/devops-loop', 'ai-quest': '/ai-quest' };
const courseRoute = (slug) => PLATFORM_ROUTES[slug] || `/c/${slug}`;

function CoursesTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const navigate = useNavigate();
  const [courses, setCourses]   = useState([]);
  const [users, setUsers]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm]         = useState({ title:'', slug:'', tagline:'', emoji:'📚', accentColor:'#06b6d4', category:'technology' });
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm]   = useState({});
  const [dragId, setDragId]       = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [moderatorCourseId, setModeratorCourseId] = useState(null);
  const [moderatorSelection, setModeratorSelection] = useState([]);
  const [moderatorSaving, setModeratorSaving] = useState(false);
  const [backuping, setBackuping] = useState(false);
  const [backupResult, setBackupResult] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [d, userList] = await Promise.all([api.get('/courses-api'), api.get('/admin/users')]);
      const sorted = Array.isArray(d)
        ? [...d].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
        : [];
      setCourses(sorted);
      setUsers(Array.isArray(userList) ? userList : []);
    }
    catch (e) {
      const msg = e?.message || 'Failed to load courses';
      const is401 = e?.status === 401 || msg.toLowerCase().includes('token') || msg.toLowerCase().includes('expired');
      setError(is401 ? 'Session expired — please log out and log back in.' : msg);
    }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const autoSlug = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.slug.trim()) return;
    setSaving(true);
    try {
      const maxOrder = courses.reduce((m, c) => Math.max(m, c.order ?? 0), -1);
      const c = await api.post('/courses-api', { ...form, order: maxOrder + 1 });
      setCourses(p => [...p, c]);
      setCreating(false);
      setForm({ title:'', slug:'', tagline:'', emoji:'📚', accentColor:'#06b6d4', category:'technology' });
    } catch (e) { setError(e?.message || 'Create failed'); }
    finally { setSaving(false); }
  };

  const deleteCourse = async (id, title) => {
    if (!confirm(`Delete course "${title}" and ALL its content?`)) return;
    try {
      const result = await api.delete(`/courses-api/${id}`);
      setCourses(p => p.filter(c => c.id !== id));
      if (result?.backup) setBackupResult(result.backup);
    }
    catch (e) { alert(e?.message || 'Delete failed'); }
  };

  const takeDatabaseBackup = async () => {
    setBackuping(true);
    setBackupResult(null);
    try {
      const result = await api.post('/admin/db-backups', { label: 'manual-admin' });
      setBackupResult(result?.backup || null);
    } catch (e) {
      alert(e?.message || 'Backup failed');
    } finally {
      setBackuping(false);
    }
  };

  const toggleStatus = async (c) => {
    const next = c.status === 'live' ? 'coming-soon' : 'live';
    try {
      const updated = await api.put(`/courses-api/${c.id}`, { status: next });
      setCourses(p => p.map(x => x.id === c.id ? { ...x, status: next } : x));
    } catch (e) { alert(e?.message || 'Update failed'); }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditForm({ title: c.title, tagline: c.tagline || '', emoji: c.emoji || '📚', accentColor: c.accentColor || '#06b6d4', description: c.description || '', category: normalizeCourseCategory(c.category) });
  };

  const saveEdit = async (id) => {
    try {
      setError('');
      const updated = await api.put(`/courses-api/${id}`, editForm);
      setCourses(p => p.map(c => c.id === id ? { ...c, ...updated } : c));
      setEditingId(null);
    } catch (e) { setError(e?.message || 'Update failed'); }
  };

  const handleDrop = async (targetId) => {
    if (!dragId || dragId === targetId) { setDragId(null); setDragOverId(null); return; }
    const list = [...courses];
    const from = list.findIndex(c => c.id === dragId);
    const to   = list.findIndex(c => c.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    const reordered = list.map((c, i) => ({ ...c, order: i }));
    setCourses(reordered);
    setDragId(null); setDragOverId(null);
    try { await api.put('/courses-api/reorder', { orders: reordered.map(c => ({ id: c.id, order: c.order })) }); } catch {}
  };

  const weekCount = c => c._count?.weeks ?? c.weeks?.length ?? 0;
  const modCount  = c => c.weeks?.reduce((a, w) => a + (w.modules?.length || 0), 0) ?? 0;
  const categoryMeta = (category) => COURSE_CATEGORY_STYLES[normalizeCourseCategory(category)] || COURSE_CATEGORY_STYLES.technology;

  const openModerators = async (course) => {
    setModeratorCourseId(course.id);
    setModeratorSelection(course.moderatorIds || []);
    try {
      const data = await api.get(`/courses-api/${course.slug}/moderators`);
      setModeratorSelection(data.moderatorIds || []);
    } catch (e) {
      alert(e?.message || 'Failed to load moderators');
    }
  };

  const saveModerators = async (course) => {
    setModeratorSaving(true);
    try {
      const data = await api.put(`/courses-api/${course.slug}/moderators`, { moderatorIds: moderatorSelection });
      setCourses(prev => prev.map(item => item.id === course.id ? { ...item, moderatorIds: data.moderatorIds || [] } : item));
      setModeratorCourseId(null);
    } catch (e) {
      alert(e?.message || 'Failed to save moderators');
    } finally {
      setModeratorSaving(false);
    }
  };

  const toggleModerator = (userId) => {
    setModeratorSelection(prev => prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]);
  };

  const selectedModeratorNames = (course) => {
    const ids = course.moderatorIds || [];
    return users.filter(user => ids.includes(user.id)).map(user => user.name || user.email);
  };

  return (
    <>
      <div className="flex items-center justify-between mb-5">
        <div>
          <h3 className={`font-orbitron text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Manage Courses</h3>
          <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-600'}`}>Create and edit courses visible in the Course Hub</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={takeDatabaseBackup} disabled={backuping}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50"
            style={{ background: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.05)', border: isLight ? '1px solid rgba(100,116,139,0.22)' : '1px solid rgba(255,255,255,0.10)', color: isLight ? '#0f172a' : '#e2e8f0' }}>
            {backuping ? 'Backing up…' : 'DB Backup'}
          </button>
          <button onClick={() => { setCreating(v => !v); setError(''); }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white"
            style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
            {creating ? 'Cancel' : '+ New Course'}
          </button>
        </div>
      </div>

      {backupResult && (
        <div className="flex items-center gap-3 rounded-xl px-4 py-3 mb-4 text-sm"
          style={{ background: isLight ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.25)' }}>
          <span className="text-emerald-500">✓</span>
          <div className="flex-1 min-w-0">
            <p className={`font-semibold ${isLight ? 'text-slate-900' : 'text-emerald-300'}`}>Database backup created</p>
            <p className={`text-[11px] truncate ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>{backupResult.fileName}</p>
          </div>
        </div>
      )}

      {creating && (
        <form onSubmit={handleCreate} className="rounded-2xl p-5 mb-6 space-y-4" style={getCardStyle(isLight)}>
          <h4 className={`text-sm font-bold mb-3 ${isLight ? 'text-slate-900' : 'text-white'}`}>New Course</h4>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Title *</label>
              <input value={form.title}
                onChange={e => setForm(p => ({ ...p, title: e.target.value, slug: autoSlug(e.target.value) }))}
                placeholder="IBM Cloud Security" required
                className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)} />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Slug (URL) *</label>
              <input value={form.slug}
                onChange={e => setForm(p => ({ ...p, slug: autoSlug(e.target.value) }))}
                placeholder="ibm-cloud-security" required
                className="w-full rounded-xl px-3 py-2 text-sm font-mono text-white focus:outline-none" style={getInputStyle(isLight)} />
              <p className="text-[10px] text-slate-700 mt-0.5">URL: /c/{form.slug || 'slug'}</p>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Tagline</label>
              <input value={form.tagline}
                onChange={e => setForm(p => ({ ...p, tagline: e.target.value }))}
                placeholder="Short subtitle"
                className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)} />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Emoji</label>
              <input value={form.emoji} maxLength={4}
                onChange={e => setForm(p => ({ ...p, emoji: e.target.value }))}
                className="w-full rounded-xl px-3 py-2 text-2xl text-center text-white focus:outline-none" style={getInputStyle(isLight)} />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Category</label>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)}>
                {COURSE_CATEGORIES.map(option => <option key={option.id} value={option.id} style={getSelectOptionStyle(isLight)}>{option.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-2">Accent Color</label>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ACCENT_COLORS_PREVIEW).map(([c, label]) => (
                <button key={c} type="button" onClick={() => setForm(p => ({ ...p, accentColor: c }))}
                  className="w-6 h-6 rounded-full border-2 transition-all"
                  style={{ background: c, borderColor: form.accentColor===c?'#fff':'transparent', transform: form.accentColor===c?'scale(1.25)':'scale(1)' }}
                  title={label} />
              ))}
            </div>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button type="submit" disabled={saving || !form.title.trim()}
            className="px-6 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-40"
            style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
            {saving ? 'Creating…' : 'Create Course'}
          </button>
        </form>
      )}

      {/* All courses — unified list */}
      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-3">All Courses <span className="text-slate-700 font-normal normal-case">(drag to reorder)</span></p>
      {error && !creating && (
        <div className="flex items-center gap-3 rounded-xl px-4 py-3 mb-3 text-sm" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)' }}>
          <span className="text-red-400">⚠</span>
          <span className="text-red-300 flex-1">{error}</span>
          <button onClick={load} className="text-[10px] font-bold text-cyan-400 hover:text-cyan-300 border border-cyan-500/30 rounded-lg px-2 py-1">Retry</button>
        </div>
      )}
      <div className="rounded-2xl overflow-hidden" style={getCardStyle(isLight)}>
        {loading
          ? <div className="py-12 flex justify-center"><div className="w-6 h-6 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin"/></div>
          : courses.length === 0 && !error
            ? <div className="py-12 text-center text-slate-600 text-sm">No courses yet. Click "+ New Course" to create one.</div>
            : <div className="divide-y divide-white/5">
                {courses.map(c => (
                  <div key={c.id}
                    draggable
                    onDragStart={e => { setDragId(c.id); e.dataTransfer.effectAllowed = 'move'; }}
                    onDragOver={e => { e.preventDefault(); setDragOverId(c.id); }}
                    onDrop={e => { e.preventDefault(); handleDrop(c.id); }}
                    onDragEnd={() => { setDragId(null); setDragOverId(null); }}
                    className={`transition-all ${dragOverId === c.id ? 'ring-1 ring-cyan-400' : ''} ${dragId === c.id ? 'opacity-40' : ''}`}
                  >
                    {editingId === c.id ? (
                      <div className="p-4 space-y-3" style={{ background: 'rgba(6,182,212,0.04)' }}>
                        <div className="grid sm:grid-cols-3 gap-3">
                          <div className="sm:col-span-2">
                            <label className="text-[10px] text-slate-600 block mb-1">Title</label>
                            <input value={editForm.title} onChange={e => setEditForm(p => ({...p, title: e.target.value}))}
                              className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)} />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-600 block mb-1">Emoji</label>
                            <input value={editForm.emoji} maxLength={4} onChange={e => setEditForm(p => ({...p, emoji: e.target.value}))}
                              className="w-full rounded-xl px-3 py-2 text-2xl text-center text-white focus:outline-none" style={getInputStyle(isLight)} />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="text-[10px] text-slate-600 block mb-1">Tagline</label>
                            <input value={editForm.tagline} onChange={e => setEditForm(p => ({...p, tagline: e.target.value}))}
                              className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)} />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-600 block mb-1">Accent Color</label>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {Object.entries(ACCENT_COLORS_PREVIEW).map(([col]) => (
                                <button key={col} type="button" onClick={() => setEditForm(p => ({...p, accentColor: col}))}
                                  className="w-5 h-5 rounded-full border-2 transition-all"
                                  style={{ background: col, borderColor: editForm.accentColor===col?'#fff':'transparent' }} />
                              ))}
                            </div>
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-600 block mb-1">Category</label>
                            <select value={editForm.category || 'technology'} onChange={e => setEditForm(p => ({...p, category: e.target.value}))}
                              className="w-full rounded-xl px-3 py-2 text-sm text-white focus:outline-none" style={getInputStyle(isLight)}>
                              {COURSE_CATEGORIES.map(option => <option key={option.id} value={option.id} style={getSelectOptionStyle(isLight)}>{option.label}</option>)}
                            </select>
                          </div>
                          <div className="sm:col-span-3">
                            <label className="text-[10px] text-slate-600 block mb-1">Description</label>
                            <textarea value={editForm.description} rows={2} onChange={e => setEditForm(p => ({...p, description: e.target.value}))}
                              className="w-full rounded-xl px-3 py-2 text-sm text-white resize-none focus:outline-none" style={getInputStyle(isLight)} />
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => saveEdit(c.id)}
                            className="px-4 py-1.5 rounded-xl text-xs font-bold text-white"
                            style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>Save</button>
                          <button onClick={() => setEditingId(null)} className="px-4 py-1.5 rounded-xl text-xs text-slate-500 hover:text-slate-300">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors">
                        <span className="text-slate-600 cursor-grab text-sm select-none">⠿</span>
                        <span className="text-xl">{c.emoji || '📚'}</span>
                        <div className="flex-1 min-w-0">
                          <p className={`text-sm font-semibold truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>{c.title}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <code className="text-[10px] text-slate-600">{courseRoute(c.slug)}</code>
                            <span className="text-slate-700">·</span>
                            <span className="text-[10px] text-slate-600">{weekCount(c)} wk · {modCount(c)} mod</span>
                          </div>
                        </div>
                        <span className="text-[10px] px-2.5 py-1 rounded-full font-bold border"
                          style={{ background: categoryMeta(c.category).bg, color: categoryMeta(c.category).color, borderColor: categoryMeta(c.category).border }}>
                          {COURSE_CATEGORIES.find(option => option.id === normalizeCourseCategory(c.category))?.label || 'Technology'}
                        </span>
                        {/* Status toggle */}
                        <button onClick={() => toggleStatus(c)}
                          className={`text-[10px] px-2.5 py-1 rounded-full font-bold border transition-all hover:scale-105 ${c.status === 'live' ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/20' : 'text-slate-500 bg-slate-700/20 border-slate-600/20 hover:text-amber-400 hover:border-amber-400/30'}`}
                          title="Click to toggle Live/Coming Soon">
                          {c.status === 'live' ? '● LIVE' : '○ COMING SOON'}
                        </button>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button onClick={() => startEdit(c)}
                            className="text-[10px] px-2.5 py-1 rounded-lg text-slate-500 hover:text-slate-200 border border-white/8 hover:border-white/20 transition-all">
                            ✎ Info
                          </button>
                          <button onClick={() => openModerators(c)}
                            className="text-[10px] px-2.5 py-1 rounded-lg text-cyan-300 hover:text-cyan-100 border border-cyan-500/20 hover:border-cyan-400/40 transition-all">
                            Moderators
                          </button>
                          <button onClick={() => navigate(`/admin/courses/${c.slug}/edit`)}
                            className="text-[10px] px-3 py-1 rounded-lg font-bold text-white"
                            style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
                            Edit Content
                          </button>
                          <button onClick={() => deleteCourse(c.id, c.title)}
                            className="text-slate-700 hover:text-red-400 transition-colors px-1 py-1 rounded hover:bg-red-500/10">
                            ✕
                          </button>
                        </div>
                      </div>
                    )}
                    {moderatorCourseId === c.id && (
                      <div className="px-4 pb-4 pt-1 border-t border-white/5" style={{ background: 'rgba(34,211,238,0.03)' }}>
                        <div className="flex items-center justify-between gap-3 mb-3">
                          <div>
                            <p className={`text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Course Moderators</p>
                            <p className="text-[11px] text-slate-500">Assigned users can edit only this course.</p>
                          </div>
                          <div className="text-[11px] text-slate-500">{moderatorSelection.length} selected</div>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                          {users.map(user => {
                            const checked = moderatorSelection.includes(user.id);
                            return (
                              <label key={user.id} className={`flex items-start gap-3 rounded-xl px-3 py-2 border cursor-pointer transition-all ${checked ? 'border-cyan-400/40 bg-cyan-500/10' : 'border-white/8 hover:border-white/16'}`}>
                                <input type="checkbox" checked={checked} onChange={() => toggleModerator(user.id)} className="mt-0.5 accent-cyan-400" />
                                <span className="min-w-0">
                                  <span className="block text-xs font-semibold text-white truncate">{user.name || user.email}</span>
                                  <span className="block text-[10px] text-slate-500 truncate">{user.email} · {user.role}</span>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between gap-3 mt-3">
                          <p className="text-[11px] text-slate-500 truncate">Current: {selectedModeratorNames({ moderatorIds: moderatorSelection }).join(', ') || 'No moderators assigned'}</p>
                          <div className="flex gap-2 flex-shrink-0">
                            <button onClick={() => setModeratorCourseId(null)} className="px-3 py-1.5 rounded-xl text-xs text-slate-500 hover:text-slate-300">Cancel</button>
                            <button onClick={() => saveModerators(c)} disabled={moderatorSaving} className="px-4 py-1.5 rounded-xl text-xs font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
                              {moderatorSaving ? 'Saving…' : 'Save Moderators'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
        }
      </div>
    </>
  );
}

// ── Authentication Realm tab ──────────────────────────────────────────────────
const EMPTY_CONFIG = { enabled:true, realmName:'', description:'', issuer:'', clientId:'', clientSecret:'', scopes:'openid profile email groups', jwksUri:'', authorizationEndpoint:'', tokenEndpoint:'', userinfoEndpoint:'', endSessionEndpoint:'', managerClaim:'manager', managerIdClaim:'managerId', oktaApiToken:'' };

function AuthRealmTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [cfg, setCfg]           = useState(EMPTY_CONFIG);
  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [msg, setMsg]           = useState({ text:'', ok:true });
  const [showSecret, setShowSecret] = useState(false);

  useEffect(() => {
    (async () => {
      try { const d = await api.get('/admin/oidc-config'); setCfg(c => ({...c,...d})); }
      catch {}
      finally { setLoading(false); }
    })();
  }, []);

  const discover = async () => {
    if (!cfg.issuer) { setMsg({ text:'Enter issuer URL first', ok:false }); return; }
    setDiscovering(true); setMsg({ text:'', ok:true });
    try {
      const d = await api.post('/admin/oidc-config/discover', { issuer: cfg.issuer });
      setCfg(c => ({ ...c, ...d }));
      setMsg({ text:'Endpoints discovered successfully', ok:true });
    } catch(err) { setMsg({ text: err?.message || 'Discovery failed', ok:false }); }
    finally { setDiscovering(false); }
  };

  const save = async (e) => {
    e.preventDefault(); setSaving(true); setMsg({ text:'', ok:true });
    try { await api.put('/admin/oidc-config', cfg); setMsg({ text:'Configuration saved. Restart the backend to apply.', ok:true }); }
    catch(err) { setMsg({ text: err?.message || 'Save failed', ok:false }); }
    finally { setSaving(false); }
  };

  const Field = ({ label, field, type='text', placeholder='', hint='' }) => (
    <div>
      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">{label}</label>
      <input type={type} value={cfg[field]||''} placeholder={placeholder}
        onChange={e => setCfg(c => ({...c,[field]:e.target.value}))}
        className="w-full rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none"
        style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)}/>
      {hint && <p className="text-[10px] text-slate-600 mt-0.5">{hint}</p>}
    </div>
  );

  if (loading) return <div className="py-20 flex justify-center"><div className="w-6 h-6 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin"/></div>;

  return (
    <form onSubmit={save} className="max-w-2xl space-y-6">
      {/* Realm info */}
      <div className="rounded-2xl p-6 space-y-4" style={getCardStyle(isLight)}>
        <h3 className={`font-bold text-base ${isLight ? 'text-slate-900' : 'text-white'}`}>Authentication Realm</h3>
        <Field label="Realm Name *" field="realmName" placeholder="HCL Learning Hub"/>
        <Field label="Description" field="description" placeholder="HCL Okta SSO Authentication"/>
        <div className="flex items-center gap-3">
          <input type="checkbox" id="oidcEnabled" checked={!!cfg.enabled} onChange={e => setCfg(c => ({...c,enabled:e.target.checked}))} className="w-4 h-4 accent-cyan-400"/>
          <label htmlFor="oidcEnabled" className="text-sm text-slate-300">Enable SSO login for this realm</label>
        </div>
      </div>

      {/* OpenID Provider */}
      <div className="rounded-2xl p-6 space-y-4" style={getCardStyle(isLight)}>
        <h3 className={`font-bold text-base ${isLight ? 'text-slate-900' : 'text-white'}`}>OpenID Provider &amp; Client Identity</h3>
        <Field label="Client ID *" field="clientId" placeholder="enter the client id"/>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">Client Secret</label>
          <div className="relative">
            <input type={showSecret?'text':'password'} value={cfg.clientSecret||''} placeholder="enter the client secret"
              onChange={e => setCfg(c => ({...c,clientSecret:e.target.value}))}
              className="w-full rounded-xl px-3 py-2.5 pr-20 text-sm text-white placeholder-slate-600 focus:outline-none"
              style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)}/>
            <button type="button" onClick={() => setShowSecret(s => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-500 hover:text-slate-300">
              {showSecret?'HIDE':'SHOW'}
            </button>
          </div>
          <p className="text-[10px] text-slate-600 mt-0.5">PKCE does not require a client secret..</p>
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">Issuer *</label>
          <div className="flex gap-2">
            <input type="url" value={cfg.issuer||''} placeholder="https://hcl-software.oktapreview.com/oauth2/default"
              onChange={e => setCfg(c => ({...c,issuer:e.target.value}))}
              className="flex-1 rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none"
              style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)}/>
            <button type="button" onClick={discover} disabled={discovering}
              className="px-4 py-2 rounded-xl font-bold text-sm transition-all"
              style={{ background:'rgba(6,182,212,0.2)', border:'1px solid rgba(6,182,212,0.4)', color:'#67e8f9', minWidth:'100px' }}>
              {discovering ? '…' : 'Discover'}
            </button>
          </div>
        </div>
        <Field label="Scopes" field="scopes" placeholder="openid profile email groups"/>
      </div>

      {/* OpenID Endpoints */}
      <div className="rounded-2xl p-6 space-y-4" style={getCardStyle(isLight)}>
        <h3 className={`font-bold text-base ${isLight ? 'text-slate-900' : 'text-white'}`}>OpenID Endpoints <span className="text-[10px] font-normal text-slate-500 ml-1">(auto-filled by Discover)</span></h3>
        <Field label="JWKS URI *"               field="jwksUri"               placeholder="https://…/v1/keys"/>
        <Field label="Authorization Endpoint *"  field="authorizationEndpoint" placeholder="https://…/v1/authorize"/>
        <Field label="Token Endpoint *"          field="tokenEndpoint"          placeholder="https://…/v1/token"/>
        <Field label="Userinfo Endpoint *"       field="userinfoEndpoint"       placeholder="https://…/v1/userinfo"/>
        <Field label="End Session Endpoint"      field="endSessionEndpoint"     placeholder="https://…/v1/logout"/>
      </div>

      {/* Manager claims */}
      <div className="rounded-2xl p-6 space-y-4" style={getCardStyle(isLight)}>
        <h3 className={`font-bold text-base ${isLight ? 'text-slate-900' : 'text-white'}`}>Manager Claim Mapping</h3>
        <p className="text-[11px] text-slate-500">If Okta returns manager in the userinfo endpoint these claim names are used. If no claims are found, the Okta Management API (below) is used as fallback.</p>
        <Field label="Manager Email Claim" field="managerClaim"   placeholder="manager"   hint="Userinfo claim that carries the learner's manager email"/>
        <Field label="Manager ID Claim"    field="managerIdClaim" placeholder="managerId" hint="Userinfo claim for manager employee ID or email"/>
      </div>

      {/* Okta Management API */}
      <div className="rounded-2xl p-6 space-y-4" style={getCardStyle(isLight)}>
        <h3 className={`font-bold text-base ${isLight ? 'text-slate-900' : 'text-white'}`}>Okta Management API <span className="text-[10px] font-normal text-amber-500 ml-1">Required for bulk manager sync</span></h3>
        <p className="text-[11px] text-slate-500 leading-relaxed">Generate a Read-Only API token from your Okta Admin Console → Security → API → Tokens. This allows the server to call <code className="text-amber-400">/api/v1/users/&#123;id&#125;/manager</code> to automatically assign managers — even without OIDC claim mapping.</p>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-1">Okta API Token</label>
          <input type="password" value={cfg.oktaApiToken||''} placeholder="SSWS 00abc123... (Read-only scope)"
            onChange={e => setCfg(c => ({...c,oktaApiToken:e.target.value}))}
            className="w-full rounded-xl px-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none"
            style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)}/>
          <p className="text-[10px] text-slate-600 mt-0.5">Okta Admin → Security → API → Tokens → Create Token. Prefix &quot;SSWS &quot; is added automatically.</p>
        </div>
      </div>

      {msg.text && (
        <p className={`text-sm ${msg.ok?'text-emerald-400':'text-red-400'} px-1`}>{msg.ok?'✓':'⚠'} {msg.text}</p>
      )}

      <button type="submit" disabled={saving}
        className="px-8 py-3 rounded-xl font-bold text-white text-sm transition-all hover:opacity-90"
        style={{ background: saving?'rgba(6,182,212,0.3)':'linear-gradient(135deg,#06b6d4,#7c3aed)', boxShadow: saving?'none':'0 0 20px rgba(6,182,212,0.3)' }}>
        {saving ? 'Saving…' : 'Save Configuration'}
      </button>
    </form>
  );
}

// ── Help Settings tab ────────────────────────────────────────────────────────
const HELP_KEYS = [
  { key: 'help.instructor.name',          label: 'Global Moderator Name',        placeholder: 'Raghavendra B' },
  { key: 'help.instructor.title',         label: 'Global Moderator Title',       placeholder: 'AI Transformation Moderator · HCL Software' },
  { key: 'help.instructor.email',         label: 'Global Moderator Email',       placeholder: 'raghavendrab@hcl-software.com' },
  { key: 'help.spaces.generic.url',       label: 'General Help Space URL',       placeholder: 'https://chat.google.com/room/...' },
  { key: 'help.spaces.generic.name',      label: 'General Help Space Name',      placeholder: 'HCL Software — General Help Space' },
  { key: 'help.spaces.generic.hint',      label: 'General Help Space Hint',      placeholder: 'Any generic issues, login problems, or platform questions' },
];

function HelpSettingsTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  // Keep a dedicated loading gate here because this tab fetches both global settings and the
  // dynamic course list before the course-specific help editor can render safely.
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState({});
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [courseDraft, setCourseDraft] = useState({});
  const [saving, setSaving]   = useState(null);
  const [msg, setMsg]         = useState({ text: '', ok: true });

  useEffect(() => {
    Promise.all([api.get('/settings'), api.get('/courses-api')]).then(([settings, courseList]) => {
      const globalSettings = settings || {};
      setValues(globalSettings);
      const list = (Array.isArray(courseList) ? courseList : []).map(course => {
        const prefix = course.slug === 'ai-quest' ? 'aiQuest' : course.slug === 'devops-loop' ? 'devops' : 'generic';
        const platformDefaults = course.slug === 'ai-quest'
          ? { url: 'https://chat.google.com/room/AAQAKyozwQ8?cls=7', name: 'HCL Software Support AI Hackathon 2026', hint: 'AI Quest questions, quests, curriculum & workshops' }
          : course.slug === 'devops-loop'
          ? { url: 'https://chat.google.com/room/AAAA0fg_fTQ?cls=7', name: 'DevOps Loop Support', hint: 'DevOps Loop questions, installation, quests & curriculum' }
          : { url: 'https://chat.google.com/room/AAAAE-llN3w?cls=7', name: 'HCL Software — General Help Space', hint: 'Any generic issues, login problems, or platform questions' };
        return {
          ...course,
          instructorName: course.instructorName || globalSettings['help.instructor.name'] || 'Raghavendra B',
          instructorEmail: course.instructorEmail || globalSettings['help.instructor.email'] || 'raghavendrab@hcl-software.com',
          helpSpaceUrl: course.helpSpaceUrl || globalSettings[`help.spaces.${prefix}.url`] || platformDefaults.url,
          helpSpaceName: course.helpSpaceName || globalSettings[`help.spaces.${prefix}.name`] || platformDefaults.name,
          helpSpaceHint: course.helpSpaceHint || globalSettings[`help.spaces.${prefix}.hint`] || platformDefaults.hint,
        };
      });
      setCourses(list);
      if (list.length) {
        setSelectedCourseId(list[0].id);
        setCourseDraft(list[0]);
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  const selectCourse = (id) => {
    const next = courses.find(course => course.id === id);
    setSelectedCourseId(id);
    setCourseDraft(next || {});
  };

  const saveCourse = async () => {
    if (!selectedCourseId) return;
    setSaving(`course:${selectedCourseId}`);
    try {
      const updated = await api.put(`/courses-api/${selectedCourseId}`, {
        instructorName: courseDraft.instructorName || '',
        instructorEmail: courseDraft.instructorEmail || '',
        helpSpaceUrl: courseDraft.helpSpaceUrl || '',
        helpSpaceName: courseDraft.helpSpaceName || '',
        helpSpaceHint: courseDraft.helpSpaceHint || '',
      });
      setCourses(previous => previous.map(course => course.id === updated.id ? { ...course, ...updated } : course));
      setCourseDraft(previous => ({ ...previous, ...updated }));
      setMsg({ text: 'Course Help Session saved!', ok: true });
      setTimeout(() => setMsg({ text: '', ok: true }), 2500);
    } catch (e) { setMsg({ text: e?.message || 'Save failed', ok: false }); }
    finally { setSaving(null); }
  };

  const save = async (key) => {
    setSaving(key);
    try {
      await api.put(`/settings/${encodeURIComponent(key)}`, { value: values[key] ?? '' });
      setMsg({ text: 'Saved!', ok: true });
      setTimeout(() => setMsg({ text: '', ok: true }), 2000);
    } catch (e) { setMsg({ text: e?.message || 'Save failed', ok: false }); }
    finally { setSaving(null); }
  };

  const saveAll = async () => {
    setSaving('all');
    try {
      await Promise.all(HELP_KEYS.map(({ key }) =>
        api.put(`/settings/${encodeURIComponent(key)}`, { value: values[key] ?? '' })
      ));
      setMsg({ text: 'All settings saved!', ok: true });
      setTimeout(() => setMsg({ text: '', ok: true }), 2500);
    } catch (e) { setMsg({ text: e?.message || 'Save failed', ok: false }); }
    finally { setSaving(null); }
  };

  if (loading) return <div className="py-16 flex justify-center"><div className="w-6 h-6 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin"/></div>;

  const sections = [
    { title: 'Instructor', keys: HELP_KEYS.slice(0, 3) },
    { title: 'General Help Space', keys: HELP_KEYS.slice(3, 6) },
  ];
  const selectedCourseName = courses.find(course => course.id === selectedCourseId)?.title || 'Course';
  const courseField = (key) => e => setCourseDraft(previous => ({ ...previous, [key]: e.target.value }));

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className={`font-orbitron text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Help Session Settings</h3>
          <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-600'}`}>Instructor contact info and Google Chat Space links shown in the Help Session modal</p>
        </div>
        <button onClick={saveAll} disabled={saving === 'all'}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-40"
          style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
          {saving === 'all' ? 'Saving…' : 'Save All'}
        </button>
      </div>
      {msg.text && (
        <div className={`mb-4 px-4 py-2.5 rounded-xl text-xs font-semibold ${msg.ok ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25' : 'bg-red-500/10 text-red-400 border border-red-500/25'}`}>
          {msg.text}
        </div>
      )}
      <div className="space-y-5">
        {sections.map(sec => (
          <div key={sec.title} className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
            <h4 className={`text-xs font-bold ${isLight ? 'text-slate-800' : 'text-white'}`}>{sec.title}</h4>
            {sec.keys.map(({ key, label, placeholder }) => (
              <div key={key}>
                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">{label}</label>
                <div className="flex gap-2">
                  <input
                    value={values[key] ?? ''}
                    onChange={e => setValues(p => ({ ...p, [key]: e.target.value }))}
                    placeholder={placeholder}
                    className="flex-1 rounded-xl px-3 py-2 text-sm text-white placeholder-slate-700 focus:outline-none"
                    style={getInputStyle(isLight)}
                  />
                  <button onClick={() => save(key)} disabled={saving === key}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-40 flex-shrink-0"
                    style={{ background: 'rgba(6,182,212,0.15)', border: '1px solid rgba(6,182,212,0.3)', color: '#67e8f9' }}>
                    {saving === key ? '…' : 'Save'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
        <div className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
          <div>
            <h4 className={`text-xs font-bold ${isLight ? 'text-slate-800' : 'text-white'}`}>Course Help Sessions</h4>
            <p className="text-[11px] text-slate-600 mt-1">Each course has its own moderator and support space. New courses appear here automatically.</p>
          </div>
          {courses.length ? (
            <>
              <select value={selectedCourseId} onChange={e => selectCourse(e.target.value)}
                className="w-full rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none" style={getInputStyle(isLight)}>
                {courses.map(course => <option key={course.id} value={course.id}>{course.emoji || '📚'} {course.title}</option>)}
              </select>
              <div className="grid sm:grid-cols-2 gap-4">
                {[
                  ['instructorName', 'Moderator Name', 'e.g. John Smith'],
                  ['instructorEmail', 'Moderator Email', 'john@example.com'],
                  ['helpSpaceUrl', 'Chat Space URL', 'https://chat.google.com/room/...'],
                  ['helpSpaceName', 'Chat Space Display Name', `${selectedCourseName} Support`],
                  ['helpSpaceHint', 'Chat Space Hint', `${selectedCourseName} questions, labs & quests`],
                ].map(([key, label, placeholder]) => <label key={key} className={key === 'helpSpaceUrl' || key === 'helpSpaceHint' ? 'sm:col-span-2' : ''}>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">{label}</span>
                  <input value={courseDraft[key] || ''} onChange={courseField(key)} placeholder={placeholder}
                    className="w-full rounded-xl px-3 py-2 text-sm text-white placeholder-slate-700 focus:outline-none" style={getInputStyle(isLight)} />
                </label>)}
              </div>
              <button onClick={saveCourse} disabled={saving === `course:${selectedCourseId}`}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-40"
                style={{ background: 'rgba(6,182,212,0.15)', border: '1px solid rgba(6,182,212,0.3)', color: '#67e8f9' }}>
                {saving === `course:${selectedCourseId}` ? 'Saving…' : `Save ${selectedCourseName} Help`}
              </button>
            </>
          ) : <p className="text-xs text-slate-500">No courses have been created yet.</p>}
        </div>
      </div>
    </div>
  );
}

function McpIntegrationTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const sampleConfig = JSON.stringify({
    servers: {
      'hcl-learning-hub-mcp': {
        type: 'stdio',
        command: 'node',
        args: ['${workspaceFolder:AI-Quest}/scripts/mcp-course-server.mjs'],
        env: {
          HCL_HUB_API_URL: 'http://127.0.0.1:4000',
          HCL_HUB_EMAIL: '${input:hclHubEmail}',
          HCL_HUB_PASSWORD: '${input:hclHubPassword}',
        },
      },
    },
    inputs: [
      { id: 'hclHubEmail', type: 'promptString', description: 'Learning Hub local-account email' },
      { id: 'hclHubPassword', type: 'promptString', description: 'Learning Hub local-account password', password: true },
    ],
  }, null, 2);
  const toolGroups = [
    {
      title: 'Course tools',
      items: ['List and get courses', 'List topics and quests', 'List moderators (admin)', 'Create and update courses'],
    },
    {
      title: 'Curriculum tools',
      items: ['Create and update weeks', 'Create and update modules', 'Create and update topics, resources, and quests'],
    },
  ];

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className={`font-orbitron text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>MCP Integration</h3>
            <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Manage VM courses from VS Code through the local MCP bridge and existing authenticated API.</p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-full"
            style={{ background: 'rgba(245,158,11,0.14)', border: '1px solid rgba(245,158,11,0.28)', color: '#f59e0b' }}>
            Local bridge available
          </span>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Connection modes</p>
            <h4 className={`mt-2 text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>VS Code + MCP client</h4>
          </div>
          <ol className={`space-y-2 text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
            <li>1. Open VS Code and install an MCP-capable extension or GitHub Copilot MCP support.</li>
            <li>2. Open this repository and start hcl-learning-hub-mcp in the MCP servers view.</li>
            <li>3. Confirm the local backend is running on port 4000, then enter your Learning Hub local-account email and password when prompted.</li>
            <li>4. Use the course and curriculum tools according to your API permissions.</li>
          </ol>
        </div>

        <div className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Browser sign-in</p>
            <h4 className={`mt-2 text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Not yet available for MCP</h4>
          </div>
          <p className={`text-sm leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Browser-based OAuth requires a deployed HTTP MCP endpoint, OAuth discovery and client registration, token validation, and API role checks. The local bridge currently uses local-account prompts instead of SSO.</p>
          <div className="rounded-xl p-3 border" style={{ background: isLight ? 'rgba(236,254,255,0.9)' : 'rgba(34,211,238,0.05)', borderColor: isLight ? 'rgba(8,145,178,0.18)' : 'rgba(34,211,238,0.18)' }}>
            <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-cyan-300'}`}>Recommended controls</p>
            <p className={`mt-2 text-xs leading-relaxed ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>The API enforces administrator or assigned-moderator permissions. Delete and moderator assignment tools are not exposed by this bridge.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {toolGroups.map(group => (
          <div key={group.title} className="rounded-2xl p-5" style={getCardStyle(isLight)}>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>{group.title}</p>
            <ul className={`mt-3 space-y-2 text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              {group.items.map(item => <li key={item}>{item}</li>)}
            </ul>
          </div>
        ))}
      </div>

      <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
        <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Sample `.vscode/mcp.json`</p>
        <pre className={`mt-3 rounded-xl p-4 text-xs overflow-x-auto ${isLight ? 'bg-slate-950 text-cyan-100' : 'bg-black/40 text-cyan-100'}`}>{sampleConfig}</pre>
      </div>
    </div>
  );
}

function DeploymentTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [status, setStatus] = useState(null);
  const [upgradePreview, setUpgradePreview] = useState(null);
  const [rollbackPreview, setRollbackPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [versionDraft, setVersionDraft] = useState('');
  const [rollbackVersion, setRollbackVersion] = useState('');

  const loadRollbackPreview = useCallback(async (version) => {
    if (!version) { setRollbackPreview(null); return; }
    const data = await api.get(`/admin/deployment/rollback-preview?version=${encodeURIComponent(version)}`);
    setRollbackPreview(data);
  }, []);

  const refresh = useCallback(async (preferredRollbackVersion = '') => {
    setLoading(true);
    setError('');
    try {
      const [nextStatus, nextUpgradePreview] = await Promise.all([
        api.get('/admin/deployment/status'),
        api.get('/admin/deployment/upgrade-preview'),
      ]);
      setStatus(nextStatus);
      setUpgradePreview(nextUpgradePreview);
      const availableUpgradeOptions = nextStatus?.upgradeOptions || [];
      setVersionDraft(current => availableUpgradeOptions.some(option => option.value === current)
        ? current
        : (availableUpgradeOptions[0]?.value || nextStatus?.suggestedVersion || ''));
      const fallbackRollbackVersion = preferredRollbackVersion
        || (nextStatus?.rollbackOptions || []).find(option => option.available)?.value
        || '';
      setRollbackVersion(fallbackRollbackVersion);
      if (fallbackRollbackVersion) await loadRollbackPreview(fallbackRollbackVersion);
      else setRollbackPreview(null);
    } catch (e) {
      setError(e?.message || 'Failed to load deployment details');
    } finally {
      setLoading(false);
    }
  }, [loadRollbackPreview]);

  useEffect(() => { refresh(); }, [refresh]);

  const startUpgrade = async () => {
    if (!versionDraft.trim()) return;
    if (!window.confirm(`Start upgrade to version ${versionDraft}? The app may briefly restart during deployment.`)) return;
    try {
      const result = await api.post('/admin/deployment/upgrade', { version: versionDraft.trim() });
      setActionMessage(`Upgrade started for version ${versionDraft}. Log file: ${result.logFile}`);
    } catch (e) {
      setActionMessage(e?.message || 'Upgrade could not be started');
    }
  };

  const startRollback = async () => {
    if (!rollbackVersion.trim()) return;
    if (!window.confirm(`Rollback to version ${rollbackVersion}? The app may briefly restart during rollback.`)) return;
    try {
      const result = await api.post('/admin/deployment/rollback', { version: rollbackVersion.trim() });
      setActionMessage(`Rollback started for version ${rollbackVersion}. Log file: ${result.logFile}`);
    } catch (e) {
      setActionMessage(e?.message || 'Rollback could not be started');
    }
  };

  const upgradeOptions = status?.upgradeOptions || [];
  const rollbackOptions = status?.rollbackOptions || [];
  const selectedUpgrade = upgradeOptions.find(option => option.value === versionDraft) || null;
  const repoCommits = upgradePreview?.upgradeSummary?.incomingCommits || [];
  const rollbackCommits = rollbackPreview?.rollbackSummary?.commitsToRemove || [];

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className={`font-orbitron text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Deployment Control</h3>
          <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>View current application version, compare incoming code and backup changes, and trigger upgrade or rollback.</p>
        </div>
        <button onClick={() => refresh(rollbackVersion)}
          className="px-4 py-2 rounded-xl text-xs font-bold transition-all"
          style={{ background: isLight ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.05)', border: isLight ? '1px solid rgba(100,116,139,0.22)' : '1px solid rgba(255,255,255,0.10)', color: isLight ? '#0f172a' : '#e2e8f0' }}>
          Refresh Preview
        </button>
      </div>

      {error && <div className="rounded-xl px-4 py-3 text-sm text-red-400 border border-red-500/25 bg-red-500/10">{error}</div>}
      {actionMessage && <div className="rounded-xl px-4 py-3 text-sm border" style={{ background: isLight ? 'rgba(6,182,212,0.08)' : 'rgba(6,182,212,0.10)', borderColor: 'rgba(6,182,212,0.25)', color: isLight ? '#155e75' : '#67e8f9' }}>{actionMessage}</div>}

      {loading ? <div className="py-16 flex justify-center"><div className="w-6 h-6 border-2 border-white/20 border-t-cyan-400 rounded-full animate-spin" /></div> : <>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-600'}`}>Current version</p>
            <p className={`mt-2 text-3xl font-black ${isLight ? 'text-slate-900' : 'text-white'}`}>{status?.currentVersion || '5'}</p>
            <p className={`mt-2 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Current commit: {status?.currentRelease?.currentShortCommit || upgradePreview?.git?.currentShortCommit || 'unknown'}</p>
          </div>
          <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-600'}`}>Repo update status</p>
            <p className={`mt-2 text-2xl font-black ${upgradePreview?.hasCodeUpdates ? 'text-emerald-400' : isLight ? 'text-slate-900' : 'text-white'}`}>{upgradePreview?.git?.remoteAhead || 0} incoming commit{upgradePreview?.git?.remoteAhead === 1 ? '' : 's'}</p>
            <p className={`mt-2 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>{upgradePreview?.git?.branch ? `Branch ${upgradePreview.git.branch} · remote ${upgradePreview.git.remoteShortCommit || 'unknown'}` : (upgradePreview?.git?.error || 'Git preview unavailable')}</p>
          </div>
          <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
            <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-600'}`}>Latest database backup</p>
            <p className={`mt-2 text-sm font-bold break-all ${isLight ? 'text-slate-900' : 'text-white'}`}>{status?.latestBackup?.fileName || 'No backup found'}</p>
            <p className={`mt-2 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>{upgradePreview?.hasNewerBackup ? 'Newer backup is available for the next upgrade.' : 'Current release already points to the latest known backup.'}</p>
          </div>
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <div className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Upgrade Preview</h4>
                <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Checks remote repo commits and the newest DB dump before you upgrade.</p>
              </div>
            </div>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Upgrade to version</span>
              <select value={versionDraft} onChange={e => setVersionDraft(e.target.value)} className="w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none" style={getInputStyle(isLight)}>
                <option value="" style={getSelectOptionStyle(isLight)}>Select an approved version</option>
                {upgradeOptions.map(option => (
                  <option key={option.value} value={option.value} style={getSelectOptionStyle(isLight)}>{option.label}</option>
                ))}
              </select>
            </label>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(16,185,129,0.18)' : 'rgba(16,185,129,0.18)', background: isLight ? 'rgba(240,253,244,0.9)' : 'rgba(16,185,129,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-emerald-300'}`}>What this upgrade brings</p>
              {selectedUpgrade?.notes?.length ? <ul className={`mt-2 space-y-1 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{selectedUpgrade.notes.map((note, index) => <li key={index}>{note}</li>)}</ul> : repoCommits.length ? <ul className={`mt-2 space-y-1 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{repoCommits.map((commit, index) => <li key={index}>{commit}</li>)}</ul> : <p className={`mt-2 text-xs ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>No release notes or newer repo commits were detected.</p>}
            </div>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(8,145,178,0.18)' : 'rgba(34,211,238,0.18)', background: isLight ? 'rgba(236,254,255,0.9)' : 'rgba(34,211,238,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-cyan-300'}`}>Backup source for upgrade</p>
              <p className={`mt-2 text-xs break-all ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{status?.latestBackup?.filePath || 'No backup dump found.'}</p>
            </div>
            <button onClick={startUpgrade} disabled={!versionDraft}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg,#06b6d4,#7c3aed)' }}>
              Start Upgrade
            </button>
          </div>

          <div className="rounded-2xl p-5 space-y-4" style={getCardStyle(isLight)}>
            <div>
              <h4 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Rollback Preview</h4>
              <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Shows which version you return to, which commits will be removed, and which backup will be restored.</p>
            </div>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-widest text-slate-600 block mb-1">Rollback target version</span>
              <select value={rollbackVersion} onChange={async e => { const value = e.target.value; setRollbackVersion(value); await loadRollbackPreview(value); }}
                className="w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none" style={getInputStyle(isLight)}>
                <option value="" style={getSelectOptionStyle(isLight)}>Select a recorded version</option>
                {rollbackOptions.map(option => (
                  <option key={`${option.value}-${option.label}`} value={option.value} disabled={!option.available} style={getSelectOptionStyle(isLight)}>{option.label}{option.available ? '' : ' · unavailable on VM'}</option>
                ))}
              </select>
            </label>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(245,158,11,0.18)' : 'rgba(245,158,11,0.18)', background: isLight ? 'rgba(255,251,235,0.95)' : 'rgba(245,158,11,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-amber-300'}`}>What this rollback removes</p>
              {rollbackCommits.length ? <ul className={`mt-2 space-y-1 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{rollbackCommits.map((commit, index) => <li key={index}>{commit}</li>)}</ul> : <p className={`mt-2 text-xs ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>No commit delta was detected for the selected rollback target.</p>}
            </div>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(99,102,241,0.18)' : 'rgba(99,102,241,0.18)', background: isLight ? 'rgba(238,242,255,0.95)' : 'rgba(99,102,241,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-indigo-300'}`}>Rollback source</p>
              <p className={`mt-2 text-xs break-all ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{rollbackPreview?.targetRelease?.filePath || rollbackPreview?.targetArchive?.filePath || 'No rollback source selected yet.'}</p>
              {!rollbackPreview?.targetRelease?.filePath && rollbackPreview?.targetArchive?.sourceDirectory ? <p className={`mt-2 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Archive snapshot: {rollbackPreview.targetArchive.sourceDirectory}</p> : null}
            </div>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(59,130,246,0.18)' : 'rgba(59,130,246,0.18)', background: isLight ? 'rgba(239,246,255,0.95)' : 'rgba(59,130,246,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-sky-300'}`}>Rollback release notes</p>
              {rollbackPreview?.rollbackSummary?.releaseNotes?.length ? <ul className={`mt-2 space-y-1 text-xs ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{rollbackPreview.rollbackSummary.releaseNotes.map((note, index) => <li key={index}>{note}</li>)}</ul> : <p className={`mt-2 text-xs ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>No release notes recorded for this rollback target.</p>}
            </div>
            <div className="rounded-xl border p-3" style={{ borderColor: isLight ? 'rgba(239,68,68,0.18)' : 'rgba(239,68,68,0.18)', background: isLight ? 'rgba(254,242,242,0.95)' : 'rgba(239,68,68,0.05)' }}>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-slate-900' : 'text-red-300'}`}>Backup restored during rollback</p>
              <p className={`mt-2 text-xs break-all ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{rollbackPreview?.restoreBackup?.filePath || 'No restore dump selected yet.'}</p>
            </div>
            <button onClick={startRollback} disabled={!rollbackVersion}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg,#f97316,#ef4444)' }}>
              Start Rollback
            </button>
          </div>
        </div>
      </>}
    </div>
  );
}

// ── Process Documents Tab ─────────────────────────────────────────────────────
const PRESET_DOCS = [
  { title: 'Team Meeting Notes', description: 'Decisions and policy updates from team meetings. Includes Sev1 response time changes (20 min) and other process decisions.', url: 'https://docs.google.com/document/d/1FH9Tmj05UW2u2ZcdvZwIu0WWYSFnxm23lCQqRnEru9I/edit', icon: 'clipboard-list', tags: 'Sev1, Response Time, Policy', knowledgeText: 'Severity 1 (Sev1) case response time is 20 minutes. This was reduced from the previous 45-minute expectation. Source: Team Meeting Notes.' },
  { title: 'Escalation Template', description: 'Standard template for escalating support cases (EscalationTemplate 2.0 / 3.0). Used by the HCLSupp-UC-WW team.', url: 'https://drive.google.com/drive/folders/1AwTOzsgWksWWzarQnYRGogGUiaM0wTgz', icon: 'life-buoy', tags: 'Escalation, Case Management', knowledgeText: 'Escalation template documents guide how to properly escalate support cases. Versions include EscalationTemplate_2.0 and EscalationTemplate_3.0. Used internally by the HCL support team.' },
  { title: 'Self Sufficiency Goal', description: 'Team self-sufficiency objectives and milestones for HCLSupp-UC-WW.', url: 'https://drive.google.com/drive/folders/0APzJPw6PlX9RUk9PVA', icon: 'target', tags: 'Goals, Self-Sufficiency', knowledgeText: 'The Self Sufficiency Goal document outlines the team targets for handling support cases independently without escalation.' },
  { title: 'UCD Training Schedule', description: 'Training schedule for UrbanCode Deploy (UCD) team members.', url: 'https://drive.google.com/drive/folders/0APzJPw6PlX9RUk9PVA', icon: 'calendar-days', tags: 'Training, UCD, Schedule', knowledgeText: 'UCD_Training_Schedule contains the planned training sessions and schedule for the UrbanCode Deploy support team.' },
  { title: 'Cloud Native Platform', description: 'Reference documents and processes for Cloud Native Platform support.', url: 'https://drive.google.com/drive/folders/0APzJPw6PlX9RUk9PVA', icon: 'cloud', tags: 'Cloud Native, Platform', knowledgeText: 'Cloud Native Platform process documents cover support and operational processes for cloud-native deployments.' },
];

const EMPTY_FORM = {
  title: '', description: '', url: '', icon: 'file-text', tags: '', knowledgeText: '', order: 0,
  visibility: 'TEAM_ONLY', teamId: '', isRestricted: false, isArchived: false,
};
const EMPTY_TEAM_FORM = { name: '', oktaGroup: '', driveFolderId: '' };

function ProcessTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [docs, setDocs]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing]   = useState(null);
  const [form, setForm]         = useState(EMPTY_FORM);
  const [saving, setSaving]     = useState(false);
  const [msg, setMsg]           = useState({ text: '', ok: true });
  const [teams, setTeams]       = useState([]);
  const [teamsOpen, setTeamsOpen] = useState(false);
  const [teamEditingId, setTeamEditingId] = useState(null);
  const [teamForm, setTeamForm] = useState(EMPTY_TEAM_FORM);
  const [teamMessage, setTeamMessage] = useState('');
  const [membersOpenTeamId, setMembersOpenTeamId] = useState(null);
  const [membersByTeam, setMembersByTeam] = useState({});
  const [memberUsers, setMemberUsers] = useState([]);
  const [memberSelection, setMemberSelection] = useState({});
  const [memberError, setMemberError] = useState('');
  const [membershipBusy, setMembershipBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [documents, configuredTeams] = await Promise.all([api.get('/admin/process-docs'), api.get('/admin/teams')]);
      setDocs(documents);
      setTeams(configuredTeams);
    }
    catch (err) { setError(err?.message || 'Failed to load process documents'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = (preset = null) => {
    setEditing(null);
    setForm(preset ? { ...EMPTY_FORM, ...preset } : { ...EMPTY_FORM });
    setMsg({ text: '', ok: true });
    setFormOpen(true);
  };

  const openEdit = (doc) => {
    setEditing(doc);
    setForm({
      ...EMPTY_FORM, title: doc.title, description: doc.description || '', url: doc.url,
      icon: getProcessDocumentIconKey(doc.icon, doc.title, doc.tags), tags: doc.tags || '', knowledgeText: doc.knowledgeText || '',
      order: doc.order || 0, visibility: 'TEAM_ONLY', teamId: doc.teamId || '',
      isRestricted: Boolean(doc.isRestricted), isArchived: Boolean(doc.isArchived),
    });
    setMsg({ text: '', ok: true });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.url.trim()) { setMsg({ text: 'Title and URL are required.', ok: false }); return; }
    if (!form.teamId) { setMsg({ text: 'Select a team before saving this document.', ok: false }); return; }
    setSaving(true); setMsg({ text: '', ok: true });
    try {
      if (editing) {
        const updated = await api.put(`/admin/process-docs/${editing.id}`, { ...form, visibility: 'TEAM_ONLY', order: Number(form.order) || 0 });
        setDocs(prev => prev.map(d => d.id === editing.id ? updated : d));
        setMsg({ text: 'Document updated.', ok: true });
      } else {
        const created = await api.post('/admin/process-docs', { ...form, visibility: 'TEAM_ONLY', order: Number(form.order) || 0 });
        setDocs(prev => [...prev, created]);
        setMsg({ text: 'Document added.', ok: true });
      }
      setFormOpen(false);
      setEditing(null);
    } catch (err) { setMsg({ text: err?.message || 'Save failed', ok: false }); }
    finally { setSaving(false); }
  };

  const handleDelete = async (doc) => {
    if (!confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/admin/process-docs/${doc.id}`);
      setDocs(prev => prev.filter(d => d.id !== doc.id));
    } catch (err) { alert(err?.message || 'Delete failed'); }
  };

  const alreadyAdded = (preset) => docs.some(d => d.url === preset.url || d.title === preset.title);
  const editTeam = team => {
    setTeamEditingId(team?.id || null);
    setTeamForm(team ? {
      name: team.name, oktaGroup: team.oktaGroup || '',
      driveFolderId: team.driveFolderId || '',
    } : { ...EMPTY_TEAM_FORM });
    setTeamMessage('');
  };
  const saveTeam = async event => {
    event.preventDefault();
    setTeamMessage('');
    try {
      const data = Object.fromEntries(Object.entries(teamForm).map(([key, value]) => [key, value.trim() || null]));
      const saved = teamEditingId
        ? await api.put(`/admin/teams/${teamEditingId}`, data)
        : await api.post('/admin/teams', data);
      setTeams(previous => teamEditingId
        ? previous.map(team => team.id === saved.id ? { ...team, ...saved } : team)
        : [...previous, saved].sort((a, b) => a.name.localeCompare(b.name)));
      setTeamEditingId(null);
      setTeamForm({ ...EMPTY_TEAM_FORM });
      setTeamMessage('Team saved. New Okta memberships take effect at the user’s next sign-in.');
    } catch (err) { setTeamMessage(err?.message || 'Could not save team'); }
  };
  const deleteTeam = async team => {
    if (!confirm(`Delete team "${team.name}"? Its documents will become admin-only and its memberships will be removed.`)) return;
    try {
      await api.delete(`/admin/teams/${team.id}`);
      setTeams(previous => previous.filter(item => item.id !== team.id));
      setDocs(previous => previous.map(doc => doc.teamId === team.id ? { ...doc, teamId: null, team: null } : doc));
      setMembersByTeam(previous => {
        const next = { ...previous };
        delete next[team.id];
        return next;
      });
      if (membersOpenTeamId === team.id) setMembersOpenTeamId(null);
      if (form.teamId === team.id) setForm(previous => ({ ...previous, teamId: null }));
      setTeamMessage('Team deleted. Its unassigned documents are now visible only to administrators.');
    } catch (err) { setTeamMessage(err?.message || 'Could not delete team'); }
  };
  const toggleTeamMembers = async teamId => {
    if (membersOpenTeamId === teamId) {
      setMembersOpenTeamId(null);
      setMemberError('');
      return;
    }
    setMembersOpenTeamId(teamId);
    setMemberError('');
    try {
      const [members, users] = await Promise.all([
        api.get(`/admin/teams/${teamId}/members`),
        memberUsers.length ? Promise.resolve(memberUsers) : api.get('/admin/users'),
      ]);
      setMembersByTeam(previous => ({ ...previous, [teamId]: members }));
      if (!memberUsers.length) setMemberUsers(users.filter(user => user.role !== 'ADMIN'));
    } catch (err) { setMemberError(err?.message || 'Could not load team learners'); }
  };
  const addTeamMember = async teamId => {
    const userId = memberSelection[teamId];
    if (!userId) return;
    setMembershipBusy(true);
    setMemberError('');
    try {
      const member = await api.post(`/admin/teams/${teamId}/members`, { userId });
      setMembersByTeam(previous => ({ ...previous, [teamId]: [...(previous[teamId] || []).filter(item => item.id !== member.id), member] }));
      setMemberSelection(previous => ({ ...previous, [teamId]: '' }));
      setTeams(previous => previous.map(team => team.id === teamId
        ? { ...team, _count: { ...team._count, memberships: (team._count?.memberships || 0) + 1 } }
        : team));
    } catch (err) { setMemberError(err?.message || 'Could not add learner to team'); }
    finally { setMembershipBusy(false); }
  };
  const removeTeamMember = async (teamId, member) => {
    setMembershipBusy(true);
    setMemberError('');
    try {
      await api.delete(`/admin/teams/${teamId}/members/${member.id}`);
      setMembersByTeam(previous => ({ ...previous, [teamId]: (previous[teamId] || []).filter(item => item.id !== member.id) }));
      setTeams(previous => previous.map(team => team.id === teamId
        ? { ...team, _count: { ...team._count, memberships: Math.max(0, (team._count?.memberships || 0) - 1) } }
        : team));
    } catch (err) { setMemberError(err?.message || 'Could not remove learner from team'); }
    finally { setMembershipBusy(false); }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className={`text-[11px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>AI Knowledge Base</p>
          <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>AI Help only retrieves reviewed documents visible to the signed-in user’s team. Team-only documents are never shared across teams.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setTeamsOpen(value => !value)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all"
            style={{ background: 'rgba(6,182,212,0.10)', border: '1px solid rgba(6,182,212,0.25)', color: isLight ? '#0e7490' : '#67e8f9' }}>
            <Users size={13} /> Teams ({teams.length})
          </button>
          <button onClick={() => openNew()}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white transition-all"
            style={{ background: 'linear-gradient(135deg,#f97316,#ea580c)' }}>
            <Plus size={14} /> Add Document
          </button>
        </div>
      </div>

      {teamsOpen && <section className="rounded-2xl border p-4 space-y-4" style={getCardStyle(isLight)}>
        <div>
          <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>Team access and learner membership</h3>
          <p className="mt-1 text-xs text-slate-500">Team membership controls which process documents learners can see, and one learner may belong to multiple teams. Add learners manually below; Okta group mapping is optional and syncs at sign-in when configured.</p>
        </div>
        <form onSubmit={saveTeam} className="grid gap-3 md:grid-cols-2">
          {[
            ['name', 'Team name', 'e.g. DevOps Deploy (UrbanCode)'],
            ['oktaGroup', 'Okta learner group (optional)', 'Exact group name from the groups claim'],
            ['driveFolderId', 'Google Drive folder ID (optional)', 'Folder ID only; document links remain permission-protected in Drive'],
          ].map(([field, label, placeholder]) => <label key={field} className={`block text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>
            {label}
            <input required={field === 'name'} value={teamForm[field]} onChange={event => setTeamForm(previous => ({ ...previous, [field]: event.target.value }))}
              placeholder={placeholder} maxLength={field === 'name' ? 120 : field === 'driveFolderId' ? 300 : 200}
              className={`mt-1.5 w-full rounded-xl px-3 py-2 text-sm normal-case font-normal ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} />
          </label>)}
          <div className="flex items-center gap-2 md:col-span-2">
            <button type="submit" className="rounded-xl px-4 py-2 text-xs font-bold text-white" style={{ background: 'linear-gradient(135deg,#0891b2,#0e7490)' }}>{teamEditingId ? 'Save Team' : 'Add Team'}</button>
            {teamEditingId && <button type="button" onClick={() => editTeam(null)} className="rounded-xl px-3 py-2 text-xs">Cancel</button>}
            {teamMessage && <p role="status" className="text-xs text-cyan-600">{teamMessage}</p>}
          </div>
        </form>
        <div className="space-y-2">
          {teams.map(team => <div key={team.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3" style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)' }}>
            <div className="min-w-0 flex-1">
              <p className={`text-xs font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{team.name}</p>
              <p className="mt-1 text-[10px] text-slate-500">Okta group: {team.oktaGroup || 'not mapped'} · {team._count?.memberships ?? 0} members · {team._count?.processDocuments ?? docs.filter(doc => doc.teamId === team.id).length} documents</p>
            </div>
            {team.driveFolderId && <span className="max-w-52 truncate text-[10px] text-slate-500">Drive: {team.driveFolderId}</span>}
            <button type="button" onClick={() => toggleTeamMembers(team.id)} className="rounded-lg border border-cyan-500/25 px-2.5 py-1.5 text-[10px] font-semibold text-cyan-600 hover:bg-cyan-500/10">
              {membersOpenTeamId === team.id ? 'Hide learners' : 'Manage learners'}
            </button>
            <button type="button" onClick={() => editTeam(team)} className="rounded-lg p-2 text-slate-500 hover:text-cyan-500" aria-label={`Edit ${team.name}`}><Pencil size={13} /></button>
            <button type="button" onClick={() => deleteTeam(team)} className="rounded-lg p-2 text-slate-500 hover:text-red-500" aria-label={`Delete ${team.name}`}><Trash2 size={13} /></button>
            {membersOpenTeamId === team.id && <div className="w-full border-t pt-3" style={{ borderColor: isLight ? '#e2e8f0' : 'rgba(255,255,255,0.08)' }}>
              <form onSubmit={event => { event.preventDefault(); addTeamMember(team.id); }} className="flex flex-wrap gap-2">
                <select value={memberSelection[team.id] || ''} onChange={event => setMemberSelection(previous => ({ ...previous, [team.id]: event.target.value }))}
                  aria-label={`Select learner for ${team.name}`} className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-xs ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)}>
                  <option value="">Select a learner to add…</option>
                  {memberUsers.filter(user => !(membersByTeam[team.id] || []).some(member => member.id === user.id)).map(user => (
                    <option key={user.id} value={user.id}>{user.name || user.email} · {user.email} ({ROLE_LABELS[user.role] || user.role})</option>
                  ))}
                </select>
                <button type="submit" disabled={!memberSelection[team.id] || membershipBusy} className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Add learner</button>
              </form>
              {memberError && <p role="alert" className="mt-2 text-xs text-red-500">{memberError}</p>}
              <div className="mt-3 space-y-2">
                {(membersByTeam[team.id] || []).map(member => <div key={member.id} className="flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: isLight ? '#f8fafc' : 'rgba(255,255,255,0.03)' }}>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>{member.name || member.email}</p>
                    <p className="truncate text-[10px] text-slate-500">{member.email} · {member.source === 'OKTA' ? 'Okta group' : 'Manual assignment'}</p>
                  </div>
                  <button type="button" disabled={membershipBusy} onClick={() => removeTeamMember(team.id, member)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50" aria-label={`Remove ${member.name || member.email} from ${team.name}`}>
                    <X size={13} />
                  </button>
                </div>)}
                {!memberError && (membersByTeam[team.id] || []).length === 0 && <p className="text-[11px] text-slate-500">No learners assigned yet.</p>}
              </div>
            </div>}
          </div>)}
          {teams.length === 0 && <p className="text-xs text-slate-500">No teams configured. Until a team is added and mapped, new team-only documents are admin-only.</p>}
        </div>
      </section>}

      {error && <div className="rounded-xl px-4 py-3 text-sm text-red-400 border border-red-500/25 bg-red-500/10">{error}</div>}

      {/* Quick-add presets */}
      {PRESET_DOCS.some(p => !alreadyAdded(p)) && (
        <div className="rounded-2xl p-4 border" style={{ background: isLight ? 'rgba(249,115,22,0.06)' : 'rgba(249,115,22,0.08)', borderColor: 'rgba(249,115,22,0.22)' }}>
          <p className={`text-[10px] font-bold uppercase tracking-widest mb-3 ${isLight ? 'text-orange-700' : 'text-orange-400'}`}>Quick-add from Drive folder</p>
          <div className="flex flex-wrap gap-2">
            {PRESET_DOCS.filter(p => !alreadyAdded(p)).map(p => (
              <button key={p.title} onClick={() => openNew(p)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all hover:opacity-90"
                style={{ background: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.06)', border: isLight ? '1px solid rgba(249,115,22,0.3)' : '1px solid rgba(249,115,22,0.25)', color: isLight ? '#9a3412' : '#fdba74' }}>
                <ProcessDocumentIcon icon={p.icon} title={p.title} tags={p.tags} size={14} /> {p.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Document list */}
      {loading ? (
        <div className="py-16 flex justify-center"><div className="w-6 h-6 border-2 border-white/20 border-t-orange-400 rounded-full animate-spin" /></div>
      ) : docs.length === 0 ? (
        <div className="rounded-2xl p-12 text-center border border-dashed" style={{ borderColor: isLight ? 'rgba(100,116,139,0.3)' : 'rgba(255,255,255,0.08)' }}>
          <FileText size={28} className="text-slate-500 mx-auto mb-3" />
          <p className={`text-sm ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>No process documents yet.</p>
          <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-600'}`}>Use "Quick-add" above or click "Add Document" to get started.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {docs.map(doc => (
            <div key={doc.id} className="rounded-2xl p-4 flex items-start gap-4" style={getCardStyle(isLight)}>
              <div className={`mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${isLight ? 'bg-orange-50 text-orange-700' : 'bg-orange-500/10 text-orange-300'}`}>
                <ProcessDocumentIcon icon={doc.icon} title={doc.title} tags={doc.tags} size={20} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{doc.title}</p>
                  <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 text-[9px] font-semibold text-cyan-600">
                    {doc.team?.name || 'Admin only'}
                  </span>
                  {doc.tags && doc.tags.split(',').filter(Boolean).map(tag => (
                    <span key={tag.trim()} className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ background: 'rgba(249,115,22,0.14)', border: '1px solid rgba(249,115,22,0.28)', color: '#f97316' }}>{tag.trim()}</span>
                  ))}
                </div>
                {doc.description && <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{doc.description}</p>}
                {doc.knowledgeText && (
                  <div className="mt-2 rounded-lg px-3 py-2 text-[11px] leading-relaxed" style={{ background: isLight ? 'rgba(249,115,22,0.07)' : 'rgba(249,115,22,0.08)', color: isLight ? '#7c2d12' : '#fdba74' }}>
                    <span className="font-bold">AI Knowledge: </span>{doc.knowledgeText.slice(0, 180)}{doc.knowledgeText.length > 180 ? '…' : ''}
                  </div>
                )}
                <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-cyan-500 hover:text-cyan-400 mt-2">
                  <ExternalLink size={11} /> {doc.url.replace(/^https?:\/\//, '').slice(0, 60)}…
                </a>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button onClick={() => openEdit(doc)} className={`p-2 rounded-lg transition-colors ${isLight ? 'hover:bg-slate-100 text-slate-500 hover:text-slate-700' : 'hover:bg-white/5 text-slate-600 hover:text-slate-300'}`}><Pencil size={14} /></button>
                <button onClick={() => handleDelete(doc)} className="p-2 rounded-lg transition-colors hover:bg-red-500/10 text-slate-600 hover:text-red-400"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}>
          <div className="w-full max-w-2xl rounded-2xl overflow-hidden" style={{ background: isLight ? '#ffffff' : '#0f172a', border: isLight ? '1px solid rgba(100,116,139,0.2)' : '1px solid rgba(255,255,255,0.1)' }}>
            <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: isLight ? 'rgba(148,163,184,0.2)' : 'rgba(255,255,255,0.08)' }}>
              <p className={`font-bold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>{editing ? 'Edit Document' : 'Add Process Document'}</p>
              <button onClick={() => setFormOpen(false)} className="text-slate-500 hover:text-slate-300 transition-colors"><X size={18} /></button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid sm:grid-cols-[180px_1fr] gap-4 items-start">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">Icon</label>
                  <div className="flex items-center gap-2">
                    <div className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${isLight ? 'bg-orange-50 text-orange-700' : 'bg-orange-500/10 text-orange-300'}`}>
                      <ProcessDocumentIcon icon={form.icon} title={form.title} tags={form.tags} size={20} />
                    </div>
                    <select value={form.icon} onChange={event => setForm(previous => ({ ...previous, icon: event.target.value }))}
                      aria-label="Process document icon" className={`min-w-0 flex-1 rounded-xl px-2 py-2 text-xs ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)}>
                      {PROCESS_ICON_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">Title *</label>
                  <input value={form.title} onChange={e => setForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Escalation Template" className={`w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">Document URL *</label>
                <input value={form.url} onChange={e => setForm(p => ({ ...p, url: e.target.value }))} placeholder="https://docs.google.com/..." type="url" className={`w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">Description</label>
                <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={2} placeholder="Short description shown on the card" className={`w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none resize-none ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">Tags (comma-separated)</label>
                <input value={form.tags} onChange={e => setForm(p => ({ ...p, tags: e.target.value }))} placeholder="e.g. Escalation, Policy, Sev1" className={`w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
              </div>
              <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600">
                Team (required)
                <select value={form.teamId || ''} required onChange={event => setForm(previous => ({ ...previous, teamId: event.target.value }))}
                  className={`mt-1.5 w-full rounded-xl px-3 py-2.5 text-sm font-normal normal-case ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)}>
                  <option value="">Select a team…</option>
                  {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-500">
                  <input type="checkbox" checked={form.isRestricted} onChange={event => setForm(previous => ({ ...previous, isRestricted: event.target.checked }))} />
                  Restricted (administrators only)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-500">
                  <input type="checkbox" checked={form.isArchived} onChange={event => setForm(previous => ({ ...previous, isArchived: event.target.checked }))} />
                  Archived
                </label>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">AI Knowledge Text</label>
                <p className="text-[10px] text-slate-500 mb-1.5">Paste key facts, policy text, or Q&amp;A summaries that the AI tutor should learn. The AI will use this to answer questions in Help mode.</p>
                <textarea value={form.knowledgeText} onChange={e => setForm(p => ({ ...p, knowledgeText: e.target.value }))} rows={5} placeholder="e.g. Severity 1 response time is 20 minutes. The escalation template includes fields for: case ID, severity, description, impact, steps taken..." className={`w-full rounded-xl px-3 py-2.5 text-sm focus:outline-none resize-none font-mono ${isLight ? 'text-slate-900' : 'text-white'}`} style={getInputStyle(isLight)} onFocus={onFocus} onBlur={getOnBlur(isLight)} />
              </div>
              {msg.text && <p className={`text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
              <div className="flex gap-3 pt-2">
                <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={{ background: 'linear-gradient(135deg,#f97316,#ea580c)' }}>{saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Document'}</button>
                <button type="button" onClick={() => setFormOpen(false)} className={`px-5 py-2.5 rounded-xl text-sm transition-colors ${isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'}`}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main AdminPanel ───────────────────────────────────────────────────────────
const PRIMARY_TABS = [
  { id:'courses',         label:'Courses',              Icon: BookOpen,      description:'Manage course metadata, moderators, and course content entry points.' },
  { id:'process-docs',   label:'Process',              Icon: FileText,      description:'Manage team process documents, policies, and AI-readable knowledge entries.' },
  { id:'deployment',      label:'Deployment',           Icon: Rocket,        description:'Review backups, rollback targets, and deployment support actions.' },
  { id:'learner-tracker', label:'Learner Tracker',      Icon: GraduationCap, description:'Track learner, team, and manager progress across courses.' },
  { id:'help-settings',   label:'Help Settings',        Icon: Settings,      description:'Configure global and course-specific help contact details.' },
];

const AUTH_TABS = [
  { id:'okta-users',  label:'Okta Users',           Icon: Users,     description:'Manage Okta-sourced users, roles, manager sync, and transfers.' },
  { id:'local-users', label:'Internal Security',    Icon: UserCog,   description:'Create and maintain internal password-based users for the platform.' },
  { id:'auth-realm',  label:'Authentication Realm', Icon: KeyRound,  description:'Configure the Okta/OIDC realm and management API access used by sign-in.' },
];

// ── VidFlow integration tab ─────────────────────────────────────────────────
function VidFlowIntegrationTab() {
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [config, setConfig]   = useState(null);
  const [draft, setDraft]     = useState({ enabled: false, endpoint: '', name: 'VidFlow — Script to Screen' });
  const [saving, setSaving]   = useState(false);
  const [saved, setSaved]     = useState(false);
  const [error, setError]     = useState('');
  const [status, setStatus]   = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    api.get('/vidflow/config').then(cfg => {
      setConfig(cfg);
      setDraft({ enabled: cfg.enabled, endpoint: cfg.endpoint, name: cfg.name });
    }).catch(err => setError(err?.message || 'Failed to load VidFlow config'));
  }, []);

  const change = (field, value) => { setDraft(d => ({ ...d, [field]: value })); setSaved(false); setStatus(null); setError(''); };

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setError(''); setSaved(false);
    try {
      const result = await api.put('/vidflow/config', draft);
      setConfig(result);
      setDraft({ enabled: result.enabled, endpoint: result.endpoint, name: result.name });
      setStatus(null);
      setSaved(true);
    } catch (err) { setError(err?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const checkStatus = async () => {
    setChecking(true); setStatus(null);
    try {
      const result = await api.get('/vidflow/status');
      setStatus(result);
    } catch (err) { setStatus({ reachable: false, message: err?.message || 'Check failed' }); }
    finally { setChecking(false); }
  };

  const inputClass = `w-full rounded-lg px-3 py-2.5 text-sm focus:outline-none disabled:opacity-40 ${isLight ? 'text-slate-900 bg-white border border-slate-300' : 'text-white bg-space-950 border border-white/20'}`;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className={`font-orbitron text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>VidFlow — Script to Screen</h3>
            <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-500'}`}>Connect the AI-powered video generator to the Learning Hub. Generates narrated MP4 videos from scripts using Google TTS, Gemini AI scenes, and Pexels stock footage.</p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded-full"
            style={{ background: 'rgba(124,58,237,0.14)', border: '1px solid rgba(124,58,237,0.28)', color: '#a78bfa' }}>
            External App
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
          {[
            ['📝 Script → MP4', 'Text script to full narrated video with subtitles'],
            ['🎨 3 Video Styles', 'Animated explainer · AI-generated scenes · Stock footage'],
            ['🎤 Auto-Narrate', 'Upload a mute screen recording and generate narration from frames'],
          ].map(([title, desc]) => (
            <div key={title} className="rounded-xl p-3" style={{ background: isLight ? 'rgba(124,58,237,0.06)' : 'rgba(124,58,237,0.08)', border: isLight ? '1px solid rgba(124,58,237,0.18)' : '1px solid rgba(124,58,237,0.2)' }}>
              <p className={`text-xs font-bold ${isLight ? 'text-slate-800' : 'text-violet-200'}`}>{title}</p>
              <p className={`text-[11px] mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{desc}</p>
            </div>
          ))}
        </div>

        <form onSubmit={save} className="space-y-4">
          <label className={`block text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>Integration Name
            <input type="text" value={draft.name} onChange={e => change('name', e.target.value)}
              maxLength={120} disabled={saving} placeholder="VidFlow — Script to Screen"
              className={`${inputClass} mt-2`} />
          </label>
          <label className={`block text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>VidFlow Server URL
            <input type="url" value={draft.endpoint} onChange={e => change('endpoint', e.target.value)}
              maxLength={500} disabled={saving} placeholder="https://localhost:8501"
              className={`${inputClass} mt-2`} />
            <span className={`text-[11px] mt-1 block ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>The URL where the VidFlow Streamlit app is running (default port 8501).</span>
          </label>
          <label className={`flex items-center gap-3 text-sm ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
            <input type="checkbox" checked={draft.enabled} onChange={e => change('enabled', e.target.checked)}
              disabled={saving} className="w-4 h-4 accent-violet-500" />
            Show VidFlow launch button to moderators and admins
          </label>
          <div className="flex items-center gap-3 flex-wrap">
            <button type="submit" disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-white text-sm font-semibold disabled:opacity-40"
              style={{ background: saving ? 'rgba(124,58,237,0.4)' : 'linear-gradient(135deg,#7c3aed,#4f46e5)' }}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={checkStatus} disabled={checking || !draft.endpoint || draft.endpoint !== config?.endpoint}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-40 ${isLight ? 'text-slate-700 bg-slate-100 border border-slate-300' : 'text-slate-300 border border-white/20'}`}>
              {checking ? '⏳ Checking…' : '⚡ Check Saved URL'}
            </button>
            {draft.endpoint && (
              <a href={draft.endpoint} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-violet-300 border border-violet-500/30 hover:bg-violet-500/10 transition-colors">
                <ExternalLink size={14} /> Launch VidFlow
              </a>
            )}
            {saved && <p className={`text-sm ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>✓ VidFlow config saved.</p>}
          </div>
          {error && <p className={`text-sm ${isLight ? 'text-red-600' : 'text-red-400'}`}>⚠ {error}</p>}
          {draft.endpoint !== config?.endpoint && <p className="text-xs text-slate-500">Save the new URL before checking its status.</p>}
        </form>

        {status !== null && (
          <div className="mt-4 rounded-xl px-4 py-3 text-sm"
            style={{ background: status.reachable ? (isLight ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.08)') : (isLight ? 'rgba(248,113,113,0.08)' : 'rgba(248,113,113,0.08)'), border: `1px solid ${status.reachable ? 'rgba(16,185,129,0.3)' : 'rgba(248,113,113,0.3)'}` }}>
            <p className={status.reachable ? (isLight ? 'text-emerald-700' : 'text-emerald-400') : (isLight ? 'text-red-600' : 'text-red-400')}>
              {status.reachable
                ? `✓ VidFlow is reachable (HTTP ${status.status || 200})`
                : `✗ ${status.message || 'VidFlow is not reachable'}`}
            </p>
            {status.protocol === 'http:' && status.httpsReachable === true && (
              <p className={`text-[11px] mt-1.5 ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>
                ✓ HTTPS is also reachable at {status.httpsEndpoint} (HTTP {status.httpsStatus || 200}).
              </p>
            )}
            {status.protocol === 'http:' && status.httpsReachable === false && status.httpsEndpoint && (
              <p className={`text-[11px] mt-1.5 ${isLight ? 'text-amber-700' : 'text-amber-300'}`}>
                HTTPS is not reachable at {status.httpsEndpoint}. Configure TLS on VidFlow or reverse proxy, then save the HTTPS URL.
              </p>
            )}
            {!status.reachable && (
              <p className={`text-[11px] mt-1.5 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Start VidFlow from its project folder and use the exact browser URL, including http or https, in this setting. On the VM, use the public reverse-proxy URL only when it serves HTTPS.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl p-5" style={getCardStyle(isLight)}>
        <p className={`text-[10px] font-bold uppercase tracking-widest ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Required environment variables for full capability</p>
        <div className="mt-3 space-y-2">
          {[
            ['GOOGLE_API_KEY', 'AI-generated scenes (Gemini image model)', false],
            ['GOOGLE_APPLICATION_CREDENTIALS', 'Google Cloud TTS narration (Indian English voices)', false],
            ['PEXELS_API_KEY', 'Stock footage video style (Pexels API)', false],
          ].map(([key, desc, required]) => (
            <div key={key} className="flex items-start gap-3 rounded-lg px-3 py-2.5"
              style={{ background: isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.03)', border: isLight ? '1px solid rgba(0,0,0,0.06)' : '1px solid rgba(255,255,255,0.06)' }}>
              <code className={`text-xs font-mono font-bold shrink-0 ${isLight ? 'text-violet-700' : 'text-violet-300'}`}>{key}</code>
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{desc}</p>
              <span className={`ml-auto text-[10px] font-bold shrink-0 ${required ? 'text-red-400' : 'text-slate-500'}`}>{required ? 'Required' : 'Optional'}</span>
            </div>
          ))}
        </div>
        <p className={`text-[11px] mt-3 ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Set these in <code className="font-mono">D:\AI\Text_to_Video_AI_Starter_v2\.env</code>. The Animated explainer style works fully offline without any API keys.</p>
      </div>
    </div>
  );
}

// Keep integrations in their own group so installed services such as Ollama and planned MCP
// connectivity appear together instead of being mixed into the general admin settings list.
const INTEGRATION_TABS = [
  { id:'ai-provider', label:'AI Provider', Icon: Bot,   description:'Manage AI provider integrations, active runtime selection, and AI Tutor settings.' },
  { id:'mcp',         label:'MCP',    Icon: ShieldCheck, description:'Review the planned MCP connection shape for external course and user-role administration.' },
  { id:'vidflow',     label:'VidFlow', Icon: Film,       description:'Configure and launch the VidFlow Script-to-Screen AI video generator.' },
];

const TAB_META = [...PRIMARY_TABS, ...AUTH_TABS, ...INTEGRATION_TABS];

export default function AdminPanel() {
  const auth = getAuth();
  const { theme } = useAppStore();
  const isLight = theme === 'light';
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'okta-users';
  const [activeTab, setActiveTab] = useState(TAB_META.some(t => t.id === initialTab) ? initialTab : 'okta-users');
  const activeMeta = TAB_META.find(t => t.id === activeTab) || AUTH_TABS[0];
  const isAuthTab = AUTH_TABS.some(t => t.id === activeTab);
  const isIntegrationTab = INTEGRATION_TABS.some(t => t.id === activeTab);

  const sidebarItem = (tab, nested = false) => {
    const active = activeTab === tab.id;
    const Icon = tab.Icon;
    return (
      <button
        key={tab.id}
        onClick={() => setActiveTab(tab.id)}
        className={`w-full flex items-center gap-3 rounded-xl text-left transition-all ${nested ? 'px-3 py-2 text-sm' : 'px-3.5 py-2.5 text-sm'}`}
        style={{
          background: active ? 'rgba(59,130,246,0.22)' : 'transparent',
          border: active ? '1px solid rgba(96,165,250,0.32)' : '1px solid transparent',
          color: active ? '#dbeafe' : '#cbd5e1',
        }}>
        <Icon size={nested ? 16 : 17} className={active ? 'text-cyan-300' : 'text-slate-400'} />
        <span className="font-medium">{tab.label}</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen lg:flex" style={{ background: isLight ? '#eef2f7' : '#020617' }}>
      <aside className="lg:w-80 shrink-0 px-4 py-5 lg:px-5 lg:py-6" style={{ background: 'linear-gradient(180deg, #0f172a 0%, #111827 100%)', borderRight: '1px solid rgba(148,163,184,0.14)' }}>
        <div className="lg:sticky lg:top-6 space-y-6">
          <div>
            <Link to="/courses" className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors">
              <ArrowLeft size={15} /> Back
            </Link>
            <div className="mt-4 rounded-2xl p-4 border" style={{ background: 'rgba(255,255,255,0.04)', borderColor: 'rgba(148,163,184,0.14)' }}>
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center" style={{ background: 'rgba(59,130,246,0.16)', border: '1px solid rgba(96,165,250,0.24)' }}>
                  <ShieldCheck size={21} className="text-cyan-300" />
                </div>
                <div className="min-w-0">
                  <h1 className="font-orbitron text-2xl font-black bg-gradient-to-r from-cyan-300 to-violet-300 bg-clip-text text-transparent">Administration</h1>
                  <p className="text-sm text-slate-300 mt-1">Signed in as <span className="font-semibold text-white">{auth?.name}</span></p>
                  <span className="mt-2 inline-flex text-[10px] bg-red-500/20 text-red-300 border border-red-500/30 px-2 py-0.5 rounded-full uppercase tracking-widest">Admin</span>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-black tracking-widest uppercase text-slate-500 px-1">Settings</p>
            {PRIMARY_TABS.map(tab => sidebarItem(tab))}
          </div>

          <div className="rounded-2xl p-3 border" style={{ background: 'rgba(255,255,255,0.03)', borderColor: 'rgba(148,163,184,0.12)' }}>
            <div className="flex items-center gap-2 px-1 py-1.5">
              <Settings size={16} className="text-cyan-300" />
              <p className="text-sm font-semibold text-white">Authentication</p>
            </div>
            <div className="mt-2 px-1">
              <div className="space-y-1.5">
                {AUTH_TABS.map(tab => sidebarItem(tab, true))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl p-3 border" style={{ background: 'rgba(255,255,255,0.03)', borderColor: 'rgba(148,163,184,0.12)' }}>
            <div className="flex items-center gap-2 px-1 py-1.5">
              <ShieldCheck size={16} className="text-cyan-300" />
              <p className="text-sm font-semibold text-white">Integrations</p>
            </div>
            <div className="mt-2 px-1">
              <div className="space-y-1.5">
                {INTEGRATION_TABS.map(tab => sidebarItem(tab, true))}
              </div>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="max-w-7xl mx-auto">
          <div className="mb-6 rounded-2xl px-5 py-4" style={{ background: isLight ? 'rgba(255,255,255,0.88)' : 'rgba(15,23,42,0.78)', border: isLight ? '1px solid rgba(100,116,139,0.16)' : '1px solid rgba(148,163,184,0.12)', boxShadow: isLight ? '0 8px 24px rgba(15,23,42,0.06)' : 'none' }}>
            <p className={`text-[11px] font-bold uppercase tracking-[0.24em] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{isAuthTab ? 'Settings / Authentication' : isIntegrationTab ? 'Settings / Integrations' : 'Administration Workspace'}</p>
            <h2 className={`mt-1 text-2xl font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>{activeMeta.label}</h2>
            <p className={`mt-1 text-sm ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{activeMeta.description}</p>
          </div>

          {activeTab==='okta-users'      && <OktaUsersTab/>}
          {activeTab==='local-users'     && <LocalUsersTab/>}
          {activeTab==='courses'         && <CoursesTab/>}
          {activeTab==='deployment'      && <DeploymentTab/>}
          {activeTab==='learner-tracker' && <LearnerTracker asTab={true}/>}
          {activeTab==='help-settings'   && <HelpSettingsTab/>}
          {activeTab==='ai-provider'     && <AIProviderTab/>}
          {activeTab==='mcp'             && <McpIntegrationTab/>}
          {activeTab==='vidflow'          && <VidFlowIntegrationTab/>}
          {activeTab==='auth-realm'      && <AuthRealmTab/>}
          {activeTab==='process-docs'    && <ProcessTab/>}
        </div>
      </main>
    </div>
  );
}
