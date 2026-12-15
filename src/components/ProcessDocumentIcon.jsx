import {
  CalendarDays,
  ClipboardList,
  Cloud,
  Code,
  Database,
  FileText,
  GitBranch,
  KeyRound,
  LifeBuoy,
  Link2,
  Network,
  Rocket,
  Settings,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';

const PROCESS_ICONS = {
  'calendar-days': CalendarDays,
  'clipboard-list': ClipboardList,
  cloud: Cloud,
  code: Code,
  database: Database,
  'file-text': FileText,
  'git-branch': GitBranch,
  'key-round': KeyRound,
  'life-buoy': LifeBuoy,
  link: Link2,
  network: Network,
  rocket: Rocket,
  settings: Settings,
  'shield-check': ShieldCheck,
  target: Target,
  users: Users,
};

export const PROCESS_ICON_OPTIONS = [
  { value: 'file-text', label: 'Document' },
  { value: 'clipboard-list', label: 'Checklist' },
  { value: 'key-round', label: 'Access' },
  { value: 'shield-check', label: 'Security' },
  { value: 'life-buoy', label: 'Support' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'rocket', label: 'Deploy' },
  { value: 'git-branch', label: 'Workflow' },
  { value: 'network', label: 'Network' },
  { value: 'database', label: 'Database' },
  { value: 'calendar-days', label: 'Schedule' },
  { value: 'users', label: 'Team' },
  { value: 'settings', label: 'Settings' },
  { value: 'code', label: 'Code' },
  { value: 'link', label: 'Link' },
  { value: 'target', label: 'Goal' },
];

const LEGACY_BROKEN_FILE_ICON = String.fromCharCode(0x00f0, 0x0178, 0x201c, 0x201e);

export function getProcessDocumentIconKey(icon, title = '', tags = '') {
  if (PROCESS_ICONS[icon]) return icon;

  const searchText = `${title} ${tags}`.toLowerCase();
  if (/password|credential|entitlement|license|permission|access/.test(searchText)) return 'key-round';
  if (/security|certificate|ssl|policy|compliance/.test(searchText)) return 'shield-check';
  if (/case|incident|escalat|support|troubleshoot|sev\d/.test(searchText)) return 'life-buoy';
  if (/cloud|kubernetes|container|platform|infrastructure/.test(searchText)) return 'cloud';
  if (/deploy|release|pipeline|urbancode/.test(searchText)) return 'rocket';
  if (/database|\bsql\b|data store/.test(searchText)) return 'database';
  if (/network|dns|firewall|vpn/.test(searchText)) return 'network';
  if (/training|schedule|calendar|onboard/.test(searchText)) return 'calendar-days';
  if (/team|meeting|guideline|process|procedure|checklist/.test(searchText)) return 'clipboard-list';
  if (/api|script|code|integration/.test(searchText)) return 'code';
  if (icon === '🔗') return 'link';
  if (icon === '📋') return 'clipboard-list';
  if (icon === LEGACY_BROKEN_FILE_ICON) return 'file-text';
  return 'file-text';
}

export default function ProcessDocumentIcon({ icon, title, tags, size = 20, className = '' }) {
  const Icon = PROCESS_ICONS[getProcessDocumentIconKey(icon, title, tags)];
  return <Icon size={size} className={className} aria-hidden="true" />;
}
