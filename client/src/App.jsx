import { useEffect, useState } from 'react'
import './App.css'
import Alerts from './Alerts.jsx'
import { useMatch } from './api.js'
import { Ask, Chat, Chip, Feed, Leaderboard, Login, Predict, Scorecard } from './pages.jsx'

const PAGES = [['home', '🏠', 'Home'], ['live', '🏏', 'Live score'], ['predict', '🎯', 'Predict'], ['chat', '💬', 'Fan chat'], ['ask', '🤖', 'Ask AI']]
const PRIVATE = ['predict', 'chat', 'ask']

function Score({ balls, online }) {
  const last = balls.at(-1)
  if (!last) return <section className="hero"><h1>Demo T20 Match</h1><p>Waiting for the first ball...</p></section>
  const rate = last.legal ? (last.runs * 6 / last.legal).toFixed(2) : '0.00'
  return (
    <section className="hero" aria-label="Live score">
      <p className="live">{online ? '● LIVE' : '○ Reconnecting...'} · Demo T20 · Innings {last.innings}</p>
      <h1>{last.battingTeam} <span>vs {last.bowlingTeam}</span></h1>
      <p className="score" aria-live="polite">{last.runs}/{last.wickets}</p>
      <p>Overs {last.overs} / 20 · Run rate {rate}</p>
      <p>At the crease: {last.nextBatter}, {last.nextNonStriker} · Bowler: {last.bowler}</p>
      <div className="over" aria-label="This over">{balls.filter((b) => b.overNo === last.overNo).map((b) => <Chip key={b.seq} b={b} />)}</div>
    </section>
  )
}

const pageNow = () => (PAGES.some(([id]) => id === location.hash.slice(1)) || location.hash === '#login' ? location.hash.slice(1) : 'home')

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'))
  const [page, setPage] = useState(pageNow)
  const match = useMatch()
  const balls = match.balls.filter((b) => b.batter && b.innings === match.balls.at(-1)?.innings)

  const logout = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null) }
  useEffect(() => {
    const change = () => { setPage(pageNow()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', change)
    window.addEventListener('logout', logout)
    return () => { window.removeEventListener('hashchange', change); window.removeEventListener('logout', logout) }
  }, [])

  const needsLogin = page === 'login' || (PRIVATE.includes(page) && !user)

  return (
    <>
      <header>
        <a className="logo" href="#home">🏏 Krikbuzz <em>Live</em></a>
        {user ? <span>Hi, {user.name} <button onClick={logout}>Log out</button></span> : <a className="btn" href="#login">Login</a>}
      </header>
      <nav aria-label="Main">
        {PAGES.map(([id, icon, label]) => (
          <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}><span aria-hidden="true">{icon}</span>{label}</a>
        ))}
      </nav>
      <main>
        {match.loading && <p className="card" role="status">Loading match...</p>}
        {match.error && <div className="card error" role="alert">{match.error} <button onClick={match.retry}>Try again</button></div>}
        {needsLogin ? (
          user ? <p className="card">You are logged in. <a href="#home">Go home</a></p> : <Login onUser={(u) => { setUser(u); if (page === 'login') location.hash = 'home' }} />
        ) : (
          <>
            {(page === 'home' || page === 'live') && <Score balls={balls} online={match.online} />}
            {page === 'predict' && <Predict balls={match.balls} user={user} />}
            {page === 'chat' && <Chat chat={match.chat} />}
            {page === 'ask' && <Ask />}
            {(page === 'home' || page === 'live') && (
              <div className="grid">
                <div>
                  <section className="card"><h2>Ball by ball</h2><Feed balls={balls} limit={page === 'live' ? 60 : 8} /></section>
                  {page === 'live' && <Scorecard balls={balls} />}
                </div>
                <div>
                  {match.summary && (
                    <section className="card"><h2>📋 Innings {match.summary.innings} summary</h2><p><b>{match.summary.title}</b></p>
                      <ul>{match.summary.points.map((p) => <li key={p}>{p}</li>)}</ul></section>
                  )}
                  <Leaderboard />
                  {user && <Alerts />}
                  {!user && <section className="card promo"><h2>Play along</h2><p>Predict every over, chat with fans and ask the AI.</p><a className="btn" href="#login">Join free</a></section>}
                </div>
              </div>
            )}
          </>
        )}
      </main>
      <footer>Krikbuzz Live · Demo match with simulated balls · AI commentary can be wrong</footer>
    </>
  )
}
