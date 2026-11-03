import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-release-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type PushMessage = {
  title: string
  body: string
  data?: Record<string, string>
}

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

let cachedAccessToken: { value: string; expiresAt: number } | null = null

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function encodeBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function encodeJsonBase64Url(value: unknown) {
  return encodeBase64Url(new TextEncoder().encode(JSON.stringify(value)))
}

async function getFirebaseAccessToken(account: Record<string, string>) {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.value
  }

  const now = Math.floor(Date.now() / 1000)
  const unsignedToken = [
    encodeJsonBase64Url({ alg: 'RS256', typ: 'JWT' }),
    encodeJsonBase64Url({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  ].join('.')
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '')
  const keyBytes = Uint8Array.from(atob(pem), character => character.charCodeAt(0))
  const privateKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(unsignedToken)),
  )
  const assertion = `${unsignedToken}.${encodeBase64Url(signature)}`
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  })
  if (!response.ok) throw new Error('Firebase authentication failed.')

  const result = await response.json()
  cachedAccessToken = {
    value: result.access_token,
    expiresAt: Date.now() + result.expires_in * 1000,
  }
  return result.access_token as string
}

async function sendToTokens(tokens: string[], notification: PushMessage) {
  if (tokens.length === 0) return

  const credentialJson = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (!credentialJson) throw new Error('Firebase service account is not configured.')
  const account = JSON.parse(credentialJson) as Record<string, string>
  const accessToken = await getFirebaseAccessToken(account)
  const endpoint = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`

  const results = await Promise.all(tokens.map(async token => {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: notification.title, body: notification.body },
          data: notification.data ?? {},
          android: {
            priority: 'HIGH',
            notification: { channel_id: 'cosmos_notifications' },
          },
        },
      }),
    })
    if (response.ok) return { token, ok: true }

    const result = await response.json().catch(() => null)
    const status = result?.error?.status
    if (status === 'UNREGISTERED') {
      await admin.from('push_devices').delete().eq('token', token)
    }
    return { token, ok: false }
  }))

  if (results.some(result => !result.ok)) {
    throw new Error('Firebase rejected one or more notifications.')
  }
}

async function sendToUsers(userIds: string[], notification: PushMessage) {
  const uniqueIds = [...new Set(userIds.filter(Boolean))]
  if (uniqueIds.length === 0) return

  const { data, error } = await admin
    .from('push_devices')
    .select('token')
    .in('user_id', uniqueIds)
  if (error) throw new Error('Could not load notification devices.')
  await sendToTokens((data ?? []).map(device => device.token), notification)
}

async function requireUser(request: Request) {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) throw new Error('Unauthorized.')
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data, error } = await userClient.auth.getUser()
  if (error || !data.user) throw new Error('Unauthorized.')
  return data.user
}

async function registerDevice(userId: string, token: string) {
  if (!token.trim() || token.length > 4096) throw new Error('Invalid device token.')
  const { error } = await admin.from('push_devices').upsert({
    user_id: userId,
    token,
    platform: 'android',
    updated_at: new Date().toISOString(),
  }, { onConflict: 'token' })
  if (error) throw new Error('Could not register this device.')

  const { error: welcomeError } = await admin
    .from('push_welcome_sent')
    .insert({ user_id: userId })
  if (welcomeError?.code === '23505') return
  if (welcomeError) throw new Error('Could not record the welcome notification.')

  try {
    await sendToTokens([token], {
      title: 'Bem-vindo ao Cosmos!',
      body: 'Sua próxima investigação começa aqui. Boas aventuras!',
      data: { type: 'welcome' },
    })
  } catch (error) {
    const { error: cleanupError } = await admin
      .from('push_welcome_sent')
      .delete()
      .eq('user_id', userId)
    if (cleanupError) console.error('Could not reset welcome notification delivery state.')
    throw error
  }
}

async function dispatchEvent(userId: string, event: string, body: Record<string, unknown>) {
  if (event === 'player_joined' || event === 'character_updated') {
    const characterId = body.characterId
    if (typeof characterId !== 'string') throw new Error('Invalid character.')
    const { data: character, error: characterError } = await admin
      .from('characters')
      .select('id, name, user_id, session_id')
      .eq('id', characterId)
      .single()
    if (characterError || !character) throw new Error('Character not found.')
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .select('id, name, master_id')
      .eq('id', character.session_id)
      .single()
    if (sessionError || !session) throw new Error('Campaign not found.')

    if (event === 'player_joined') {
      if (character.user_id !== userId || session.master_id === userId) throw new Error('Forbidden.')
      const { error: alreadySent } = await admin
        .from('push_join_notifications')
        .insert({ character_id: character.id })
      if (alreadySent?.code === '23505') return
      if (alreadySent) throw new Error('Could not record the join notification.')
      try {
        await sendToUsers([session.master_id], {
          title: 'Novo jogador na mesa',
          body: `${character.name} entrou na campanha "${session.name}".`,
          data: { type: event, sessionId: session.id, characterId: character.id },
        })
      } catch (error) {
        const { error: cleanupError } = await admin
          .from('push_join_notifications')
          .delete()
          .eq('character_id', character.id)
        if (cleanupError) console.error('Could not reset join notification delivery state.')
        throw error
      }
      return
    }

    if (session.master_id === userId && character.user_id !== userId) {
      await sendToUsers([character.user_id], {
        title: 'Ficha atualizada',
        body: `O mestre alterou sua ficha em "${session.name}".`,
        data: { type: event, sessionId: session.id, characterId: character.id },
      })
      return
    }
    if (session.master_id === userId && character.user_id === userId) return
    if (character.user_id === userId && session.master_id !== userId) {
      await sendToUsers([session.master_id], {
        title: 'Ficha atualizada',
        body: `${character.name} alterou a ficha na campanha "${session.name}".`,
        data: { type: event, sessionId: session.id, characterId: character.id },
      })
      return
    }
    throw new Error('Forbidden.')
  }

  if (event === 'campaign_updated') {
    const sessionId = body.sessionId
    if (typeof sessionId !== 'string') throw new Error('Invalid campaign.')
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .select('id, name, master_id')
      .eq('id', sessionId)
      .single()
    if (sessionError || !session) throw new Error('Campaign not found.')
    if (session.master_id !== userId) throw new Error('Forbidden.')

    const { data: members, error: membersError } = await admin
      .from('characters')
      .select('user_id')
      .eq('session_id', session.id)
      .neq('user_id', userId)
    if (membersError) throw new Error('Could not load campaign members.')
    await sendToUsers((members ?? []).map(member => member.user_id), {
      title: 'Campanha atualizada',
      body: `O mestre alterou as configurações de "${session.name}".`,
      data: { type: event, sessionId: session.id },
    })
    return
  }

  throw new Error('Unsupported notification event.')
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  try {
    const body = await request.json()
    if (body.action === 'release') {
      const releaseSecret = Deno.env.get('GITHUB_RELEASE_SECRET')
      if (!releaseSecret || request.headers.get('x-release-secret') !== releaseSecret) {
        return jsonResponse({ error: 'Unauthorized.' }, 401)
      }
      const title = typeof body.title === 'string' ? body.title.slice(0, 100) : 'Cosmos atualizado'
      const message = typeof body.body === 'string' ? body.body.slice(0, 300) : 'Uma nova atualização está disponível.'
      const data: Record<string, string> = { type: 'release' }
      if (typeof body.url === 'string') data.url = body.url.slice(0, 500)

      const { data: devices, error } = await admin.from('push_devices').select('token')
      if (error) throw new Error('Could not load notification devices.')
      await sendToTokens((devices ?? []).map(device => device.token), { title, body: message, data })
      return jsonResponse({ sent: true })
    }

    const user = await requireUser(request)
    if (body.action === 'register_device') {
      if (typeof body.token !== 'string') return jsonResponse({ error: 'Invalid device token.' }, 400)
      await registerDevice(user.id, body.token)
      return jsonResponse({ registered: true })
    }
    if (body.action === 'unregister_device') {
      if (typeof body.token !== 'string') return jsonResponse({ error: 'Invalid device token.' }, 400)
      const { error } = await admin
        .from('push_devices')
        .delete()
        .eq('user_id', user.id)
        .eq('token', body.token)
      if (error) throw new Error('Could not unregister this device.')
      return jsonResponse({ unregistered: true })
    }
    if (body.action === 'event') {
      if (typeof body.event !== 'string') return jsonResponse({ error: 'Invalid event.' }, 400)
      await dispatchEvent(user.id, body.event, body)
      return jsonResponse({ sent: true })
    }
    return jsonResponse({ error: 'Unsupported action.' }, 400)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Notification request failed.'
    const status = message === 'Unauthorized.' ? 401 : message === 'Forbidden.' ? 403 : 500
    console.error('Notification function failed:', message)
    return jsonResponse({ error: message }, status)
  }
})
