import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
import FichaCompleta from '../components/FichaCompleta'
import { CHARACTER_DEFAULTS } from '../lib/characterFields'
import { syncDerivedStatus } from '../lib/derivedStats'
import { notifyAppEvent } from '../lib/notifications'

export default function PlayerPage({ session, onBack }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [char, setChar] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)

  useEffect(() => { loadChar() }, [session.id])

  async function loadChar() {
    setLoading(true)
    const { data, error } = await supabase
      .from('characters').select('*')
      .eq('session_id', session.id).eq('user_id', user.id).single()
    if (error) toast('Erro ao carregar ficha', 'error')
    else setChar(data)
    setLoading(false)
  }

  useEffect(() => {
    if (!char) return
    const channel = supabase.channel(`char-${char.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'characters', filter: `id=eq.${char.id}` },
        payload => { setChar(payload.new); setDirty(false) })
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [char?.id])

  function update(key, value) {
    setChar(prev => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  function updateNum(key, raw) {
    const val = raw === '' ? '' : parseInt(raw)
    setChar(prev => syncDerivedStatus(prev, { ...prev, [key]: val }, key))
    setDirty(true)
  }

  function updateFicha(key, value) {
    if (key.endsWith('_max')) {
      const currentKey = key.replace('_max', '_atual')
      setChar(prev => {
        const oldMaximum = Number(prev[key]) || 0
        const current = Number(prev[currentKey]) || 0
        const next = { ...prev, [key]: value }
        const nextMaximum = Number(value)
        const followsMaximum = current === oldMaximum || (current === 0 && oldMaximum === 0)
        if (followsMaximum) {
          if (value === '') next[currentKey] = 0
          else if (Number.isFinite(nextMaximum)) next[currentKey] = nextMaximum
        }
        return next
      })
      setDirty(true)
      return
    }
    if (typeof CHARACTER_DEFAULTS[key] === 'number') {
      updateNum(key, value)
      return
    }
    update(key, value)
  }

  function clampNum(key, min = 0, max = 999) {
    setChar(prev => {
      const v = parseInt(prev[key]) || min
      const clamped = Math.max(min, Math.min(max, v))
      const next = { ...prev, [key]: clamped }
      if (key.endsWith('_max')) {
        const currentKey = key.replace('_max', '_atual')
        if (Number(prev[currentKey]) === Number(prev[key])) next[currentKey] = clamped
      }
      return syncDerivedStatus(prev, next, key)
    })
  }

  function nudge(key, delta, min = 0, max = 999) {
    setChar(prev => {
      const next = Math.max(min, Math.min(max, (parseInt(prev[key]) || 0) + delta))
      return syncDerivedStatus(prev, { ...prev, [key]: next }, key)
    })
    setDirty(true)
  }

  async function save() {
    if (!char || !dirty) return
    setSaving(true)
    const { id, created_at, ...fields } = char
    const cleaned = { ...fields }
    Object.keys(cleaned).forEach(k => {
      if (typeof cleaned[k] === 'string' && cleaned[k] !== '' && !isNaN(cleaned[k])) {
        cleaned[k] = parseInt(cleaned[k])
      }
      if (cleaned[k] === '') cleaned[k] = 0
    })
    const { error } = await supabase.from('characters').update(cleaned).eq('id', id)
    setSaving(false)
    if (error) { toast('Erro ao salvar: ' + error.message, 'error'); return }
    toast('Ficha salva!')
    setDirty(false)
    await notifyAppEvent('character_updated', { characterId: id }, toast)
  }

  async function resetChar() {
    if (!char) return
    setResetting(true)
    const resetFields = {
      ...CHARACTER_DEFAULTS,
      name: char.name, occupation: char.occupation,
      age: char.age, birthplace: char.birthplace,
      sex: char.sex, residence: char.residence,
    }
    const { error } = await supabase.from('characters').update(resetFields).eq('id', char.id)
    setResetting(false)
    if (error) { toast('Erro ao resetar: ' + error.message, 'error'); return }
    setChar(prev => ({ ...prev, ...resetFields }))
    setDirty(false)
    setConfirmReset(false)
    toast('Ficha resetada!')
    await notifyAppEvent('character_updated', { characterId: char.id }, toast)
  }

  if (loading) return (
    <div className="app-shell">
      <nav className="topnav">
        <button className="btn btn-ghost" onClick={onBack}>←</button>
        <span className="topnav-title">{session.name}</span>
      </nav>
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

  if (!char) return (
    <div className="app-shell">
      <nav className="topnav"><button className="btn btn-ghost" onClick={onBack}>←</button></nav>
      <div className="page" style={{ textAlign: 'center', paddingTop: '3rem', color: 'var(--text-md)' }}>Ficha não encontrada.</div>
    </div>
  )

  return (
    <div className="app-shell player-shell">
      <nav className="topnav">
        <button className="btn btn-ghost" style={{ padding: '0.3rem 0.6rem' }} onClick={onBack}>←</button>
        <span className="topnav-title" style={{ fontSize: '0.75rem' }}>{session.name}</span>
        {dirty && (
          <button className="btn btn-primary" style={{ padding: '0.35rem 0.9rem' }} onClick={save} disabled={saving}>
            {saving ? '...' : 'Salvar'}
          </button>
        )}
      </nav>

      <FichaCompleta
        char={char}
        onUpdate={updateFicha}
        onNudge={nudge}
        onClamp={clampNum}
        editable
        isMaster={false}
        autoCalc
      />

      <div className="ficha-page ficha-page-footer">
        <section className="card ficha-danger-zone">
          <div className="section-title">Zona de perigo</div>
          {!confirmReset ? (
            <button className="btn btn-danger" style={{ fontSize: '0.75rem' }} onClick={() => setConfirmReset(true)}>
              🔄 Resetar ficha (valores base)
            </button>
          ) : (
            <div className="ficha-reset-confirm">
              <span>Apaga todos os valores. Confirma?</span>
              <div>
                <button className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Cancelar</button>
                <button className="btn btn-danger" onClick={resetChar} disabled={resetting}>
                  {resetting ? '...' : 'Confirmar'}
                </button>
              </div>
            </div>
          )}
        </section>

        {dirty && (
          <div className="ficha-sticky-save">
            <button className="btn btn-primary btn-full" onClick={save} disabled={saving}>
              {saving ? 'Salvando...' : '💾 Salvar ficha'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
