import Chat from './Chat.jsx'
import AI from './AI.jsx'
import { useEffect, useState } from 'react'
import Auth from './Auth.jsx'

const css = `
body { margin: 0; background: #eef1f4; }
#root { width: 100% !important; max-width: 100% !important; margin: 0; border: 0 !important; text-align: left; }
.top { background: #009270; color: white; padding: 14px 16px; font-size: 20px; font-weight: bold; display: flex; justify-content: space-between; }
.top button { border: 0; border-radius: 6px; padding: 6px 12px; }
.wrap { max-width: 600px; margin: 0 auto; padding: 12px; font-family: system-ui, sans-serif; color: #222; }
.card { background: white; border-radius: 12px; padding: 16px; margin-bottom: 12px; box-shadow: 0 1px 4px #0002; }
.pic { width: 100%; display: block; border-radius: 12px; margin-bottom: 12px; }
.teams { display: flex; justify-content: space-between; align-items: center; margin: 12px 0; font-weight: bold; gap: 12px; }
.logo { width: 48px; height: 48px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; color: white; margin-right: 8px; }
.score { font-size: 44px; font-weight: bold; line-height: 1.2; }
.menu { display: flex; gap: 8px; margin-bottom: 12px; }
.menu button { flex: 1; padding: 10px; border: 0; border-radius: 8px; background: white; font-weight: bold; cursor: pointer; }
.menu button.on { background: #009270; color: white; }
.live { color: #d32f2f; font-weight: bold; font-size: 13px; }
.over { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid #eee; }
.ball { width: 34px; height: 34px; border-radius: 50%; background: #e0e0e0; display: flex; align-items: center; justify-content: center; font-weight: bold; }
.b4 { background: #1976d2; color: white; }
.b6 { background: #7b1fa2; color: white; }
.bW { background: #d32f2f; color: white; }
`

const text = { 0: 'No run', 1: '1 run', 2: '2 runs', 4: 'FOUR!', 6: 'SIX!', W: 'WICKET!', Wd: 'Wide' }
const chip = (b) => <span className={'ball b' + b.result} key={b.seq}>{b.result}</span>

function Home({ tab }) {
  const [balls, setBalls] = useState([])

  useEffect(() => {
    let socket, lastSeq = 0, stopped = false
    function connect() {
      const base = import.meta.env.DEV ? 'ws://localhost:4000' : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host
      socket = new WebSocket(base + '/ws?matchId=demo&since=' + lastSeq)
      socket.onmessage = (event) => {
        const ball = JSON.parse(event.data)
        lastSeq = ball.seq
        setBalls((old) => [ball, ...old].slice(0, 30))
      }
      socket.onclose = () => { if (!stopped) setTimeout(connect, 1000) }
    }
    connect()
    return () => { stopped = true; socket.close() }
  }, [])

  const latest = balls[0]
  let rate = '0.00', thisOver = []
  if (latest) {
    const [over, part] = latest.overs.split('.').map(Number)
    const count = over * 6 + part
    if (count) rate = (latest.runs * 6 / count).toFixed(2)
    const current = Math.floor(Math.max(count - 1, 0) / 6)
    thisOver = balls.filter((b) => {
      const [o, p] = b.overs.split('.').map(Number)
      return b.innings === latest.innings && Math.floor(Math.max(o * 6 + p - (b.result === 'Wd' ? 0 : 1), 0) / 6) === current
    }).reverse()
  }

  return (
    <>
      {tab === 'Home' && <img className="pic" src="/banner.svg" alt="Cricket stadium" />}
      <div className="card">
        <div className="live">● LIVE · Demo T20 Match</div>
        <div className="teams">
          <span><span className="logo" style={{ background: '#e65100' }}>HH</span>Hyderabad Hawks</span>
          <span>vs</span>
          <span><span className="logo" style={{ background: '#1565c0' }}>MM</span>Mumbai Mariners</span>
        </div>
        {latest ? (
          <>
            <div className="score">{latest.runs}/{latest.wickets}</div>
            <div>Overs: {latest.overs} / 20 · Run rate: {rate}</div>
            <p><b>This over</b></p>
            <div className="over">{thisOver.map(chip)}</div>
          </>
        ) : <p>Loading score...</p>}
      </div>
      {tab === 'AI' && <AI />}
      {tab === 'Live' && <div className="card">
        <b>Ball by ball</b>
        {balls.slice(0, 12).map((b) => (
          <div className="row" key={b.seq}>{chip(b)}<span>{b.overs} ov · {text[b.result]}</span></div>
        ))}
      </div>}
    </>
  )
}

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'))
  const [tab, setTab] = useState('Home')
  const logout = () => { localStorage.clear(); setUser(null) }

  return (
    <>
      <style>{css}</style>
      <div className="top">
        <span>🏏 Krikbuzz Live</span>
        {user && <span>{user.name} <button onClick={logout}>Log out</button></span>}
      </div>
      <div className="wrap">
        {user ? (
          <>
            <div className="menu">
              {['Home', 'Live', 'AI', 'Chat'].map((t) => (
                <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
              ))}
            </div>
            <Home tab={tab} />
            {tab === 'Chat' && <Chat />}
          </>
        ) : (
          <>
            <img className="pic" src="/banner.svg" alt="Cricket stadium" />
            <Auth onUser={setUser} />
          </>
        )}
      </div>
    </>
  )
}
