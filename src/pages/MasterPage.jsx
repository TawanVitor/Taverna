import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
import FichaCompleta from '../components/FichaCompleta'
import { CHARACTER_DEFAULTS } from '../lib/characterFields'
import { syncDerivedStatus } from '../lib/derivedStats'
import { notifyAppEvent } from '../lib/notifications'
import { getNavigationState, pushNavigationState } from '../lib/navigation'

export default function MasterPage({ session, onBack }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [chars, setChars] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [filterNpc, setFilterNpc] = useState('todos') // 'todos' | 'players' | 'npcs'
  const [detailView, setDetailView] = useState(false)

  const [editingChar, setEditingChar] = useState(null)
  const [editDirty, setEditDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [newCharName, setNewCharName] = useState('')
  const [newCharOccupation, setNewCharOccupation] = useState('')
  const [newCharIsNpc, setNewCharIsNpc] = useState(false)
  const [creating, setCreating] = useState(false)

  const [editSessionName, setEditSessionName] = useState(session.name)
  const [editSessionDesc, setEditSessionDesc] = useState(session.description || '')
  const [savingSession, setSavingSession] = useState(false)
  const [deletingSession, setDeletingSession] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const charsRef = useRef(chars)
  charsRef.current = chars

  useEffect(() => {
    loadChars()
    const channel = supabase
      .channel(`master-session-${session.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => {
          setChars(prev => prev.map(c => c.id === payload.new.id ? payload.new : c))
          setSelected(prev => prev?.id === payload.new.id ? payload.new : prev)
          if (editingChar?.id === payload.new.id && !editDirty) setEditingChar(payload.new)
        })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => setChars(prev => [...prev, payload.new]))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => setChars(prev => prev.filter(c => c.id !== payload.old.id)))
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [session.id])

  useEffect(() => {
    function handlePopState(event) {
      const navigation = getNavigationState(event.state)
      if (navigation?.app?.page !== 'master') return

      const screen = navigation.master || { screen: 'list' }
      const char = charsRef.current.find(item => item.id === screen.characterId)
      if (screen.screen === 'edit' && char) {
        const returnToDetail = screen.returnTo === 'detail'
        setEditingChar({ ...char })
        setEditDirty(false)
        setSelected(returnToDetail ? char : null)
        setDetailView(returnToDetail)
      } else if (screen.screen === 'detail' && char) {
        setEditingChar(null)
        setSelected(char)
        setDetailView(true)
      } else {
        setEditingChar(null)
        setSelected(null)
        setDetailView(false)
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  async function loadChars() {
    setLoading(true)
    const { data, error } = await supabase
      .from('characters').select('*').eq('session_id', session.id).order('created_at')
    if (error) toast('Erro ao carregar', 'error')
    else setChars(data || [])
    setLoading(false)
  }

  async function createChar(e) {
    e.preventDefault()
    if (!newCharName.trim()) return
    setCreating(true)
    const { data, error } = await supabase
      .from('characters')
      .insert({
        ...CHARACTER_DEFAULTS,
        session_id: session.id,
        user_id: user.id,
        name: newCharName.trim(),
        occupation: newCharOccupation.trim(),
        is_npc: newCharIsNpc,
      })
      .select().single()
    setCreating(false)
    if (error) { toast('Erro: ' + error.message, 'error'); return }
    toast(`${newCharIsNpc ? 'NPC' : 'Ficha'} "${data.name}" criado!`)
    setNewCharName('')
    setNewCharOccupation('')
    setNewCharIsNpc(false)
    setShowCreateForm(false)
  }

  async function toggleNpc(char) {
    const newVal = !char.is_npc
    const { error } = await supabase.from('characters').update({ is_npc: newVal }).eq('id', char.id)
    if (error) { toast('Erro ao alterar', 'error'); return }
    setChars(prev => prev.map(c => c.id === char.id ? { ...c, is_npc: newVal } : c))
    if (selected?.id === char.id) setSelected(prev => ({ ...prev, is_npc: newVal }))
    toast(newVal ? 'Marcado como NPC' : 'Marcado como Jogador')
    await notifyAppEvent('character_updated', { characterId: char.id }, toast)
  }

  async function deleteChar(id, name) {
    if (!window.confirm(`Remover "${name}" da campanha?`)) return
    const { error } = await supabase.from('characters').delete().eq('id', id)
    if (error) { toast('Erro ao remover', 'error'); return }
    if (editingChar?.id === id) setEditingChar(null)
    if (selected?.id === id) {
      setSelected(null)
      setDetailView(false)
    }
    toast('Ficha removida.')
  }

  async function saveSession() {
    setSavingSession(true)
    const { error } = await supabase
      .from('sessions')
      .update({ 
        name: editSessionName.trim(), 
        description: editSessionDesc.trim() 
      })
      .eq('id', session.id)
    setSavingSession(false)
    if (error) { toast('Erro ao salvar', 'error'); return }
    toast('Campanha atualizada!')
    await notifyAppEvent('campaign_updated', { sessionId: session.id }, toast)
  }

  async function deleteSession() {
    const confirmed = window.confirm(
      `Excluir permanentemente a campanha "${session.name}" e todas as fichas vinculadas? Esta ação não pode ser desfeita.`
    )
    if (!confirmed) return

    setDeletingSession(true)
    const { error } = await supabase
      .from('sessions')
      .delete()
      .eq('id', session.id)
      .eq('master_id', user.id)
      .select('id')
      .single()
    setDeletingSession(false)
    if (error) { toast('Erro ao excluir campanha: ' + error.message, 'error'); return }
    toast('Campanha excluída.')
    onBack()
  }

  function openCharacterDetail(char) {
    pushNavigationState({
      master: { screen: 'detail', characterId: char.id },
    })
    setDetailView(true)
    setSelected(char)
  }

  function openEdit(char) {
    const returnToDetail = detailView || selected?.id === char.id
    pushNavigationState({
      master: {
        screen: 'edit',
        characterId: char.id,
        returnTo: returnToDetail ? 'detail' : 'list',
      },
    })
    setEditingChar({ ...char })
    setEditDirty(false)
    if (returnToDetail) {
      setSelected(char)
      setDetailView(true)
    } else {
      setSelected(null)
      setDetailView(false)
    }
  }

  function nudgeEdit(key, delta, min = 0, max = 999) {
    setEditingChar(prev => {
      const oldValue = Number(prev[key]) || 0
      const nextValue = Math.max(min, Math.min(max, oldValue + delta))
      const next = { ...prev, [key]: nextValue }
      if (key.endsWith('_max')) {
        const currentKey = key.replace('_max', '_atual')
        const oldMaximum = oldValue
        const current = Number(prev[currentKey]) || 0
        if (current === oldMaximum || (current === 0 && oldMaximum === 0)) {
          next[currentKey] = nextValue
        }
      }
      return syncDerivedStatus(prev, next, key)
    })
    setEditDirty(true)
  }

  function updateEdit(key, value) {
    setEditingChar(prev => {
      const next = { ...prev, [key]: value }
      if (key.endsWith('_max')) {
        const currentKey = key.replace('_max', '_atual')
        const oldMaximum = Number(prev[key]) || 0
        const current = Number(prev[currentKey]) || 0
        const nextMaximum = Number(value)
        if (current === oldMaximum || (current === 0 && oldMaximum === 0)) {
          if (value === '') next[currentKey] = 0
          else if (Number.isFinite(nextMaximum)) next[currentKey] = nextMaximum
        }
      }
      return syncDerivedStatus(prev, next, key)
    })
    setEditDirty(true)
  }

  function clampEdit(key, min = 0, max = 999) {
    setEditingChar(prev => {
      const value = parseInt(prev[key], 10)
      const clamped = Math.max(min, Math.min(max, Number.isNaN(value) ? min : value))
      const next = { ...prev, [key]: clamped }
      if (key.endsWith('_max')) {
        const currentKey = key.replace('_max', '_atual')
        if (Number(prev[currentKey]) === Number(prev[key])) next[currentKey] = clamped
      }
      return syncDerivedStatus(prev, next, key)
    })
    setEditDirty(true)
  }

  async function saveEdit() {
    if (!editingChar || !editDirty) return
    setSaving(true)
    const { id, created_at, ...fields } = editingChar
    const { error } = await supabase.from('characters').update(fields).eq('id', id)
    setSaving(false)
    if (error) { toast('Erro: ' + error.message, 'error'); return }
    toast('Ficha salva!')
    setEditDirty(false)
    setChars(prev => prev.map(c => c.id === editingChar.id ? { ...editingChar } : c))
    await notifyAppEvent('character_updated', { characterId: editingChar.id }, toast)
  }

  function pctColor(pct) {
    if (pct >= 60) return '#27ae60'
    if (pct >= 30) return '#c9922a'
    return '#c0392b'
  }

  // Filtro de exibição
  const charsFiltrados = chars.filter(c => {
    if (filterNpc === 'players') return !c.is_npc
    if (filterNpc === 'npcs') return c.is_npc
    return true
  })

  // ─── Tela de edição ───
  if (editingChar) {
    return (
      <div className="app-shell">
        <nav className="topnav">
          <span className="topnav-title" style={{ fontSize: '0.75rem' }}>Editando: {editingChar.name}</span>
          <span className={`badge ${editingChar.is_npc ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: '0.6rem' }}>
            {editingChar.is_npc ? '🤖 NPC' : '🗡 Jogador'}
          </span>
          {editDirty && (
            <button className="btn btn-primary" style={{ padding: '0.35rem 0.9rem' }} onClick={saveEdit} disabled={saving}>
              {saving ? '...' : 'Salvar'}
            </button>
          )}
        </nav>

        <FichaCompleta
          char={editingChar}
          onUpdate={updateEdit}
          onNudge={nudgeEdit}
          onClamp={clampEdit}
          editable
          isMaster
          autoCalc
        />
      </div>
    )
  }

  if (detailView && selected) {
    return (
      <div className="app-shell">
        <nav className="topnav">
          <span className="topnav-title" style={{ fontSize: '0.75rem' }}>{session.name}</span>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-md)' }}>{selected.name}</span>
          <button className="btn btn-primary" onClick={() => openEdit(selected)}>Editar</button>
        </nav>
        <FichaCompleta
          char={selected}
          editable={false}
          isMaster={false}
          onUpdate={() => {}}
          onNudge={() => {}}
          onClamp={() => {}}
          autoCalc
        />
      </div>
    )
  }

  // ─── Tela principal do mestre ───
  return (
    <div className="app-shell">
      <nav className="topnav">
        <span className="topnav-title" style={{ fontSize: '0.75rem' }}>{session.name}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: 'var(--text-md)' }}>
          <span className="pulse-dot online" />
          {chars.length} fichas
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-dim)' }}>{session.invite_code}</span>
      </nav>

      <div className="page">

        {/* Edição da Campanha */}
        <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--gold-dk)' }}>
          <div
            className="section-title"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: 'pointer',
              marginBottom: configOpen ? '0.75rem' : 0,
            }}
            onClick={() => setConfigOpen(v => !v)}
          >
            <span>Configurações da Campanha</span>
            <span
              style={{
                fontSize: '1.1rem',
                transition: 'transform 0.3s',
                transform: configOpen ? 'rotate(90deg)' : 'rotate(0deg)',
                color: 'var(--gold)',
                display: 'inline-block',
              }}
            >
              ⚙
            </span>
          </div>

          {configOpen && (
            <div>
              <div className="grid-2" style={{ gap: '0.75rem', marginBottom: '0.875rem' }}>
                <div>
                  <label>Nome da Campanha</label>
                  <input
                    type="text"
                    value={editSessionName}
                    onChange={e => setEditSessionName(e.target.value)}
                    placeholder="Nome da campanha..."
                  />
                </div>
              </div>
              <div style={{ marginBottom: '0.875rem' }}>
                <label>Descrição</label>
                <textarea
                  value={editSessionDesc}
                  onChange={e => setEditSessionDesc(e.target.value)}
                  placeholder="Descrição da campanha (opcional)..."
                  style={{ minHeight: '40px', resize: 'vertical', fontFamily: 'var(--font-body)' }}
                />
              </div>
              <button
                className="btn btn-primary"
                onClick={saveSession}
                disabled={savingSession || (editSessionName === session.name && editSessionDesc === (session.description || ''))}
              >
                {savingSession ? '...' : 'Salvar Alterações'}
              </button>
              <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
                <button
                  className="btn btn-danger"
                  onClick={deleteSession}
                  disabled={deletingSession}
                >
                  {deletingSession ? 'Excluindo...' : 'Excluir campanha'}
                </button>
                <p style={{ marginTop: '0.4rem', color: 'var(--text-dim)', fontSize: '0.75rem' }}>
                  A exclusão também remove todas as fichas vinculadas e não pode ser desfeita.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Controles superiores */}
        <div style={{ display: 'flex', gap: 8, marginBottom: '1rem', alignItems: 'center' }}>
          {/* Filtro */}
          <div style={{ display: 'flex', gap: 4, flex: 1 }}>
            {[
              { key: 'todos',   label: 'Todos' },
              { key: 'players', label: '🗡 Players' },
              { key: 'npcs',    label: '🤖 NPCs' },
            ].map(f => (
              <button
                key={f.key}
                className={`tab-btn${filterNpc === f.key ? ' active' : ''}`}
                style={{ flex: 1, padding: '0.4rem' }}
                onClick={() => setFilterNpc(f.key)}
              >{f.label}</button>
            ))}
          </div>
          <button className="btn btn-primary" style={{ flex: 0.1, padding: '0.5rem 0.45rem', fontSize: '0.60rem', letterSpacing: '0.1em' }} onClick={() => setShowCreateForm(v => !v)}>
            {showCreateForm ? 'cancelar' : ' Criar + '}
          </button>
        </div>

        {/* Formulário de criação */}
        {showCreateForm && (
          <div className="card" style={{ marginBottom: '1rem', borderColor: 'var(--border-md)' }}>
            <div className="section-title">Nova ficha</div>
            <form onSubmit={createChar}>
              <div className="grid-2" style={{ gap: '0.75rem', marginBottom: '0.875rem' }}>
                <div>
                  <label>Nome *</label>
                  <input type="text" placeholder="Ex: Dr. Henry Armitage" value={newCharName} onChange={e => setNewCharName(e.target.value)} required autoFocus />
                </div>
                <div>
                  <label>Ocupação</label>
                  <input type="text" placeholder="Ex: Professor, Cultista..." value={newCharOccupation} onChange={e => setNewCharOccupation(e.target.value)} />
                </div>
              </div>

              {/* Toggle NPC */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.875rem' }}>
                <button
                  type="button"
                  onClick={() => setNewCharIsNpc(v => !v)}
                  style={{
                    width: 40, height: 22, borderRadius: 11,
                    background: newCharIsNpc ? 'var(--red-lt)' : 'var(--surface3)',
                    border: `1px solid ${newCharIsNpc ? 'var(--red)' : 'var(--border)'}`,
                    cursor: 'pointer', position: 'relative', transition: 'all 0.2s',
                    flexShrink: 0,
                  }}
                >
                  <div style={{
                    width: 16, height: 16, borderRadius: '50%', background: '#fff',
                    position: 'absolute', top: 2,
                    left: newCharIsNpc ? 20 : 2,
                    transition: 'left 0.2s',
                  }} />
                </button>
                <span style={{ fontSize: '0.55rem', color: newCharIsNpc ? 'var(--red-lt)' : 'var(--text-md)' }}>
                  {newCharIsNpc ? '🤖 NPC (controlado pelo mestre)' : '🗡 Jogador (controlado pelo player)'}
                </span>
              </div>

              <button type="submit" className="btn btn-primary" disabled={creating}>
                {creating ? 'Criando...' : `Criar ${newCharIsNpc ? 'NPC' : 'ficha'}`}
              </button>
            </form>
          </div>
        )}

        {loading && (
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
        )}

        {!loading && chars.length === 0 && (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-md)', fontStyle: 'italic' }}>
            Nenhum investigador ainda. Crie uma ficha ou compartilhe o código{' '}
            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--gold)' }}>{session.invite_code}</strong>.
          </div>
        )}

        {!loading && charsFiltrados.length === 0 && chars.length > 0 && (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-md)', fontStyle: 'italic' }}>
            Nenhuma ficha nessa categoria.
          </div>
        )}

        {/* Lista inicial de cards */}
        {!loading && !detailView && (() => {
          const lastCreatedId = chars.length > 0
            ? [...chars].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0].id
            : null

          return (
            <div className="master-character-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.875rem', alignItems: 'stretch' }}>
              {charsFiltrados.map(c => {
                const pvPct  = c.pv_max    > 0 ? Math.round((c.pv_atual    / c.pv_max)    * 100) : 0
                const sanPct = c.san_max   > 0 ? Math.round((c.san_atual   / c.san_max)   * 100) : 0
                const srtPct = c.sorte_max > 0 ? Math.round((c.sorte_atual / c.sorte_max) * 100) : 0
                return (
                  <div key={c.id} className="card" style={{
                    position: 'relative',
                    borderColor: c.id === lastCreatedId ? 'var(--gold)' : c.is_npc ? 'rgba(192,57,43,0.3)' : '',
                    boxShadow: c.id === lastCreatedId ? '0 0 14px rgba(175, 132, 52, 0.45)' : 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: '320px',
                    transition: 'transform 0.3s ease, box-shadow 0.3s ease',
                    animation: 'panelEnter 0.32s ease both',
                  }}>
                    <img
                      src="/moldura.png"
                      alt=""
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'fill',
                        mixBlendMode: 'multiply',
                        opacity: 0.22,
                        pointerEvents: 'none',
                        borderRadius: 'var(--radius-lg)',
                      }}
                    />
                    {c.id === lastCreatedId && (
                      <div style={{
                        position: 'absolute',
                        top: '8px',
                        right: '12px',
                        color: 'var(--gold)',
                        fontFamily: 'var(--font-display)',
                        fontSize: '0.65rem',
                        letterSpacing: '0.15em',
                        textTransform: 'uppercase',
                        textShadow: '0 2px 8px rgba(175, 132, 52, 0.7), 0 1px 2px rgba(0,0,0,0.9)',
                        animation: 'fadeUp 0.4s ease both',
                      }}>
                        Novo !
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.875rem' }}>
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: c.is_npc ? 'rgba(192,57,43,0.15)' : 'var(--surface3)',
                        border: `1.5px solid ${c.is_npc ? 'var(--red)' : 'var(--border-md)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 16, flexShrink: 0,
                      }}>{c.is_npc ? '🤖' : '🔍'}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.9rem', color: c.is_npc ? 'var(--red-lt)' : 'var(--gold-lt)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {c.name || 'Sem nome'}
                          </span>
                          {c.is_npc && <span className="badge badge-red" style={{ fontSize: '0.55rem', padding: '0.1rem 0.4rem' }}>NPC</span>}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{c.occupation || 'Ocupação não definida'}</div>
                      </div>
                    </div>

                    {[
                      { label: '❤ PV',   cur: c.pv_atual,    max: c.pv_max,    pct: pvPct  },
                      { label: '🧠 SAN', cur: c.san_atual,   max: c.san_max,   pct: sanPct },
                      { label: '✦ SRT',  cur: c.sorte_atual, max: c.sorte_max, pct: srtPct },
                    ].map(stat => (
                      <div key={stat.label} style={{ marginBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-md)', marginBottom: 3 }}>
                          <span>{stat.label}</span>
                          <span style={{ fontFamily: 'var(--font-mono)', color: pctColor(stat.pct) }}>{stat.cur}/{stat.max}</span>
                        </div>
                        <div className="bar-track" style={{ height: 5 }}>
                          <div className="bar-fill" style={{ width: `${stat.pct}%`, background: pctColor(stat.pct) }} />
                        </div>
                      </div>
                    ))}

                    <div style={{ display: 'flex', gap: 6, paddingTop: '0.875rem' }}>
                      <button
                        className="btn btn-ghost"
                        style={{ flex: 1, fontSize: '0.53rem', padding: '0.35rem' }}
                        onClick={() => openCharacterDetail(c)}
                      >
                        ▼ Ver mais
                      </button>
                      <button
                        className="btn btn-primary"
                        style={{ flex: 1, fontSize: '0.53rem', padding: '0.35rem' }}
                        onClick={() => openEdit(c)}
                      >✏ Editar</button>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })()}

      </div>
    </div>
  )
}
