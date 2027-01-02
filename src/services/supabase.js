import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase = url && key ? createClient(url, key) : null

export async function isGoogleEnabled(signal) {
  const response = await fetch(url + '/auth/v1/settings', {
    headers: { apikey: key },
    signal,
  })
  return response.ok && (await response.json()).external?.google === true
}
