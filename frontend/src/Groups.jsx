import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import GroupDetail from './GroupDetail'
function Groups({userId}) {
  const [groups, setGroups] = useState([])
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [refresh, setRefresh] = useState(0)
   const [selected, setSelected] = useState(null)

  useEffect(() => {
    let ignore = false

    async function load() {
      const { data, error } = await supabase
        .from('groups')
        .select('id, name,created_by')
        .order('created_at', { ascending: false })
      if (ignore) return
      if (error) setMessage(error.message)
      else setGroups(data)
    }

    load()
    return () => {
      ignore = true
    }
  }, [refresh])

  async function handleCreate() {
    if (!name.trim()) return
    const { error } = await supabase.from('groups').insert({ name: name.trim() })
    if (error) {
      setMessage(error.message)
    } else {
      setName('')
      setMessage('')
      setRefresh((r) => r + 1)
    }
  }

    if (selected) {
    return (
      <GroupDetail
        group={selected}
        userId={userId}
        onBack={() => setSelected(null)}
      />
    )
  }


  return (
    <div>
      <h2>Your groups</h2>
      <input
        placeholder="New group name"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <button onClick={handleCreate}>Create group</button>
      <p>{message}</p>
       <ul>
        {groups.map((g) => (
          <li key={g.id}>
            <button onClick={() => setSelected(g)}>{g.name}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default Groups