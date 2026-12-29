import { useEffect, useMemo, useRef, useState } from 'react'

import { searchClients } from '../api'
import Icon from './Icon'

/** Ctrl/⌘ K: jump to any page, start an action, or open a client by name. */
export default function CommandPalette({ commands, onOpenClient, onClose }) {
  const [text, setText] = useState('')
  const [clients, setClients] = useState([])
  const [at, setAt] = useState(0)
  const ref = useRef(null)
  const listRef = useRef(null)
  const q = text.trim().toLowerCase()

  useEffect(() => { ref.current?.showModal() }, [])
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      searchClients({ q, status: 'active', page: 1, page_size: 6 })
        .then((d) => live && setClients(d.clients)).catch(() => live && setClients([]))
    }, q ? 180 : 0)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  const rows = useMemo(() => [
    ...commands.filter((c) => !q || `${c.label} ${c.group} ${c.words || ''}`.toLowerCase().includes(q)),
    ...clients.map((c) => ({
      id: c.client_id, group: 'Clients', icon: 'clients', label: c.business_name,
      hint: [c.industry, c.city].filter(Boolean).join(', '), run: () => onOpenClient(c.client_id),
    })),
  ], [commands, clients, q, onOpenClient])
  useEffect(() => { setAt(0) }, [q])
  useEffect(() => { listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [at])

  const run = (row) => { if (row) { onClose(); row.run() } }
  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(rows.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) }
    if (e.key === 'Enter') { e.preventDefault(); run(rows[at]) }
  }
  return (
    <dialog ref={ref} className="dialog palette" aria-label="Search and jump" onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}>
      <div className="palette-field">
        <Icon name="search" />
        <input autoFocus role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={`cmd-${at}`}
          aria-label="Search clients, pages and actions" placeholder="Search clients, pages and actions"
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
        <button type="button" className="icon-button" aria-label="Close" onClick={onClose}><Icon name="close" size={17} /></button>
      </div>
      <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
        {rows.length === 0 && <p className="kx-meta">Nothing matches “{text}”.</p>}
        {rows.map((r, i) => (
          <div key={`${r.group}-${r.id}`}>
            {r.group !== rows[i - 1]?.group && <div className="palette-group">{r.group}</div>}
            <button type="button" id={`cmd-${i}`} role="option" aria-selected={i === at} tabIndex={-1} className="palette-row"
              onMouseMove={() => at !== i && setAt(i)} onClick={() => run(r)}>
              <Icon name={r.icon} /><span>{r.label}</span>{r.hint && <span className="kx-meta">{r.hint}</span>}
            </button>
          </div>
        ))}
      </div>
      <div className="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> move <kbd>Enter</kbd> open <kbd>Esc</kbd> close</div>
    </dialog>
  )
}
