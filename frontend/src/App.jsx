import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { getHealth, getMe, getReviewSummary, logout, switchOrganization } from './api'
import CommandPalette from './ui/CommandPalette'
import { DialogHost } from './ui/Dialog'
import Icon from './ui/Icon'
import Ask from './views/Ask'
import Briefing from './views/Briefing'
import Carriers from './views/Carriers'
import ClientDetail from './views/ClientDetail'
import Clients from './views/Clients'
import Health from './views/Health'
import DocIntelligence from './views/DocIntelligence'
import Knowledge from './views/Knowledge'
import Login from './views/Login'
import Team from './views/Team'
import Home from './views/Home'
import Review from './views/Review'
import ReviewQueue from './views/ReviewQueue'
import Upload from './views/Upload'

// Only screens that exist, grouped by the kind of work they are for.
const NAV = [
  { group: 'Work', items: [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'clients', label: 'Clients', icon: 'clients' },
    { id: 'carriers', label: 'Carriers', icon: 'carriers', words: 'insurers' },
    { id: 'review-queue', label: 'Review queue', icon: 'queue', words: 'conflicts facts findings' },
  ] },
  { group: 'AI tools', items: [
    { id: 'ask', label: 'Ask', icon: 'ask', words: 'question library chat' },
    { id: 'doc-intel', label: 'Doc Intelligence', icon: 'doc', words: 'upload extract' },
    { id: 'knowledge', label: 'Knowledge Core', icon: 'core', words: 'facts entities policy analysis' },
  ] },
  { group: 'Admin', items: [
    { id: 'review', label: 'Review', icon: 'review', words: 'performance writing style numbers' },
    { id: 'team', label: 'Team & security', icon: 'team', words: 'members invite password audit' },
    { id: 'health', label: 'Settings', icon: 'settings', words: 'services health search index' },
  ] },
]
// A screen opened from another one keeps its parent highlighted in the menu.
const PARENT = { client: 'clients', briefing: 'carriers', upload: 'carriers' }

/** The address bar holds the screen (#/client/<id>/<tab>), so Back, refresh and bookmarks work. */
function readRoute() {
  const [view, ...args] = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((p) => {
    try { return decodeURIComponent(p) } catch { return p }
  })
  return { view: view || 'home', args }
}
function go(...parts) {
  window.location.hash = `/${parts.filter(Boolean).map(encodeURIComponent).join('/')}`
}

export default function App() {
  // Phase 2A: null = checking the session, false = signed out, object = signed in.
  const [me, setMe] = useState(null)
  useEffect(() => {
    getMe().then(setMe).catch(() => setMe(false))
    const out = () => setMe(false)
    window.addEventListener('aurevia:signed-out', out)
    return () => window.removeEventListener('aurevia:signed-out', out)
  }, [])
  // Free hosting puts the backend to sleep; say so instead of looking stuck.
  const [slow, setSlow] = useState(false)
  useEffect(() => { const t = setTimeout(() => setSlow(true), 5000); return () => clearTimeout(t) }, [])
  if (me === null) {
    return <div className="login-wrap"><p className="loading">{slow ? 'The server is waking up. This can take a minute.' : 'Checking your session…'}</p></div>
  }
  if (me === false) return <Login onSignedIn={setMe} />
  return <Workspace key={me.organization.organization_id} me={me} setMe={setMe} />
}

function saved(key) { try { return window.localStorage.getItem(key) } catch { return null } }
function save(key, value) { try { window.localStorage.setItem(key, value) } catch { /* private window: not kept */ } }

function Workspace({ me, setMe }) {
  const [route, setRoute] = useState(readRoute)
  const { view, args } = route
  // Bumped after an upload or delete so lists refetch instead of showing stale data.
  const [refreshKey, setRefreshKey] = useState(0)
  const [health, setHealth] = useState(null)
  const [waiting, setWaiting] = useState(0)
  const [searching, setSearching] = useState(false)
  const [collapsed, setCollapsed] = useState(() => saved('aurevia:sidebar') === 'collapsed')
  const [drawer, setDrawer] = useState(false)
  const [menu, setMenu] = useState(false)
  const menuRef = useRef(null)
  const can = (p) => me.permissions.includes(p)

  useEffect(() => {
    const onHash = () => { setRoute(readRoute()); setDrawer(false); setMenu(false); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // A quiet status light, so a dead backend or a missing AI model is obvious
  // from any screen. An optional service that was never set up is not a fault.
  const pollHealth = useCallback(async () => {
    try {
      const data = await getHealth()
      const bad = Object.values(data.services).some((s) => !['connected', 'not_configured'].includes(s.status))
      setHealth(bad ? 'degraded' : 'ok')
    } catch {
      setHealth('unreachable')
    }
  }, [])
  useEffect(() => {
    pollHealth()
    const timer = setInterval(pollHealth, 30000)
    return () => clearInterval(timer)
  }, [pollHealth])
  useEffect(() => { getReviewSummary().then((s) => setWaiting(s.open)).catch(() => {}) }, [view, refreshKey])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching(true) }
      if (e.key === 'Escape') { setMenu(false); setDrawer(false) }
    }
    const onDown = (e) => { if (!menuRef.current?.contains(e.target)) setMenu(false) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown) }
  }, [])

  const openCarrier = useCallback((id) => go('briefing', id), [])
  const openClient = useCallback((id, tab = null) => go('client', id, tab), [])
  const signOut = async () => { await logout().catch(() => {}); go('home'); setMe(false) }
  const [tone, healthLabel] = {
    ok: ['ok', 'All services running'],
    degraded: ['warn', 'Some services down'],
    unreachable: ['bad', 'Backend unreachable'],
  }[health] || ['', 'Checking…']

  const commands = useMemo(() => [
    ...(can('clients.edit') ? [{ id: 'new-client', group: 'Actions', icon: 'plus', label: 'Add client', words: 'new create', run: () => go('clients', 'new') }] : []),
    ...(can('carriers.edit') ? [{ id: 'new-carrier', group: 'Actions', icon: 'plus', label: 'Add carrier', words: 'new upload insurer', run: () => go('upload') }] : []),
    ...NAV.flatMap((g) => g.items.map((n) => ({ ...n, group: 'Pages', run: () => go(n.id) }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [me])

  const orgs = me.memberships.filter((m) => m.status === 'active')
  const current = PARENT[view] || view
  const known = view === 'client' || view === 'briefing' ? args[0] : (view === 'upload' || NAV.some((g) => g.items.some((n) => n.id === view)))
  const initials = me.user.display_name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className={`shell ${collapsed ? 'is-collapsed' : ''} ${drawer ? 'is-open' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main').focus() }}>Skip to content</a>
      <button className="scrim" aria-label="Close menu" tabIndex={drawer ? 0 : -1} onClick={() => setDrawer(false)} />
      <aside className="sidebar">
        <div className="brand">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <rect width="34" height="34" rx="11" fill="#0d1420" />
            <path d="M9 25 17 8l8 17" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="17" cy="20.5" r="2.4" fill="#6b9bff" />
          </svg>
          <h2 className="wordmark">Aurevia<span> BrokerOS</span></h2>
        </div>

        <nav className="nav" aria-label="Main">
          {NAV.map((g) => (
            <div className="nav-group" key={g.group}>
              <div className="nav-title">{g.group}</div>
              {g.items.map((item) => (
                <button key={item.id} onClick={() => go(item.id)} title={collapsed ? item.label : undefined}
                  aria-current={current === item.id ? 'page' : undefined}>
                  <Icon name={item.icon} />
                  <span className="nav-label">{item.label}</span>
                  {item.id === 'review-queue' && waiting > 0 && (
                    <span className="nav-badge" key={waiting} aria-label={`${waiting} open`}>{waiting > 99 ? '99+' : waiting}</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="org-box">
          <div className="org-text">
            {orgs.length > 1 ? (
              <select aria-label="Organization" value={me.organization.organization_id}
                onChange={async (e) => { const next = await switchOrganization(e.target.value); go('home'); setMe(next) }}>
                {orgs.map((m) => <option key={m.organization_id} value={m.organization_id}>{m.name}</option>)}
              </select>
            ) : <b>{me.organization.name}</b>}
            <div className="kx-meta">{me.user.display_name}, {me.role.toLowerCase()}</div>
          </div>
          <button className="org-health" onClick={() => go('health')} title={healthLabel}>
            <span className={`dot ${tone}`} /><span className="org-text">{healthLabel}</span>
          </button>
        </div>
      </aside>

      <div className="stage">
        <div className="topbar">
          <button className="tool only-small" aria-label="Open menu" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
          <button className="tool only-wide" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed}
            onClick={() => setCollapsed((c) => { save('aurevia:sidebar', c ? 'open' : 'collapsed'); return !c })}><Icon name="collapse" /></button>
          <button className="searchbox" onClick={() => setSearching(true)}>
            <Icon name="search" size={18} /><span>Search clients, pages and actions</span><kbd>Ctrl K</kbd>
          </button>
          <div className="topbar-actions">
            {can('carriers.edit') && <button className="btn-ghost new-report" onClick={() => go('upload')}>Add carrier</button>}
            {can('clients.edit') && <button className="btn-primary" onClick={() => go('clients', 'new')}>Add client</button>}
            <div className="account" ref={menuRef}>
              <button className="avatar" aria-label="Account" aria-expanded={menu} onClick={() => setMenu(!menu)}>{initials}</button>
              {menu && (
                <div className="menu">
                  <div className="menu-head"><b>{me.user.display_name}</b><div className="kx-meta">{me.user.email}</div></div>
                  <button onClick={() => go('team')}><Icon name="team" />Team &amp; security</button>
                  <button onClick={() => go('health')}><Icon name="settings" />Settings</button>
                  <button onClick={signOut}><Icon name="signout" />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </div>

        <main className="main" id="main" tabIndex={-1} key={`${view}/${args.join('/')}`}>
          {view === 'upload' && (
            <Upload onUploaded={() => { setRefreshKey((k) => k + 1); pollHealth() }} onOpen={openCarrier} />
          )}
          {(view === 'home' || !known) && <Home me={me} go={go} onOpenClient={openClient} />}
          {view === 'carriers' && <Carriers refreshKey={refreshKey} onAddCarrier={() => go('upload')} onOpen={openCarrier} />}
          {view === 'briefing' && args[0] && (
            <Briefing carrierId={args[0]} onBack={() => go('carriers')}
              onDeleted={() => { setRefreshKey((k) => k + 1); go('carriers') }} />
          )}
          {view === 'clients' && (
            <Clients me={me} refreshKey={refreshKey} onOpen={openClient} startAdding={args[0] === 'new' && can('clients.edit')}
              onAdd={() => go('clients', 'new')} onCancelAdd={() => go('clients')}
              onCreated={() => setRefreshKey((k) => k + 1)} />
          )}
          {view === 'client' && args[0] && (
            <ClientDetail me={me} clientId={args[0]} initialTab={args[1]} onBack={() => go('clients')}
              onDeleted={() => { setRefreshKey((k) => k + 1); go('clients') }} />
          )}
          {view === 'review-queue' && (
            <ReviewQueue me={me} onOpenClient={openClient} onChanged={() => setRefreshKey((k) => k + 1)}
              initialKind={args[0] === 'item' ? '' : args[0]} initialItem={args[0] === 'item' ? args[1] : null} />
          )}
          {view === 'ask' && <Ask />}
          {view === 'review' && <Review />}
          {view === 'doc-intel' && <DocIntelligence />}
          {view === 'knowledge' && <Knowledge />}
          {view === 'team' && <Team me={me} />}
          {view === 'health' && <Health />}
        </main>
      </div>
      {searching && <CommandPalette commands={commands} onOpenClient={openClient} onClose={() => setSearching(false)} />}
      <DialogHost />
    </div>
  )
}
