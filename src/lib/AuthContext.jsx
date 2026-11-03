import { createContext, useContext, useEffect, useState } from 'react'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { useToast } from '../components/Toast'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined) // undefined = loading
  const { toast } = useToast()

  useEffect(() => {
    if (supabaseConfigError) {
      setUser(null)
      return
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })
    return () => subscription.unsubscribe()
  }, [])

  async function signIn(email, password) {
    if (supabaseConfigError) throw supabaseConfigError
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async function signUp(email, password) {
    if (supabaseConfigError) throw supabaseConfigError
    const { error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
  }

  async function signOut() {
    if (supabaseConfigError) throw supabaseConfigError
    const token = localStorage.getItem('cosmos.push_token')
    if (token) {
      try {
        const { error } = await supabase.functions.invoke('notifications', {
          body: { action: 'unregister_device', token },
        })
        if (error) throw error
        localStorage.removeItem('cosmos.push_token')
      } catch (error) {
        console.error('Could not unregister push notification device:', error)
        toast('Não foi possível desativar as notificações deste aparelho.', 'error')
      }
    }

    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  return (
    <AuthContext.Provider value={{ user, signIn, signUp, signOut, configError: supabaseConfigError }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
