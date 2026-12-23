import { useEffect, useState } from 'react'

export default function Chat() {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  const load = () => fetch('/api/chat').then((r) => r.json()).then((d) => setMessages(d.messages)).catch(() => {})
  useEffect(() => {
    load()
    const timer = setInterval(load, 3000)
    return () => clearInterval(timer)
  }, [])

  async function send(e) {
    e.preventDefault()
    setError('')
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
        body: JSON.stringify({ text })
      })
      const data = await res.json()
      if (!res.ok) return setError(data.error)
      setText('')
      load()
    } catch {
      setError('Server not reachable. Try again.')
    }
  }

  return (
    <form className="card" onSubmit={send}>
      <b>💬 Fan chat</b>
      {messages.map((m) => <p key={m.id}><b>{m.name}:</b> {m.text}</p>)}
      <input style={{ width: '100%', boxSizing: 'border-box', padding: 10, margin: '8px 0', fontSize: 16 }}
        value={text} maxLength={200} placeholder="Say something about the match" onChange={(e) => setText(e.target.value)} />
      <button style={{ padding: '8px 16px' }}>Send</button>
      {error && <p style={{ color: '#d32f2f' }}>{error}</p>}
    </form>
  )
}
