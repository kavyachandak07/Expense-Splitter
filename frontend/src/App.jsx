import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import Groups from './Groups'

function App() {
  const [session, setSession] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => setSession(newSession)
    )
    return () => listener.subscription.unsubscribe()
  }, [])

  async function handleSignUp() {
    const { error } = await supabase.auth.signUp({ email, password })
    setMessage(error ? error.message : 'Signed up successfully!')
  }

  async function handleLogin() {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setMessage(error ? error.message : '')
  }

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  if (session) {
    return (
      <div>
        <h1>Expense Splitter</h1>
        <p>Logged in as {session.user.email}</p>
        <button onClick={handleLogout}>Log out</button>
        <Groups userId ={session.user.id} />
      </div>
    )
  }

  return (
    <div>
      <h1>Expense Splitter</h1>
      <input
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <br />
      <input
        type="password"
        placeholder="Password (min 6 characters)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <br />
      <button onClick={handleSignUp}>Sign up</button>
      <button onClick={handleLogin}>Log in</button>
      <p>{message}</p>
    </div>
  )
}

export default App