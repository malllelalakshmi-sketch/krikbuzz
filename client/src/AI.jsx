import { useEffect, useState } from 'react'

export default function AI() {
  const [list, setList] = useState([])
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')

  useEffect(() => {
    const load = () => fetch('/api/commentary').then((r) => r.json()).then((d) => setList(d.commentary)).catch(() => {})
    load()
    const timer = setInterval(load, 5000)
    return () => clearInterval(timer)
  }, [])

  async function ask(e) {
    e.preventDefault()
    setAnswer('Thinking...')
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
        body: JSON.stringify({ question })
      })
      const data = await res.json()
      setAnswer(data.answer || data.error)
    } catch {
      setAnswer('Server not reachable. Try again.')
    }
  }

  return (
    <>
      <div className="card">
        <b>🎙️ AI commentary</b>
        {list.length ? list.map((c) => <p key={c.seq}>{c.overs} ov: {c.text}</p>) : <p>Waiting for a big moment...</p>}
      </div>
      <form className="card" onSubmit={ask}>
        <b>🤖 Ask the match</b>
        <input style={{ width: '100%', boxSizing: 'border-box', padding: 10, margin: '8px 0', fontSize: 16 }}
          value={question} maxLength={200} placeholder="How many sixes so far?" onChange={(e) => setQuestion(e.target.value)} />
        <button style={{ padding: '8px 16px' }}>Ask</button>
        {answer && <p>{answer}</p>}
      </form>
    </>
  )
}
