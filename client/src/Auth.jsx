import { useState } from 'react'

const field = { display: 'block', width: '100%', boxSizing: 'border-box', padding: 10, marginTop: 8, fontSize: 16 }
const button = { ...field, background: '#009270', color: 'white', border: 0, borderRadius: 6 }

export default function Auth({ onUser }) {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'))
  const [signup, setSignup] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState('')

  const input = (key, label, type = 'text') => (
    <input style={field} type={type} placeholder={label} value={form[key]}
      onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
  )

  async function submit(e) {
    e.preventDefault()
    setError('')
    try {
      const res = await fetch('/api/auth/' + (signup ? 'signup' : 'login'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form)
      })
      const data = await res.json()
      if (!res.ok) return setError(data.error)
      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))
      onUser(data.user)
    } catch {
      setError('Server not reachable. Try again.')
    }
  }

  function logout() {
    localStorage.clear()
    setUser(null)
  }

  if (user) return (
    <div className="card">
      Hi <b>{user.name}</b> ({user.role}) <button onClick={logout}>Log out</button>
    </div>
  )

  return (
    <form className="card" onSubmit={submit}>
      <b>{signup ? 'Create account' : 'Log in'}</b>
      {signup && input('name', 'Name')}
      {input('email', 'Email', 'email')}
      {input('password', 'Password', 'password')}
      {error && <p style={{ color: '#d32f2f' }}>{error}</p>}
      <button style={button}>{signup ? 'Create account' : 'Log in'}</button>
      <p onClick={() => { setSignup(!signup); setError('') }} style={{ color: '#1976d2', cursor: 'pointer' }}>
        {signup ? 'Have an account? Log in' : 'New here? Create account'}
      </p>
    </form>
  )
}
