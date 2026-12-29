import { useEffect, useState } from 'react'

export function reducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/** Counts from the last shown number to `target`. Shows it at once if the user prefers less motion. */
export function useCountUp(target, ms = 700) {
  const [shown, setShown] = useState(reducedMotion() ? target : 0)
  useEffect(() => {
    if (target == null) return undefined
    if (reducedMotion()) { setShown(target); return undefined }
    let raf
    let from
    const start = performance.now()
    const step = (now) => {
      const t = Math.min(1, (now - start) / ms)
      setShown((cur) => {
        if (from === undefined) from = cur || 0
        return Math.round(from + (target - from) * (1 - (1 - t) ** 3))
      })
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    // A tab in the background gets no frames; make sure the true number is never missing.
    const done = setTimeout(() => setShown(target), ms + 150)
    return () => { cancelAnimationFrame(raf); clearTimeout(done) }
  }, [target, ms])
  return target == null ? null : shown
}
