import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { useToast } from './Toast'
import { useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabase'

export default function PushNotificationsSetup() {
  const { user } = useAuth()
  const { toast } = useToast()

  useEffect(() => {
    if (!user || Capacitor.getPlatform() !== 'android') return

    let active = true
    const listeners = []

    async function addListener(event, callback) {
      const listener = await PushNotifications.addListener(event, callback)
      if (active) listeners.push(listener)
      else await listener.remove()
    }

    async function registerDevice(token) {
      const { error } = await supabase.functions.invoke('notifications', {
        body: { action: 'register_device', token },
      })
      if (error) {
        console.error('Could not register push notification device:', error)
        if (active) toast('Não foi possível ativar as notificações. Tente novamente mais tarde.', 'error')
        return
      }
      localStorage.setItem('cosmos.push_token', token)
    }

    async function setup() {
      await Promise.all([
        addListener('registration', ({ value }) => {
          void registerDevice(value).catch(error => {
            console.error('Could not register push notification device:', error)
            if (active) toast('Não foi possível ativar as notificações. Tente novamente mais tarde.', 'error')
          })
        }),
        addListener('registrationError', error => {
          console.error('Push notification registration failed:', error)
          if (active) toast('Não foi possível registrar este dispositivo para notificações.', 'error')
        }),
        addListener('pushNotificationReceived', notification => {
          if (active) toast(`${notification.title || 'Cosmos'}: ${notification.body || ''}`)
        }),
      ])
      if (!active) return

      await PushNotifications.createChannel({
        id: 'cosmos_notifications',
        name: 'Notificações do Cosmos',
        description: 'Avisos de campanhas, fichas e atualizações.',
        importance: 4,
        visibility: 0,
      })

      let permission = await PushNotifications.checkPermissions()
      if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
        permission = await PushNotifications.requestPermissions()
      }
      if (permission.receive !== 'granted') return
      await PushNotifications.register()
    }

    setup().catch(error => {
      console.error('Could not initialize push notifications:', error)
      if (active) toast('Não foi possível configurar as notificações neste aparelho.', 'error')
    })

    return () => {
      active = false
      Promise.all(listeners.map(listener => listener.remove())).catch(error => {
        console.error('Could not remove push notification listeners:', error)
      })
    }
  }, [user?.id, toast])

  return null
}
