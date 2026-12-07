import { useAuth } from './lib/AuthContext'
import LoginPage from './pages/LoginPage'
import LobbyPage from './pages/LobbyPage'
import PlayerPage from './pages/PlayerPage'
import MasterPage from './pages/MasterPage'
import DiaryMasterPage from './pages/DiaryMasterPage'
import DiaryPlayerPage from './pages/DiaryPlayerPage'
import PushNotificationsSetup from './components/PushNotifications'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useState } from 'react'
import { getNavigationState, goBackInApp, initializeNavigation, pushNavigationState } from './lib/navigation'

export default function App() {
  const { user, configError } = useAuth()
  const [view, setView] = useState({ page: 'lobby' })

  useEffect(() => {
    initializeNavigation({ page: 'lobby' })
    function handlePopState(event) {
      const navigation = getNavigationState(event.state)
      setView(navigation?.app || { page: 'lobby' })
    }

    window.addEventListener('popstate', handlePopState)
    let active = true
    let nativeBackListener
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('backButton', () => {
        const navigation = getNavigationState()
        if (navigation?.depth > 0) goBackInApp()
        else void CapacitorApp.exitApp()
      }).then(listener => {
        if (active) nativeBackListener = listener
        else listener.remove()
      }).catch(error => {
        console.error('Não foi possível registrar o botão voltar do Android:', error)
      })
    }

    return () => {
      active = false
      window.removeEventListener('popstate', handlePopState)
      nativeBackListener?.remove()
    }
  }, [])

  function navigateBack() {
    if (getNavigationState()?.depth > 0) goBackInApp()
    else setView({ page: 'lobby' })
  }

  function enterSpace(space, isMaster, spaceType) {
    const nextView = spaceType === 'diary'
      ? { page: isMaster ? 'diary-master' : 'diary-player', diary: space }
      : { page: isMaster ? 'master' : 'player', session: space }
    pushNavigationState({
      app: nextView,
      master: nextView.page === 'master' ? { screen: 'list' } : null,
      diaryMaster: nextView.page === 'diary-master' ? { screen: 'library' } : null,
      diaryPlayer: nextView.page === 'diary-player'
        ? { screen: 'library', folderId: null, folderStack: [null] }
        : null,
    })
    setView(nextView)
  }

  if (configError) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', background: 'radial-gradient(ellipse at 50% 30%, #072914 0%, #000000 65%)' }}>
        <div className="card" style={{ maxWidth: 520, width: '100%', padding: '2rem' }}>
          <h1>Configuração do Supabase faltando</h1>
          <p>O app precisa de um arquivo <code>.env</code> com as variáveis abaixo:</p>
          <pre style={{ background: '#111', color: '#a8ff94', padding: '1rem', borderRadius: 8 }}>VITE_SUPABASE_URL=...\nVITE_SUPABASE_ANON_KEY=...</pre>
          <p>Copie o modelo de <code>.env.example</code> e preencha seus dados do Supabase.</p>
        </div>
      </div>
    )
  }

  // Ainda carregando a sessão de auth
  if (user === undefined) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="spinner">
          <svg className="spinner-eye" width="28" height="18" viewBox="0 0 28 18">
            <defs>
              <radialGradient id="irisGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#af8434" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#000" stopOpacity="0" />
              </radialGradient>
            </defs>
            <path d="M1,9 Q14,-4 27,9 Q14,22 1,9 Z" fill="#0d2216" stroke="#af8434" strokeWidth="1.2" />
            <circle cx="14" cy="9" r="6" fill="#181301" stroke="#7a5510" strokeWidth="1" />
            <circle cx="14" cy="9" r="3.2" fill="#000" />
            <circle cx="14" cy="9" r="3.2" fill="url(#irisGlow)" opacity="0.6" />
            <circle cx="15.5" cy="7.5" r="1" fill="#e8b84b" opacity="0.7" />
          </svg>
        </div>
      </div>
    )
  }

  if (!user) return <LoginPage />

  if (view.page === 'diary-player') {
    return (
      <>
        <PushNotificationsSetup />
        <DiaryPlayerPage
          diary={view.diary}
        />
      </>
    )
  }

  if (view.page === 'diary-master') {
    return (
      <>
        <PushNotificationsSetup />
        <DiaryMasterPage
          diary={view.diary}
        />
      </>
    )
  }

  if (view.page === 'player') {
    return (
      <>
        <PushNotificationsSetup />
        <PlayerPage
          session={view.session}
        />
      </>
    )
  }

  if (view.page === 'master') {
    return (
      <>
        <PushNotificationsSetup />
        <MasterPage
          session={view.session}
          onBack={navigateBack}
        />
      </>
    )
  }

  return (
    <>
      <PushNotificationsSetup />
      <LobbyPage onEnterSpace={enterSpace} />
    </>
  )
}
