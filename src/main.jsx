import ThemeToggle from './ThemeToggle'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { AuthPage, AccountMenu } from './Auth'
import { Profile, useProfile } from './Profile'
import { ArrowLeftRight, LayoutDashboard, ReceiptText, Split, Users } from 'lucide-react'
import { Dashboard, Groups } from './pages'
import { Settlements } from './Settlements'
import { Expenses } from './Expenses'
import './index.css'

const routes = [
  ['/', 'Dashboard', LayoutDashboard, Dashboard],
  ['/groups', 'Groups', Users, Groups],
  ['/expenses', 'Expenses', ReceiptText, Expenses],
  ['/settlements', 'Settlements', ArrowLeftRight, Settlements],
]

function App() {
  const [auth, setAuth] = useState(null)
  const [failed, setFailed] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    let active = true
    let subscription
    import('./services/supabase').then(({ supabase }) => {
      if (!active) return
      if (!supabase) return setFailed(true)
      // Wait for INITIAL_SESSION before deciding whether to redirect.
      subscription = supabase.auth.onAuthStateChange((_, session) => {
        if (active) setAuth({ client: supabase.auth, supabase, user: session?.user })
      }).data.subscription
    }).catch(() => {
      if (active) setFailed(true)
    })
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  if (failed) return <p role="alert" className="wrap py-12">
    Sign-in is unavailable. Check your connection and Supabase settings, then reload.
  </p>
  if (!auth) return <p role="status" className="wrap py-12">Checking sign-in…</p>
  if (!auth.user) return <Routes>
    <Route path="/login" element={<AuthPage key="login" client={auth.client}/>}/>
    <Route path="/signup" element={<AuthPage key="signup" client={auth.client} signup/>}/>
    <Route path="*" element={<Navigate to="/login" state={{ from: pathname }} replace/>}/>
  </Routes>

  return <DashboardLayout key={auth.user.id} supabase={auth.supabase} user={auth.user}/>
}

function DashboardLayout({ supabase, user }) {
  const profile = useProfile(supabase, user.id)
  const { state } = useLocation()
  const destination = state?.from === '/profile' || routes.some(([path]) => path === state?.from) ? state.from : '/'
  return <>
    <header className="border-b border-rule">
      <div className="wrap flex flex-wrap items-center justify-between">
        <div className="flex items-center gap-3 py-4">
          <Split className="hidden min-[380px]:block bg-accent text-paper rounded-md p-2" size={42}/>
          <div className="brand">Expense Splitter
            <div className="edition">IITR Hostel Edition</div>
          </div>
        </div>
        <nav className="order-last flex w-full justify-between lg:order-none lg:w-auto lg:gap-5">
          {routes.map(([path, label, Icon]) =>
            <NavLink key={path} to={path}><Icon size={17}/>{label}</NavLink>)}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <ThemeToggle/>
          <AccountMenu client={supabase.auth} email={user.email} name={profile.name}/>
        </div>
      </div>
    </header>
    <main className="wrap py-6 md:py-10">
      <Routes>
        <Route path="/profile" element={<Profile profile={profile} user={user} supabase={supabase}/>}/>
        {routes.map(([path, label, , Page]) =>
          <Route key={path} path={path} element={<>
            {path !== '/' && <div className="mb-6">
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{label}</h1>
            </div>}
            <Page name={profile.name} supabase={supabase} userId={user.id}/>
          </>}/>)}
        <Route path="*" element={<Navigate to={destination} replace/>}/>
      </Routes>
    </main>
  </>
}

createRoot(document.getElementById('root')).render(
  <StrictMode><BrowserRouter><App/></BrowserRouter></StrictMode>
)
