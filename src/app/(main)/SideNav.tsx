'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react';
import { WebsiteNav } from '@/app/(main)/websites/[websiteId]/WebsiteNav';
import Link from '@/components/common/Link';
import { useGlobalState, useLoginQuery, useNavigation } from '@/components/hooks';
import {
  Activity,
  ArrowLeft,
  ChartColumn,
  ChevronsUpDown,
  GitCompare,
  Globe,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Megaphone,
  MousePointerClick,
  PanelLeft,
  Radio,
  ScrollText,
  Settings,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  Wrench,
} from '@/components/icons';
import { useProjectView } from '@/app/(main)/projects/[projectId]/useProjectView';
import { Logo } from '@/components/svg';
import { signOut } from '@/lib/sign-out';
import { buildPath } from '@/lib/url';
import {
  accountRole,
  isReadOnlyOperator,
  operatorNav,
  PROJECT_PATH,
} from '@/stellog/project-nav';

const COLLAPSE_KEY = 'stellog.sidenav-collapsed';
const ORIGIN_KEY = 'stellog.nav-origin';

const topIcons = {
  overview: LayoutDashboard,
  projects: ChartColumn,
  realtime: Radio,
  events: MousePointerClick,
  compare: GitCompare,
  enrollment: UserPlus,
  'operator-keys': KeyRound,
  operators: Users,
  security: ShieldCheck,
  settings: Settings,
};

export function SideNav({
  drawer = false,
  onNavigate,
}: {
  drawer?: boolean;
  onNavigate?: () => void;
}) {
  const { pathname, query, renderUrl, websiteId } = useNavigation();
  const [, projectId] = pathname.match(PROJECT_PATH) || [];
  const { user } = useLoginQuery();
  const [collapsedStore, setCollapsedStore] = useGlobalState('sidenav-collapsed', false);
  const [ready, setReady] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [menu, setMenu] = useState(false);
  const [origin, setOrigin] = useState('');
  const operator = !!user?.isAdmin || isReadOnlyOperator(user);
  const collapsed = !!collapsedStore && ready && !narrow && !drawer;

  useEffect(() => {
    try {
      setCollapsedStore(localStorage.getItem(COLLAPSE_KEY) === '1');
      setOrigin(sessionStorage.getItem(ORIGIN_KEY) || '');
    } catch {}
    setReady(true);
    // The setter identity changes every render; the first one still writes the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)');
    const apply = () => setNarrow(query.matches);
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);

  useEffect(() => {
    try {
      const previous = sessionStorage.getItem('stellog.nav-here') || '';
      const enteringSettings = pathname.includes('/settings') && !previous.includes('/settings');
      const enteringProject = !!pathname.match(PROJECT_PATH) && !previous.match(PROJECT_PATH);
      if ((enteringSettings || enteringProject) && previous) {
        sessionStorage.setItem(ORIGIN_KEY, previous);
        setOrigin(previous);
      }
      sessionStorage.setItem('stellog.nav-here', pathname);
    } catch {}
  }, [pathname]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    const onPointer = (event: MouseEvent) => {
      const node = event.target as HTMLElement | null;
      if (!node?.closest('.stellog-rail-foot')) setMenu(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menu]);

  const toggle = () => {
    const next = !collapsedStore;
    setCollapsedStore(next);
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0');
    } catch {}
  };

  const go = () => {
    setMenu(false);
    onNavigate?.();
  };

  const home = operator ? '/admin/overview' : '/overview';
  const projects = operator ? '/admin/projects' : '/projects';
  const back = origin || (projectId ? projects : home);
  const context = projectId ? 'project' : pathname.includes('/settings') ? 'settings' : websiteId ? 'website' : 'top';
  const role = accountRole(user, 'sidebar');
  const leadRole = role === 'Operator';

  return (
    <aside
      className={`stellog-rail${collapsed ? ' is-collapsed' : ''}${drawer ? ' is-open' : ''}`}
      aria-label="Sidebar"
    >
      <div className="stellog-rail-brand">
        <div className="stellog-rail-identity">
          <Link href={home} className="stellog-rail-logo" aria-label="Stellog">
            <img className="stellog-rail-wordmark" src="/logo.svg" alt="" />
            <Logo className="stellog-rail-glyph" />
          </Link>
          {leadRole && <span className="stellog-rail-role">Operator</span>}
        </div>
        <button
          type="button"
          className="stellog-rail-collapse"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={toggle}
        >
          <PanelLeft size={16} />
        </button>
      </div>
      <nav className="stellog-rail-nav" onKeyDown={onNavKey}>
        {context === 'website' && websiteId ? (
          <WebsiteNav websiteId={websiteId} isCollapsed={collapsed} onItemClick={go} />
        ) : context === 'project' && projectId ? (
          <ProjectLinks
            projectId={projectId}
            back={buildPath(back, query)}
            collapsed={collapsed}
            pathname={pathname}
            query={query}
            onNavigate={go}
          />
        ) : context === 'settings' ? (
          <SettingsLinks back={back} collapsed={collapsed} pathname={pathname} onNavigate={go} />
        ) : (
          <TopLinks
            operator={operator}
            admin={!!user?.isAdmin}
            home={home}
            projects={projects}
            collapsed={collapsed}
            pathname={pathname}
            renderUrl={renderUrl}
            onNavigate={go}
          />
        )}
      </nav>
      <div className="stellog-rail-foot">
        <button
          type="button"
          className="stellog-rail-user"
          aria-expanded={menu}
          aria-haspopup="menu"
          data-label={user?.username || 'Account'}
          onClick={() => setMenu(value => !value)}
        >
          <Avatar name={user?.displayName || user?.username || ''} photo={user?.logoUrl} />
          <span className="stellog-rail-user-copy">
            <strong>{user?.username}</strong>
            {role && role !== 'User' && <em>{role}</em>}
          </span>
          <ChevronsUpDown className="stellog-chevron" size={14} />
        </button>
        {menu && (
          <div className="stellog-rail-menu" role="menu">
            <Link href="/settings/profile" role="menuitem" onClick={go}>
              <UserRound size={16} />
              Profile
            </Link>
            <Link href="/settings/profile" role="menuitem" onClick={go}>
              <Settings size={16} />
              Settings
            </Link>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                go();
                signOut();
              }}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function TopLinks({
  operator,
  admin,
  home,
  projects,
  collapsed,
  pathname,
  renderUrl,
  onNavigate,
}: {
  operator: boolean;
  admin: boolean;
  home: string;
  projects: string;
  collapsed: boolean;
  pathname: string;
  renderUrl: (path: string, update?: boolean) => string;
  onNavigate: () => void;
}) {
  const items = operator
    ? operatorNav(admin).map(item => ({
        ...item,
        path: item.id === 'overview' ? home : item.id === 'projects' ? projects : item.path,
      }))
    : [
        { id: 'overview', label: 'Overview', path: home },
        { id: 'projects', label: 'Projects', path: projects },
        { id: 'realtime', label: 'Realtime', path: '/reports/realtime' },
        { id: 'events', label: 'Events', path: '/reports/events' },
        { id: 'compare', label: 'Compare', path: '/reports/compare' },
        { id: 'settings', label: 'Settings', path: '/settings/profile' },
      ];
  const analytics = items.filter(item => item.id !== 'settings' && !adminOnly(item.id));
  const account = items.filter(item => item.id === 'settings');
  const extra = admin ? items.filter(item => adminOnly(item.id)) : [];
  const selected = selectedTop(pathname);

  return (
    <>
      <Section label="Analytics" collapsed={collapsed}>
        {analytics.map(item => (
          <NavItem
            key={item.id}
            href={renderUrl(item.path, false)}
            label={item.label}
            icon={topIcons[item.id] || LayoutDashboard}
            selected={selected === item.id}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </Section>
      <Section label="Marketing" collapsed={collapsed}>
        <NavItem
          href="/ads"
          label="Ads"
          icon={Megaphone}
          selected={selected === 'ads'}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      </Section>
      {extra.length > 0 && (
        <Section label="Admin" collapsed={collapsed}>
          {extra.map(item => (
            <NavItem
              key={item.id}
              href={item.path}
              label={item.label}
              icon={topIcons[item.id] || LockKeyhole}
              selected={pathname.startsWith(item.path)}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </Section>
      )}
      <Section label="Account" collapsed={collapsed}>
        {account.map(item => (
          <NavItem
            key={item.id}
            href={renderUrl(item.path, false)}
            label={item.label}
            icon={Settings}
            selected={selected === 'settings'}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </Section>
    </>
  );
}

function ProjectLinks({
  projectId,
  back,
  collapsed,
  pathname,
  query,
  onNavigate,
}: {
  projectId: string;
  back: string;
  collapsed: boolean;
  pathname: string;
  query: Record<string, string>;
  onNavigate: () => void;
}) {
  const base = `/projects/${projectId}`;
  const items = [
    { id: 'overview', label: 'Overview', path: base, icon: LayoutDashboard },
    { id: 'websites', label: 'Websites', path: `${base}/websites`, icon: Globe },
    { id: 'apis', label: 'APIs', path: `${base}/apis`, icon: Activity },
    { id: 'ledger', label: 'Ledger', path: `${base}/ledger`, icon: ScrollText },
    { id: 'setup', label: 'Setup', path: `${base}/setup`, icon: Wrench },
  ];
  const selected =
    items.find(item => item.id !== 'overview' && pathname.startsWith(item.path))?.id ?? 'overview';

  return (
    <>
      <NavItem href={back} label="Back" icon={ArrowLeft} collapsed={collapsed} onNavigate={onNavigate} />
      <ProjectIdentity projectId={projectId} collapsed={collapsed} />
      {items.map(item => (
        <NavItem
          key={item.id}
          href={buildPath(item.path, query)}
          label={item.label}
          icon={item.icon}
          selected={selected === item.id}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
      ))}
    </>
  );
}

function SettingsLinks({
  back,
  collapsed,
  pathname,
  onNavigate,
}: {
  back: string;
  collapsed: boolean;
  pathname: string;
  onNavigate: () => void;
}) {
  const items = [
    { id: 'profile', label: 'Profile', path: '/settings/profile', icon: UserRound },
    { id: 'security', label: 'Password', path: '/settings/security', icon: ShieldCheck },
    { id: 'teams', label: 'Team members', path: '/settings/teams', icon: Users },
    { id: 'wallets', label: 'Wallets', path: '/settings/wallets', icon: Wallet },
  ];
  return (
    <>
      <NavItem href={back} label="Back" icon={ArrowLeft} collapsed={collapsed} onNavigate={onNavigate} />
      <Section label="Settings" collapsed={collapsed}>
        {items.map(item => (
          <NavItem
            key={item.id}
            href={item.path}
            label={item.label}
            icon={item.icon}
            selected={pathname.startsWith(item.path)}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        ))}
      </Section>
    </>
  );
}

function ProjectIdentity({ projectId, collapsed }: { projectId: string; collapsed: boolean }) {
  const view = useProjectView(projectId);
  const project = view.data?.project;
  const name = project?.name || 'Project';
  const line = project ? propertyLine(project.sites, project.apis) : '1 site · 1 API';
  return (
    <Link href={`/projects/${projectId}`} className="stellog-project-id" data-label={name}>
      <span className="stellog-project-avatar">{name.trim().charAt(0).toUpperCase() || 'P'}</span>
      {!collapsed && (
        <span className="stellog-nav-text">
          <strong>{name}</strong>
          <em>{line}</em>
        </span>
      )}
    </Link>
  );
}

function Section({
  label,
  collapsed,
  children,
}: {
  label: string;
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div className="stellog-nav-section">
      {!collapsed && <div className="stellog-nav-label">{label}</div>}
      {children}
    </div>
  );
}

function NavItem({
  href,
  label,
  icon: Icon,
  selected = false,
  collapsed,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  selected?: boolean;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      data-nav="item"
      data-label={label}
      aria-current={selected ? 'page' : undefined}
      className={selected ? 'stellog-nav-link is-selected' : 'stellog-nav-link'}
      title={collapsed ? label : undefined}
      onClick={onNavigate}
    >
      <Icon size={16} />
      {!collapsed && <span className="stellog-nav-text">{label}</span>}
    </Link>
  );
}

function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  if (photo) {
    return <img className="stellog-avatar" src={photo} alt="" />;
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length > 1
      ? `${parts[0]?.[0] || ''}${parts[1]?.[0] || ''}`.toUpperCase()
      : (name.trim().slice(0, 2) || '?').toUpperCase();
  return (
    <span className="stellog-avatar" aria-hidden="true">
      {initials}
    </span>
  );
}

function propertyLine(sites: number, apis: number) {
  const site = sites === 1 ? '1 site' : `${sites} sites`;
  const api = apis === 1 ? '1 API' : `${apis} APIs`;
  if (sites > 0 && apis > 0) return `${site} · ${api}`;
  if (sites > 0) return site;
  if (apis > 0) return api;
  return 'No properties';
}

function selectedTop(pathname: string) {
  if (pathname.startsWith('/reports/realtime')) return 'realtime';
  if (pathname.startsWith('/reports/events')) return 'events';
  if (pathname.startsWith('/reports/compare')) return 'compare';
  if (pathname === '/ads' || pathname.startsWith('/ads/')) return 'ads';
  if (pathname === '/projects' || pathname.startsWith('/admin/projects')) return 'projects';
  if (pathname.startsWith('/settings')) return 'settings';
  if (
    pathname === '/' ||
    pathname.startsWith('/overview') ||
    pathname.startsWith('/admin/overview')
  ) {
    return 'overview';
  }
  return '';
}

function adminOnly(id: string) {
  return id === 'enrollment' || id === 'operator-keys' || id === 'operators' || id === 'security';
}

function onNavKey(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-nav="item"]')];
  if (!items.length) return;
  const index = items.findIndex(
    item => item === document.activeElement || item.contains(document.activeElement),
  );
  const next =
    event.key === 'ArrowDown'
      ? items[(Math.max(index, -1) + 1) % items.length]
      : items[(index <= 0 ? items.length : index) - 1];
  event.preventDefault();
  next?.focus();
}
