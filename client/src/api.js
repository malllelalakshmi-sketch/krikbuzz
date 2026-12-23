import { useCallback, useEffect, useState } from 'react'

export async function api(path, body) {
  const token = localStorage.getItem('token')
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && token) window.dispatchEvent(new Event('logout'))
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.')
  return data
}

// Loads the current innings, then follows the live feed. On reconnect it asks for every ball after lastSeq.
export function useMatch() {
  const [state, setState] = useState({ balls: [], summary: null, loading: true, error: '', online: false })
  const [chat, setChat] = useState([])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let socket, timer, stopped = false, lastSeq = 0

    function connect() {
      const base = import.meta.env.DEV ? 'ws://localhost:4000' : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host
      socket = new WebSocket(`${base}/ws?matchId=demo&since=${lastSeq}`)
      socket.onopen = () => setState((s) => ({ ...s, online: true }))
      socket.onmessage = (event) => {
        const m = JSON.parse(event.data)
        if (m.type === 'ball') {
          if (m.seq <= lastSeq) return
          lastSeq = m.seq
          setState((s) => ({ ...s, balls: [...s.balls, m].slice(-200) }))
        } else if (m.type === 'commentary') {
          setState((s) => ({ ...s, balls: s.balls.map((b) => (b.seq === m.seq ? { ...b, commentary: m.text, ai: true } : b)) }))
        } else if (m.type === 'chat') {
          setChat((c) => [...c, m.message].slice(-50))
        }
      }
      socket.onclose = () => {
        setState((s) => ({ ...s, online: false }))
        if (!stopped) timer = setTimeout(connect, 1500)
      }
    }

    async function load() {
      try {
        const data = await api('/api/matches/demo')
        const messages = await api('/api/matches/demo/chat').catch(() => ({ messages: [] }))
        if (stopped) return
        lastSeq = data.lastSeq
        setChat(messages.messages)
        setState({ balls: data.balls, summary: data.summary, loading: false, error: '', online: false })
        connect()
      } catch {
        if (stopped) return
        setState((s) => ({ ...s, loading: false, error: 'Could not load the match. Check your internet.' }))
      }
    }
    load()
    return () => { stopped = true; clearTimeout(timer); socket?.close() }
  }, [attempt])

  const retry = useCallback(() => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1) }, [])
  return { ...state, chat, retry }
}
