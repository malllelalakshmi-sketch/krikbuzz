import { useEffect, useState } from 'react'
import { api } from './api.js'

const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const bytes = (key) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export default function Alerts() {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (supported) navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setOn(!!s && Notification.permission === 'granted')).catch(() => {})
  }, [])

  async function toggle() {
    setBusy(true)
    setNote('')
    try {
      const reg = await navigator.serviceWorker.ready
      const old = await reg.pushManager.getSubscription()
      if (on && old) {
        await api('/api/push/unsubscribe', { endpoint: old.endpoint })
        await old.unsubscribe()
        setOn(false)
      } else {
        if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked in your browser settings.')
        const { key } = await api('/api/push/key')
        const sub = old || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }))
        await api('/api/push/subscribe', { subscription: sub.toJSON() })
        setOn(true)
        setNote('Done! You will get a message when a wicket falls.')
      }
    } catch (e) {
      setNote(e.message)
    }
    setBusy(false)
  }

  if (!supported) return null
  return (
    <section className="card">
      <h2>🔔 Wicket alerts</h2>
      <button className="primary" onClick={toggle} disabled={busy}>{busy ? 'Please wait...' : on ? 'Turn off alerts' : 'Turn on alerts'}</button>
      <p className="muted" role="status">{note}</p>
    </section>
  )
}
