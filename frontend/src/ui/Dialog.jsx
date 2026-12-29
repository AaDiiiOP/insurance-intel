import { useEffect, useRef, useState } from 'react'

/**
 * Styled replacements for window.confirm / window.prompt.
 *   if (!(await askConfirm({ title, body, action }))) return
 *   const reason = await askText({ title, label, action })   // null = cancelled
 * <DialogHost /> is mounted once, in App.
 */
let open = null
const ask = (options) => new Promise((resolve) => {
  if (open) open({ ...options, resolve })
  else resolve(options.text ? null : false)
})
export const askConfirm = (options) => ask({ danger: true, ...options })
export const askText = (options) => ask({ text: true, ...options })

export function DialogHost() {
  const [d, setD] = useState(null)
  const [value, setValue] = useState('')
  const ref = useRef(null)
  useEffect(() => { open = (o) => { setValue(''); setD(o) }; return () => { open = null } }, [])
  useEffect(() => { if (d) ref.current?.showModal() }, [d])
  if (!d) return null
  const finish = (result) => { d.resolve(result); setD(null) }
  const cancel = () => finish(d.text ? null : false)
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title"
      onCancel={(e) => { e.preventDefault(); cancel() }}
      onClick={(e) => e.target === ref.current && cancel()}>
      <form onSubmit={(e) => { e.preventDefault(); finish(d.text ? value : true) }}>
        <h2 id="dialog-title">{d.title}</h2>
        {d.body && <p>{d.body}</p>}
        {d.text && (
          <label>{d.label}<textarea rows={3} autoFocus value={value} onChange={(e) => setValue(e.target.value)} /></label>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn-ghost" onClick={cancel}>Cancel</button>
          <button type="submit" className={d.danger ? 'btn-danger is-solid' : 'btn-primary'}>{d.action}</button>
        </div>
      </form>
    </dialog>
  )
}
