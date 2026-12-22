import { useEffect, useState } from 'react'

export default function App() {
  const [balls, setBalls] = useState([])          // vachina balls list

  useEffect(() => {
    let socket, lastSeq = 0, stopped = false

    function connect() {                          // server ki connect
    const base = import.meta.env.DEV ? 'ws://localhost:4000' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`
socket = new WebSocket(`${base}/ws?matchId=demo&since=${lastSeq}`)
      socket.onmessage = (event) => {             // ball vachinappudu
        const ball = JSON.parse(event.data)
        lastSeq = ball.seq                        // last ball gurtupettuko
        setBalls((old) => [ball, ...old])         // kotha ball paina
      }
      socket.onclose = () => {                    // net poyite malli try
        if (!stopped) setTimeout(connect, 1000)
      }
    }

    connect()
    return () => { stopped = true; socket.close() }
  }, [])

  const latest = balls[0]                         // tajaa ball

  return (
    <main>
      <h1>Krikbuzz Live</h1>
      {latest ? (
        <h2>{latest.runs}/{latest.wickets} ({latest.overs} ov)</h2>
      ) : (
        <p>Waiting for first ball...</p>
      )}
      <ul>
        {balls.slice(0, 12).map((b) => (
          <li key={b.seq}>Ball {b.seq}: {b.result}</li>
        ))}
      </ul>
    </main>
  )
}