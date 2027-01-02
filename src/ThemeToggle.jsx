import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'

  function toggle() {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    setDark(!dark)
    try {
      localStorage.setItem('expense-theme', next)
    } catch {
      // The current tab can still switch themes when storage is blocked.
    }
  }

  return <button type="button" aria-label={label} title={label} onClick={toggle}
    className="grid size-10 shrink-0 place-items-center rounded-full text-accent hover:bg-sand">
    {dark ? <Sun size={20}/> : <Moon size={20}/>}
  </button>
}
