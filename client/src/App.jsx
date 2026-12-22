import Auth from './Auth.jsx'
import { useEffect, useState } from 'react'

const css = `
body { margin: 0; background: #eef1f4; }
#root { width: 100% !important; max-width: 100% !important; margin: 0; border: 0 !important; text-align: left; }
.top { background: #009270; color: white; padding: 16px; font-size: 22px; font-weight: bold; }
.wrap { max-width: 600px; margin: 0 auto; padding: 12px; font-family: system-ui, sans-serif; color: #222; }
.card { background: white; border-radius: 12px; padding: 16px; margin-bottom: 12px; box-shadow: 0 1px 4px #0002; }
.live { color: #d32f2f; font-weight: bold; font-size: 13px; }
.score { font-size: 44px; font-weight: bold; line-height: 1.2; margin: 6px 0; }
.row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid #eee; }
.ball { width: 34px; height: 34px; border-radius: 50%; background: #e0e0e0; display: flex; align-items: center; justify-content: center; font-weight: bold; }
.b4 { background: #1976d2; color: white; }
.b6 { background: #7b1fa2; color: white; }
.bW { background: #d32f2f; color: white; }
`

const text = { 0: 'No run', 1: '1 run', 2: '2 runs', 4: 'FOUR!', 6: 'SIX!', W: 'WICKET!', Wd: 'Wide' }

export default function App() {
  const [balls, setBalls] = useState([])

  useEffect(() => {
    let socket, lastSeq = 0, stopped = false

    function connect() {
      const base = import.meta.env.DEV ? 'ws://localhost:4000' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
      socket = new WebSocket(`${base}/ws?matchId=demo&since=${lastSeq}`)
      socket.onmessage = (event) => {
        const ball = JSON.parse(event.data)
        lastSeq = ball.seq
        setBalls((old) => [ball, ...old])
      }
      socket.onclose = () => {
        if (!stopped) setTimeout(connect, 1000)
      }
    }

    connect()
    return () => { stopped = true; socket.close() }
  }, [])

  const latest = balls[0]
  let rate = '0.00'
  if (latest) {
    const [over, part] = latest.overs.split('.').map(Number)
    const count = over * 6 + part
    if (count) rate = (latest.runs * 6 / count).toFixed(2)
  }

  return (
    <>
      <style>{css}</style>
      <div className="top">🏏 Krikbuzz Live</div>
      <div className="wrap">
        <Auth />
        <div className="card">
          <div className="live">● LIVE · Demo Match</div>
          {latest ? (
            <>
              <div className="score">{latest.runs}/{latest.wickets}</div>
              <div>Overs: {latest.overs} / 20 · Run rate: {rate}</div>
            </>
          ) : (
            <p>Loading score...</p>
          )}
        </div>
        <div className="card">
          <b>Ball by ball</b>
          {balls.slice(0, 12).map((b) => (
            <div className="row" key={b.seq}>
              <span className={`ball b${b.result}`}>{b.result}</span>
              <span>{b.overs} ov · {text[b.result]}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}