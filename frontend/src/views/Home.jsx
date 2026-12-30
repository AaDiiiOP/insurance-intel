import { useEffect, useRef, useState } from 'react'

import { getHealth, getInsights, getReviewQueue, getReviewSummary, listCarriers, listClients } from '../api'
import Icon from '../ui/Icon'
import { useCountUp } from '../ui/motion'

/**
 * The landing page: what needs a person first, then how the work is moving.
 * Every number is counted by the backend from this organization's own rows.
 * A panel with nothing to show says so; nothing here is ever sample data.
 */
const KINDS = [
  ['fact_conflict', 'Conflicts', '#0d1420', 'Conflict', 'conflict'],
  ['coverage_finding', 'Coverage findings', '#1d4ed8', 'Coverage', 'coverage'],
  ['missing_evidence', 'No evidence', '#5b8def', 'No evidence', ''],
  ['unverified_fact', 'Unverified facts', '#a9bfe8', 'Unverified', ''],
  ['failed_document', 'Failed documents', '#7b879b', 'Failed file', 'conflict'],
]
const KIND = Object.fromEntries(KINDS.map(([id, , , short, cls]) => [id, [short, cls]]))
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const shortDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function Num({ value }) {
  const n = useCountUp(value)
  return <>{n == null ? '–' : n.toLocaleString()}</>
}

function Kpi({ label, value, of, note, share, onClick }) {
  return (
    <button className="kpi" onClick={onClick}>
      <span className="kpi-label">{label}</span>
      <span className="kpi-value"><Num value={value} />{of != null && <small> of {of}</small>}</span>
      {share != null
        ? <span className="kpi-bar"><span><i style={{ '--w': `${share}%` }} /></span>{share}%</span>
        : <span className="kpi-note">{note}</span>}
      <Icon name="arrow" size={17} className="kpi-go" />
    </button>
  )
}

/** Raised against settled. The shaded gap between the two lines is the work still waiting. */
function Backlog({ days }) {
  const last = days.length - 1
  const [at, setAt] = useState(last)
  const scroller = useRef(null)
  // On a phone the chart scrolls sideways; start at today, not two weeks ago.
  useEffect(() => { if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth }, [])
  const i = Math.min(at, last)
  const W = 760, L = 40, R = 736, T = 14, B = 330
  const most = Math.max(4, ...days.map((d) => d.raised))
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => most / s <= 4) || Math.ceil(most / 4)
  const top = step * Math.ceil(most / step)
  const x = (n) => L + 18 + (n * (R - L - 18)) / last
  const y = (v) => B - (v / top) * (B - T)
  const line = (key) => days.map((d, n) => `${x(n).toFixed(1)} ${y(d[key]).toFixed(1)}`)
  const raised = line('raised'), settled = line('settled')
  const d = days[i]
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    setAt(Math.max(0, Math.min(last, Math.round(((px - L - 18) / (R - L - 18)) * last))))
  }
  return (
    <section className="panel backlog">
      <div className="panel-head">
        <div><h2>Review backlog</h2><p>The shaded gap is work still waiting</p></div>
        <div className="readout" aria-live="polite">
          <b className="readout-day">{shortDate(d.date)}</b>
          <span><i style={{ background: '#1d4ed8' }} />Raised <b>{d.raised}</b></span>
          <span><i style={{ background: '#0d1420' }} />Settled <b>{d.settled}</b></span>
          <span>Waiting <b>{d.raised - d.settled}</b></span>
        </div>
      </div>
      <div className="chart-scroll" ref={scroller}>
        <svg viewBox={`0 0 ${W} 360`} className="chart" tabIndex={0} role="img"
          aria-label={`${days[last].raised} items raised and ${days[last].settled} settled by ${shortDate(days[last].date)}. Use the left and right arrow keys to read each day.`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(last)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') { e.preventDefault(); setAt(Math.max(0, i - 1)) }
            if (e.key === 'ArrowRight') { e.preventDefault(); setAt(Math.min(last, i + 1)) }
          }}>
          <defs>
            <clipPath id="reveal"><rect className="chart-reveal" x="0" y="0" width={W} height="360" /></clipPath>
          </defs>
          {Array.from({ length: Math.round(top / step) + 1 }, (_, n) => n * step).map((v) => (
            <g key={v}><path d={`M${L} ${y(v)}H${W - 8}`} stroke="#e3e7ee" /><text x={L - 10} y={y(v) + 4} textAnchor="end">{v}</text></g>
          ))}
          <g clipPath="url(#reveal)">
            <path d={`M${raised.join('L')}L${[...settled].reverse().join('L')}Z`} fill="#dfe8fd" />
            <path d={`M${raised.join('L')}`} className="trend" stroke="#1d4ed8" />
            <path d={`M${settled.join('L')}`} className="trend" stroke="#0d1420" />
          </g>
          <g className="cursor" style={{ transform: `translateX(${x(i)}px)` }}>
            <path d={`M0 ${T}V${B}`} stroke="#5c677a" strokeDasharray="3 3" />
            <circle r="6" cy={y(d.raised)} fill="#1d4ed8" /><circle r="6" cy={y(d.settled)} fill="#0d1420" />
          </g>
          {days.map((p, n) => (last - n) % 2 === 0 && <text key={p.date} x={x(n)} y="352" textAnchor="middle">{shortDate(p.date)}</text>)}
        </svg>
      </div>
    </section>
  )
}

/** Open items by type. Hover or focus a row to see its share; click to open that part of the queue. */
function Waiting({ counts, open, onPick }) {
  const [hot, setHot] = useState(null)
  const len = Math.PI * 100
  const rows = KINDS.map(([id, label, color]) => ({ id, label, color, n: counts[id] || 0 }))
  const used = rows.filter((r) => r.n > 0)
  let sum = 0
  const arcs = used.map((r) => {
    // Small counts keep a visible sliver, so shares are drawn from a slightly padded total.
    const share = (r.n / open) * (1 - used.length * 0.025) + 0.025
    const a = { ...r, from: sum * len, size: share * len }
    sum += share
    return a
  })
  const shown = rows.find((r) => r.id === hot)
  return (
    <section className="panel waiting">
      <div className="panel-head"><div><h2>What is waiting</h2><p>Open items by type</p></div></div>
      <svg viewBox="0 0 260 142" className="gauge" role="img" aria-label={`${plural(open, 'open item')}: ${rows.map((r) => `${r.n} ${r.label.toLowerCase()}`).join(', ')}`}>
        <path d="M30 130A100 100 0 0 1 230 130" stroke="#e6eaf1" strokeWidth="17" fill="none" />
        {arcs.map((r) => (
          <path key={r.id} d="M30 130A100 100 0 0 1 230 130" fill="none" stroke={r.color} className={hot && hot !== r.id ? 'is-dim' : ''}
            strokeWidth={hot === r.id ? 23 : 17} strokeDasharray={`${Math.max(1, r.size - (arcs.length > 1 ? 4 : 0))} 400`} strokeDashoffset={-r.from}
            onPointerEnter={() => setHot(r.id)} onPointerLeave={() => setHot(null)} />
        ))}
        <text x="130" y="112" textAnchor="middle" className="gauge-num">{shown ? shown.n : <Num value={open} />}</text>
        <text x="130" y="133" textAnchor="middle">{shown ? shown.label.toLowerCase() : open === 1 ? 'open item' : 'open items'}</text>
      </svg>
      <div className="legend">
        {rows.map((r) => (
          <button key={r.id} disabled={!r.n} onClick={() => onPick(r.id)} onPointerEnter={() => setHot(r.id)} onPointerLeave={() => setHot(null)}
            onFocus={() => setHot(r.id)} onBlur={() => setHot(null)}>
            <i style={{ background: r.color }} /><span>{r.label}</span><b>{r.n}</b>
          </button>
        ))}
      </div>
    </section>
  )
}

/** Shown until there is something to review. A step is ticked only when its rows exist. */
function FirstSteps({ carriers, clients, go, can }) {
  const steps = [
    { title: 'Add a carrier', text: 'Upload an insurer’s policy wordings and brief them.', done: carriers?.length > 0, action: 'Add a carrier', to: ['upload'], show: can('carriers.edit') },
    { title: 'Add a client', text: 'Record the business and the risk you want covered.', done: clients?.length > 0, action: 'Add a client', to: ['clients', 'new'], show: can('clients.edit') },
    { title: 'Analyse the client’s documents', text: 'Open the client and upload its papers. The review backlog then appears here.', done: false, action: 'Go to clients', to: ['clients'], show: true },
  ]
  const next = steps.findIndex((s) => !s.done)
  return (
    <section className="panel">
      <h2>Get started</h2>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? 'is-done' : i === next ? 'is-next' : ''}>
            <span className="mark">{s.done ? <Icon name="check" size={16} /> : i + 1}</span>
            <div><b>{s.title}</b><small>{s.text}</small></div>
            {s.show && <button className={i === next ? 'btn-primary' : 'btn-ghost'} onClick={() => go(...s.to)}>{s.action}</button>}
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function Home({ me, go, onOpenClient }) {
  const [stats, setStats] = useState(null)
  const [carriers, setCarriers] = useState(null)
  const [clients, setClients] = useState(null)
  const [health, setHealth] = useState(null)
  const [review, setReview] = useState(null)
  const [queue, setQueue] = useState(null)
  const [error, setError] = useState(null)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    const put = (set) => (v) => alive.current && set(v)
    getInsights().then(put(setStats)).catch((e) => alive.current && setError(e.message))
    listCarriers().then((d) => put(setCarriers)(d.carriers || [])).catch(() => {})
    listClients().then((d) => put(setClients)(d.clients || [])).catch(() => {})
    getHealth().then(put(setHealth)).catch(() => {})
    // The queue call brings the queue up to date first, so the numbers are read after it.
    getReviewQueue({ state: 'open', page_size: 5 }).then(put(setQueue)).catch(() => {})
      .finally(() => getReviewSummary().then(put(setReview)).catch((e) => alive.current && setError(e.message)))
    return () => { alive.current = false }
  }, [])

  const unbriefed = (carriers || []).filter((c) => !c.has_summary)
  const unmatched = (clients || []).filter((c) => !c.last_matched_at)
  const down = Object.values(health?.services || {}).filter((s) => !['connected', 'not_configured'].includes(s.status))
  const can = (p) => me.permissions.includes(p)

  // Only things that are genuinely waiting. With nothing to do, the panel is left out.
  const todo = [
    down.length && { key: 'services', urgent: true, text: `${plural(down.length, 'service')} not running. Briefing and matching may fail.`, action: 'Open settings', to: ['health'] },
    unbriefed.length && { key: 'unbriefed', text: `${plural(unbriefed.length, 'carrier')} uploaded but not briefed: ${unbriefed[0].name}${unbriefed.length > 1 ? ' and others' : ''}`, action: 'Go to carriers', to: ['carriers'] },
    unmatched.length && { key: 'unmatched', text: `${plural(unmatched.length, 'client')} with no cover matched yet`, action: 'Go to clients', to: ['clients'] },
  ].filter(Boolean)

  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const conflicts = review?.open_by_kind.fact_conflict || 0
  const caught = (stats?.verdicts?.mismatch || 0) + (stats?.verdicts?.wrong_document || 0)
  const drafting = stats ? stats.drafts - stats.drafts_approved : 0

  return (
    <div className="home">
      <header className="home-head">
        <h1>{hello}, {me.user.display_name.split(' ')[0]}</h1>
        <p>
          {!review ? 'Bringing your numbers up to date…'
            : review.open === 0 ? 'Nothing is waiting for a decision. Nothing is sent to an insurer without you reading it first.'
              : `${plural(review.open, 'item needs', 'items need')} a person’s decision.${conflicts ? ` ${plural(conflicts, 'is a conflict', 'are conflicts')} between documents.` : ''}`}
        </p>
      </header>
      {error && <div className="banner bad" role="alert">{error}</div>}

      <section className="kpis" aria-label="Key numbers">
        <Kpi label="Review items settled" value={review?.settled} of={review?.total || null} note={review && 'Nothing to review yet'}
          share={review?.total ? Math.round((review.settled / review.total) * 100) : null} onClick={() => go('review-queue')} />
        <Kpi label="Clients on file" value={stats?.clients} onClick={() => go('clients')}
          note={clients && (!clients.length ? 'None added yet' : unmatched.length ? `${unmatched.length} not matched to cover yet` : 'All matched to cover')} />
        <Kpi label="Carriers briefed" value={stats?.carriers_briefed} of={stats?.carriers || null} onClick={() => go('carriers')}
          note={carriers && (!carriers.length ? 'None added yet' : unbriefed.length ? `${unbriefed.length} waiting for a briefing` : 'None waiting')} />
        <Kpi label="Drafts signed off" value={stats?.drafts_approved} of={stats?.drafts || null} onClick={() => go('review')}
          note={stats && (!stats.drafts ? 'None written yet' : drafting ? `${drafting} still being worked on` : 'None waiting')} />
      </section>

      {todo.length > 0 && (
        <section className="panel todo">
          <h2>Waiting on you</h2>
          {todo.map((t) => (
            <button className={`todo-row ${t.urgent ? 'is-urgent' : ''}`} key={t.key} onClick={() => go(...t.to)}>
              <span className="todo-dot" /><span className="todo-text">{t.text}</span>
              <span className="todo-go">{t.action}<Icon name="arrow" size={16} /></span>
            </button>
          ))}
        </section>
      )}

      {!review && !error && <div className="split"><div className="panel skeleton" /><div className="panel skeleton" /></div>}
      {review && review.total === 0 && (
        <FirstSteps carriers={carriers} clients={clients} go={go} can={can} />
      )}
      {review?.total > 0 && (
        <>
          <div className="split">
            <Backlog days={review.days} />
            <Waiting counts={review.open_by_kind} open={review.open} onPick={(kind) => go('review-queue', kind)} />
          </div>
          <div className="split">
            <section className="panel">
              <div className="panel-head"><div><h2>Next to review</h2></div>
                <button className="link" onClick={() => go('review-queue')}>Open queue</button></div>
              {queue?.items.length === 0 && <p className="kx-meta">No open items.</p>}
              <div className="next">
                {(queue?.items || []).map((i) => (
                  <button key={i.item_id} className="next-row" onClick={() => go('review-queue', 'item', i.item_id)}>
                    <span className="next-title"><span title={i.title}>{i.title}</span><small>{i.client_name || 'No client yet'}</small></span>
                    <span className={`tag ${KIND[i.kind][1]}`}>{KIND[i.kind][0]}</span>
                    <span className="next-who">{i.assignee?.display_name || 'No one yet'}</span>
                    <Icon name="chevron" size={16} />
                  </button>
                ))}
              </div>
            </section>
            <section className="panel">
              <div className="panel-head"><div><h2>Clients</h2><p>Share of review items still <b className="hot">open</b></p></div></div>
              {review.by_client.length === 0 && <p className="kx-meta">No review items are linked to a client yet.</p>}
              {review.by_client.map((c) => {
                return (
                  <button key={c.client_id} className="client-row" onClick={() => onOpenClient(c.client_id)}>
                    <span className="client-name">{c.name}</span><span><b>{c.open}</b> of {c.total} open</span>
                    <span className="client-bar" aria-hidden="true"><i style={{ '--w': `${(c.open / c.total) * 100}%` }} /></span>
                  </button>
                )
              })}
            </section>
          </div>
        </>
      )}

      <section className="quick" aria-label="Quick actions">
        {[
          can('clients.edit') && ['clients', 'Add a client', 'Match one risk against every carrier', ['clients', 'new']],
          can('carriers.edit') && ['doc', 'Add a carrier', 'Upload policy wordings and brief them', ['upload']],
          ['ask', 'Ask the library', 'Answers with the section and page', ['ask']],
          ['review', 'See how it is doing', 'What the tool gets right and wrong', ['review']],
        ].filter(Boolean).map(([icon, title, text, to]) => (
          <button key={title} onClick={() => go(...to)}>
            <span className="quick-icon"><Icon name={icon} size={21} /></span>
            <span><b>{title}</b><small>{text}</small></span>
          </button>
        ))}
      </section>

      {stats && (
        <p className="home-foot">
          So far: <b>{stats.matches_run}</b> {stats.matches_run === 1 ? 'match' : 'matches'} run, <b>{stats.gap_reports}</b> paperwork {stats.gap_reports === 1 ? 'check' : 'checks'}, <b>{caught}</b> bad {caught === 1 ? 'document' : 'documents'} caught.
        </p>
      )}
    </div>
  )
}
