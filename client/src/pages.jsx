import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'

const LABEL = { 0: 'No run', 1: '1 run', 2: '2 runs', 4: 'FOUR', 6: 'SIX', W: 'WICKET', Wd: 'Wide' }
export const Chip = ({ b }) => <span className={'chip c' + b.result} title={LABEL[b.result]}>{b.result}</span>

function openSlot(last) {
  if (!last) return { innings: 1, over: 1 }
  if (last.wickets >= 10 || last.legal >= 120 || last.overNo >= 20) return { innings: last.innings + 1, over: 1 }
  return { innings: last.innings, over: last.overNo + 1 }
}

function stats(balls) {
  const bat = {}, bowl = {}
  for (const b of balls) {
    const p = (bat[b.batter] ??= { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false })
    const q = (bowl[b.bowler] ??= { name: b.bowler, balls: 0, runs: 0, wickets: 0 })
    q.runs += b.ballRuns
    if (b.result !== 'Wd') { p.balls++; q.balls++; p.runs += b.ballRuns }
    if (b.result === 4) p.fours++
    if (b.result === 6) p.sixes++
    if (b.result === 'W') { p.out = true; q.wickets++ }
  }
  return { batters: Object.values(bat), bowlers: Object.values(bowl) }
}

export function Feed({ balls, limit }) {
  if (!balls.length) return <p className="muted">Waiting for the first ball...</p>
  return (
    <ul className="feed">
      {balls.slice(-limit).reverse().map((b) => (
        <li key={b.seq}>
          <Chip b={b} />
          <div>
            <b>{b.overs} ov</b> · {b.bowler} to {b.batter} · {LABEL[b.result]}
            <div className="muted">{b.ai ? '🎙️ ' : ''}{b.commentary}</div>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function Scorecard({ balls }) {
  if (!balls.length) return null
  const { batters, bowlers } = stats(balls)
  return (
    <section className="card">
      <h2>Scorecard</h2>
      <div className="scroll">
        <table>
          <thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th></tr></thead>
          <tbody>{batters.map((p) => <tr key={p.name}><th scope="row">{p.name}{p.out ? <small> out</small> : ''}</th><td>{p.runs}</td><td>{p.balls}</td><td>{p.fours}</td><td>{p.sixes}</td></tr>)}</tbody>
        </table>
        <table>
          <thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">R</th><th scope="col">W</th></tr></thead>
          <tbody>{bowlers.map((q) => <tr key={q.name}><th scope="row">{q.name}</th><td>{Math.floor(q.balls / 6)}.{q.balls % 6}</td><td>{q.runs}</td><td>{q.wickets}</td></tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

export function Leaderboard() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const load = () => api('/api/matches/demo/leaderboard').then((d) => { setRows(d.leaderboard); setError('') }).catch((e) => setError(e.message))
    load()
    const timer = setInterval(load, 5000)
    return () => clearInterval(timer)
  }, [])
  return (
    <section className="card">
      <h2>🏆 Leaderboard</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!rows && !error && <p className="muted">Loading...</p>}
      {rows && !rows.length && <p className="muted">No points yet. Predict an over to get on the board.</p>}
      {rows?.length > 0 && (
        <table>
          <thead><tr><th scope="col">Rank</th><th scope="col">Fan</th><th scope="col">Points</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.rank}><td>{r.rank}</td><th scope="row">{r.name}</th><td>{r.points}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  )
}

export function Predict({ balls, user }) {
  const [mine, setMine] = useState([])
  const [message, setMessage] = useState('')
  const slot = openSlot(balls.at(-1))
  const load = useCallback(() => { if (user) api('/api/matches/demo/predictions').then((d) => setMine(d.predictions)).catch(() => {}) }, [user])
  useEffect(() => { load() }, [load, slot.over, slot.innings])
  const picked = mine.find((p) => p.innings === slot.innings && p.over === slot.over)

  async function predict(bucket) {
    setMessage('')
    try {
      await api('/api/matches/demo/predictions', { ...slot, bucket })
      load()
    } catch (e) { setMessage(e.message) }
  }

  return (
    <>
      <section className="card">
        <h2>🎯 Predict over {slot.over}</h2>
        <p className="muted">Innings {slot.innings}. How many runs? Locks when the over starts. Right = 10 points, next range = 3.</p>
        <div className="row">
          {['0-5', '6-10', '11+'].map((b) => (
            <button key={b} className={'big' + (picked?.bucket === b ? ' on' : '')} aria-pressed={picked?.bucket === b} disabled={!!picked} onClick={() => predict(b)}>{b} runs</button>
          ))}
        </div>
        <p aria-live="polite">{picked ? `Locked in: ${picked.bucket} runs for over ${picked.over}.` : ''}</p>
        {message && <p className="error" role="alert">{message}</p>}
        {mine.length > 0 && <ul className="plain">{mine.map((p) => <li key={p.innings + '-' + p.over}>Innings {p.innings}, over {p.over}: {p.bucket} → <b>{p.points === null ? 'waiting' : p.points + ' points'}</b></li>)}</ul>}
      </section>
      <Leaderboard />
    </>
  )
}

export function Chat({ chat }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const box = useRef(null)
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight }, [chat])

  async function send(e) {
    e.preventDefault()
    setError('')
    setSending(true)
    try {
      await api('/api/matches/demo/chat', { text })
      setText('')
    } catch (err) { setError(err.message) }
    setSending(false)
  }

  return (
    <section className="card">
      <h2>💬 Fan chat</h2>
      <div className="chat" ref={box} aria-live="polite">
        {chat.length ? chat.map((m) => <p key={m.id}><b>{m.name}:</b> {m.text}</p>) : <p className="muted">No messages yet. Say hello!</p>}
      </div>
      <form className="row" onSubmit={send}>
        <input aria-label="Chat message" value={text} maxLength={200} required placeholder="Say something about the match" onChange={(e) => setText(e.target.value)} />
        <button className="primary" disabled={sending}>{sending ? 'Checking...' : 'Send'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function Ask() {
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition

  async function ask(q) {
    if (!q.trim()) return
    setBusy(true)
    setAnswer('')
    try { setAnswer((await api('/api/matches/demo/ask', { question: q })).answer) } catch (e) { setAnswer(e.message) }
    setBusy(false)
  }

  function listen() {
    const mic = new Speech()
    mic.lang = 'en-IN'
    mic.onresult = (e) => { const said = e.results[0][0].transcript; setQuestion(said); ask(said) }
    mic.onerror = () => setAnswer('Could not hear you. Type your question instead.')
    mic.start()
  }

  return (
    <section className="card">
      <h2>🤖 Ask the match</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(question) }}>
        <input aria-label="Your question" value={question} maxLength={200} placeholder="Who is the top scorer?" onChange={(e) => setQuestion(e.target.value)} />
        {Speech && <button type="button" onClick={listen} aria-label="Ask by voice">🎤</button>}
        <button className="primary" disabled={busy}>Ask</button>
      </form>
      <div className="row">
        {['Who is the top scorer?', 'How many sixes so far?', 'Who is the best bowler?'].map((q) => <button key={q} onClick={() => { setQuestion(q); ask(q) }}>{q}</button>)}
      </div>
      <p aria-live="polite">{busy ? 'Thinking...' : answer}</p>
    </section>
  )
}

export function Login({ onUser }) {
  const [signup, setSignup] = useState(true)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api(signup ? '/api/auth/signup' : '/api/auth/login', form)
      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))
      onUser(data.user)
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  return (
    <form className="card login" onSubmit={submit}>
      <h2>{signup ? 'Create your account' : 'Log in'}</h2>
      {signup && <label>Name<input value={form.name} onChange={set('name')} required autoComplete="name" /></label>}
      <label>Email<input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></label>
      <label>Password<input type="password" minLength={6} value={form.password} onChange={set('password')} required autoComplete={signup ? 'new-password' : 'current-password'} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Please wait...' : signup ? 'Sign up' : 'Log in'}</button>
      <button type="button" className="link" onClick={() => setSignup(!signup)}>{signup ? 'I already have an account' : 'Create a new account'}</button>
    </form>
  )
}
