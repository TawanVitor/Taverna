import { supabase } from './supabase'

export async function notifyAppEvent(event, details, toast) {
  try {
    const { error } = await supabase.functions.invoke('notifications', {
      body: { action: 'event', event, ...details },
    })
    if (error) throw error
  } catch (error) {
    console.error(`Could not send ${event} notification:`, error)
    toast('A alteração foi salva, mas não foi possível enviar a notificação.', 'error')
  }
}
