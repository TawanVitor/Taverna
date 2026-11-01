import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../components/Toast'
import { STATUS, PERICIAS_GRUPOS, CARACTERISTICAS, CHARACTER_DEFAULTS } from '../lib/characterFields'

export default function MasterPage({ session, onBack }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [chars, setChars] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [detailTab, setDetailTab] = useState('status')
  const [filterNpc, setFilterNpc] = useState('todos') // 'todos' | 'players' | 'npcs'
  const [detailView, setDetailView] = useState(false)

  const [editingChar, setEditingChar] = useState(null)
  const [editTab, setEditTab] = useState('status')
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
  const [configOpen, setConfigOpen] = useState(false)

  useEffect(() => {
    loadChars()
    const channel = supabase
      .channel(`master-session-${session.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => {
          setChars(prev => prev.map(c => c.id === payload.new.id ? payload.new : c))
          if (editingChar?.id === payload.new.id && !editDirty) setEditingChar(payload.new)
        })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => setChars(prev => [...prev, payload.new]))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'characters', filter: `session_id=eq.${session.id}` },
        payload => setChars(prev => prev.filter(c => c.id !== payload.old.id)))
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [session.id])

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
  }

  function openCharacterDetail(char) {
    setDetailView(true)
    setSelected(char)
    setDetailTab('status')
  }

  function openEdit(char) {
    setEditingChar({ ...char })
    setEditTab('status')
    setEditDirty(false)
    if (detailView || selected?.id === char.id) {
      setSelected(char)
      setDetailView(true)
    } else {
      setSelected(null)
      setDetailView(false)
    }
  }

  function nudgeEdit(key, delta, min = 0, max = 999) {
    setEditingChar(prev => ({ ...prev, [key]: Math.max(min, Math.min(max, (prev[key] ?? 0) + delta)) }))
    setEditDirty(true)
  }

  function updateEdit(key, value) {
    setEditingChar(prev => ({ ...prev, [key]: value }))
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
  }

  function pctColor(pct) {
    if (pct >= 60) return '#27ae60'
    if (pct >= 30) return '#c9922a'
    return '#c0392b'
  }

  function periciaVal(char, p) {
    if (p.calculado === 'des/2') return Math.floor((char.des_destreza ?? 0) / 2)
    if (p.calculado === 'edu') return char.edu_educacao ?? 0
    return char[p.key] ?? p.base
  }

  const esquivarEdit = editingChar ? Math.floor((editingChar.des_destreza ?? 0) / 2) : 0
  const linguaEdit = editingChar ? (editingChar.edu_educacao ?? 0) : 0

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
          <button
            className="btn btn-ghost"
            style={{ padding: '0.3rem 0.6rem' }}
            onClick={() => {
              setEditingChar(null)
              setDetailView(false)
              setSelected(null)
            }}
          >←</button>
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

        <div className="page">
          <div className="card" style={{ marginBottom: '1rem' }}>
            <div className="grid-2" style={{ gap: '0.75rem', marginBottom: '0.75rem' }}>
              <div className="field-row" style={{ marginBottom: 0 }}>
                <label>Nome</label>
                <input type="text" value={editingChar.name || ''} onChange={e => updateEdit('name', e.target.value)} />
              </div>
              <div className="field-row" style={{ marginBottom: 0 }}>
                <label>Ocupação</label>
                <input type="text" value={editingChar.occupation || ''} onChange={e => updateEdit('occupation', e.target.value)} placeholder="Detetive, Médico..." />
              </div>
            </div>
            {/* Toggle NPC dentro do editor */}
            <button
              className={`btn ${editingChar.is_npc ? 'btn-danger' : 'btn-ghost'}`}
              style={{ fontSize: '0.7rem', padding: '0.3rem 0.75rem' }}
              onClick={() => updateEdit('is_npc', !editingChar.is_npc)}
            >
              {editingChar.is_npc ? '🤖 NPC — clique para marcar como Jogador' : '👤 Jogador — clique para marcar como NPC'}
            </button>
          </div>

          <div className="tabs">
            {[{ key: 'status', label: 'Status' }, { key: 'caract', label: 'Características' }, { key: 'pericias', label: 'Perícias' }].map(t => (
              <button key={t.key} className={`tab-btn${editTab === t.key ? ' active' : ''}`} onClick={() => setEditTab(t.key)}>{t.label}</button>
            ))}
          </div>

          {editTab === 'status' && STATUS.map(s => {
            const cur = editingChar[`${s.key}_atual`] ?? 0
            const max = editingChar[`${s.key}_max`] ?? 0
            const pct = max > 0 ? Math.round((cur / max) * 100) : 0
            return (
              <div key={s.key} className="card" style={{ marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: '0.75rem', letterSpacing: '0.12em', color: 'var(--text-md)', textTransform: 'uppercase' }}>{s.icon} {s.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: s.color }}>{cur} / {max}</span>
                </div>
                <div className="bar-track" style={{ marginBottom: '0.75rem' }}>
                  <div className="bar-fill" style={{ width: `${pct}%`, background: s.color }} />
                </div>
                <div style={{ display: 'flex', gap: '1rem' }}>
                  <div style={{ flex: 1 }}>
                    <label>Atual</label>
                    <div className="stat-ctrl">
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(`${s.key}_atual`, -1, 0, editingChar[`${s.key}_max`] ?? 999)}>−</button>
                      <span className="stat-ctrl-val">{cur}</span>
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(`${s.key}_atual`, +1, 0, editingChar[`${s.key}_max`] ?? 999)}>+</button>
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label>Máximo</label>
                    <div className="stat-ctrl">
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(`${s.key}_max`, -1, 0)}>−</button>
                      <span className="stat-ctrl-val">{max}</span>
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(`${s.key}_max`, +1, 0)}>+</button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}

          {editTab === 'caract' && (
            <div className="card">
              <div className="section-title">Atributos</div>
              <div className="field-grid">
                {CARACTERISTICAS.map(c => (
                  <div key={c.key}>
                    <label title={c.full}>{c.label} — {c.full}</label>
                    <div className="stat-ctrl">
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(c.key, -1, 0, 99)}>−</button>
                      <span className="stat-ctrl-val" style={{ color: 'var(--gold-lt)' }}>{editingChar[c.key] ?? 0}</span>
                      <button className="stat-ctrl-btn" onClick={() => nudgeEdit(c.key, +1, 0, 99)}>+</button>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: '1rem', padding: '0.75rem', background: 'var(--surface2)', borderRadius: 'var(--radius)', fontSize: '0.8rem', color: 'var(--text-md)' }}>
                Esquivar = <strong style={{ color: 'var(--gold)', fontFamily: 'var(--font-mono)' }}>{esquivarEdit}%</strong>
                &nbsp;&nbsp;|&nbsp;&nbsp;
                Língua Natural = <strong style={{ color: 'var(--gold)', fontFamily: 'var(--font-mono)' }}>{linguaEdit}%</strong>
              </div>
            </div>
          )}

          {editTab === 'pericias' && PERICIAS_GRUPOS.map(grupo => (
            <div key={grupo.grupo} className="card" style={{ marginBottom: '0.75rem' }}>
              <div className="section-title">{grupo.grupo}</div>
              {grupo.pericias.map(p => {
                const val = periciaVal(editingChar, p)
                const isAuto = !!p.calculado
                return (
                  <div key={p.key} className="pericia-row">
                    <span className="pericia-label">{p.label}</span>
                    <span className="pericia-base">{p.base}%</span>
                    {isAuto ? (
                      <span className="pericia-val" style={{ color: 'var(--text-md)', fontStyle: 'italic' }}>{val}%</span>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button className="stat-ctrl-btn" style={{ width: 22, height: 22, fontSize: '0.8rem' }} onClick={() => nudgeEdit(p.key, -1, 0, 99)}>−</button>
                        <span className="pericia-val">{val}%</span>
                        <button className="stat-ctrl-btn" style={{ width: 22, height: 22, fontSize: '0.8rem' }} onClick={() => nudgeEdit(p.key, +1, 0, 99)}>+</button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ))}

          {editDirty && (
            <div style={{ position: 'sticky', bottom: '1rem', marginTop: '1rem' }}>
              <button className="btn btn-primary btn-full" onClick={saveEdit} disabled={saving}>
                {saving ? 'Salvando...' : '💾 Salvar ficha'}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ─── Tela principal do mestre ───
  return (
    <div className="app-shell">
      <nav className="topnav">
        <button className="btn btn-ghost" style={{ padding: '0.3rem 0.6rem' }} onClick={onBack}>←</button>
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
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.875rem', alignItems: 'stretch' }}>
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
                        ▼ Ver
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

        {/* Layout master-detail após a primeira seleção */}
        {detailView && selected && (
          <div style={{ marginTop: '1.25rem', display: 'grid', gridTemplateColumns: 'minmax(180px, 220px) minmax(220px, 260px) minmax(320px, 1fr)', gap: '0.8rem', alignItems: 'stretch' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {charsFiltrados.filter(c => c.id !== selected.id).map(c => (
                <button
                  key={c.id}
                  className="btn btn-ghost"
                  style={{
                    justifyContent: 'flex-start',
                    padding: '0.8rem 0.9rem',
                    borderRadius: 'var(--radius)',
                    background: 'rgba(7,26,15,0.8)',
                    border: '1px solid var(--border)',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 3,
                    animation: 'panelEnter 0.35s ease both',
                    transition: 'transform 0.25s ease, border-color 0.25s ease',
                  }}
                  onClick={() => openCharacterDetail(c)}
                >
                  <span style={{ fontFamily: 'var(--font-display)',fontStyle: 'bold', fontSize: '0.82rem', color: 'var(--gold-lt)' }}>{c.name || 'Sem nome'}</span>
                  <span style={{ fontSize: '0.52rem', fontStyle: 'italic', color: 'var(--text-dim)' }}>{c.occupation || 'Ocupação Indefinida'}</span>
                </button>
              ))}
            </div>

            <div style={{
              width: '100%',
              height: '220px',
              flexShrink: 0,
              overflow: 'hidden',
              background: 'rgba(24, 19, 1, 0.92)',
              border: '1px solid rgba(175, 132, 52, 0.35)',
              borderRadius: 'var(--radius-lg)',
              padding: '1rem',
              boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              animation: 'panelEnter 0.35s ease both',
            }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: '0.95rem', color: 'var(--gold-lt)' }}>{selected.name}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>{selected.occupation || 'Ocupação não definida'}</div>
                  </div>
                  {selected.is_npc && <span className="badge badge-red">NPC</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {[
                    { label: '❤ PV',   cur: selected.pv_atual,    max: selected.pv_max,    pct: selected.pv_max > 0 ? Math.round((selected.pv_atual / selected.pv_max) * 100) : 0 },
                    { label: '🧠 SAN', cur: selected.san_atual,   max: selected.san_max,   pct: selected.san_max > 0 ? Math.round((selected.san_atual / selected.san_max) * 100) : 0 },
                    { label: '✦ SRT',  cur: selected.sorte_atual, max: selected.sorte_max, pct: selected.sorte_max > 0 ? Math.round((selected.sorte_atual / selected.sorte_max) * 100) : 0 },
                  ].map(stat => (
                    <div key={stat.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-md)', marginBottom: 3 }}>
                        <span>{stat.label}</span>
                        <span style={{ fontFamily: 'var(--font-mono)', color: pctColor(stat.pct) }}>{stat.cur}/{stat.max}</span>
                      </div>
                      <div className="bar-track" style={{ height: 5 }}>
                        <div className="bar-fill" style={{ width: `${stat.pct}%`, background: pctColor(stat.pct) }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{
              width: '100%',
              minHeight: '280px',
              background: 'rgba(7,26,15,0.95)',
              border: '1px solid rgba(175, 132, 52, 0.25)',
              borderRadius: 'var(--radius-lg)',
              padding: '1rem',
              boxShadow: '0 10px 30px rgba(0,0,0,0.24)',
              animation: 'panelEnter 0.4s ease both',
              display: 'flex',
              flexDirection: 'column',
              alignSelf: 'stretch',
              overflow: 'visible',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', flexShrink: 0 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '0.85rem', color: 'var(--gold)' }}>Detalhes gerais</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" style={{ fontSize: '0.53rem', padding: '0.3rem 0.65rem' }} onClick={() => openEdit(selected)}>Editar</button>
                </div>
              </div>

              <div className="tabs">
                {[{ key: 'status', label: 'Status' }, { key: 'caract', label: 'Características' }, { key: 'pericias', label: 'Perícias' }].map(t => (
                  <button key={t.key} className={`tab-btn${detailTab === t.key ? ' active' : ''}`} onClick={() => setDetailTab(t.key)}>{t.label}</button>
                ))}
              </div>

              {detailTab === 'status' && (
                <div className="grid-3" style={{ gap: '0.75rem', marginTop: '0.9rem', alignSelf: 'stretch' }}>
                  {STATUS.map(s => {
                    const cur = selected[`${s.key}_atual`] ?? 0
                    const max = selected[`${s.key}_max`] ?? 0
                    const pct = max > 0 ? Math.round((cur / max) * 100) : 0
                    return (
                      <div key={s.key} style={{ background: 'var(--surface2)', borderRadius: 'var(--radius)', padding: '0.875rem', textAlign: 'center' }}>
                        <div style={{ fontSize: '1.25rem', marginBottom: 4 }}>{s.icon}</div>
                        <div style={{ fontFamily: 'var(--font-display)', fontSize: '0.65rem', color: 'var(--text-md)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 6 }}>{s.label}</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.1rem', fontWeight: 500, color: s.color }}>{cur}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>/ {max}</div>
                        <div className="bar-track" style={{ marginTop: 8, height: 4 }}>
                          <div className="bar-fill" style={{ width: `${pct}%`, background: s.color }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {detailTab === 'caract' && (
                <div className="field-grid" style={{ marginTop: '0.9rem', width: '100%' }}>
                  {CARACTERISTICAS.map(c => (
                    <div key={c.key} style={{ background: 'var(--surface2)', borderRadius: 'var(--radius)', padding: '0.75rem', textAlign: 'center' }}>
                      <div style={{ fontFamily: 'var(--font-display)', fontSize: '0.65rem', color: 'var(--text-md)', marginBottom: 4, letterSpacing: '0.12em', textTransform: 'uppercase' }}>{c.label}</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.2rem', color: 'var(--gold-lt)', fontWeight: 500 }}>{selected[c.key] ?? 0}</div>
                    </div>
                  ))}
                </div>
              )}

              {detailTab === 'pericias' && (
                <div style={{ marginTop: '0.9rem', width: '100%', flex: 1 }}>
                  <div style={{ display: 'flex', padding: '0.2rem 0.5rem', marginBottom: '0.5rem', gap: '0.5rem' }}>
                    <span style={{ flex: 1, fontSize: '0.65rem', color: 'var(--text-dim)', fontFamily: 'var(--font-display)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>Perícia</span>
                    <span style={{ fontSize: '0.65rem', color: '#c9922a', fontFamily: 'var(--font-display)', textTransform: 'uppercase', minWidth: 52, textAlign: 'center' }}>Regular</span>
                    <span style={{ fontSize: '0.65rem', color: '#3498db', fontFamily: 'var(--font-display)', textTransform: 'uppercase', minWidth: 44, textAlign: 'center' }}>Difícil</span>
                    <span style={{ fontSize: '0.65rem', color: '#8e44ad', fontFamily: 'var(--font-display)', textTransform: 'uppercase', minWidth: 44, textAlign: 'center' }}>Extremo</span>
                  </div>
                  {PERICIAS_GRUPOS.map(grupo => (
                    <div key={grupo.grupo} style={{ marginBottom: '1rem' }}>
                      <div className="section-title">{grupo.grupo}</div>
                      {grupo.pericias.map(p => {
                        const val = periciaVal(selected, p)
                        return (
                          <div key={p.key} style={{ display: 'flex', alignItems: 'center', padding: '0.3rem 0.5rem', borderRadius: 6, gap: '0.5rem' }}
                            onMouseEnter={e => e.currentTarget.style.background = 'var(--surface2)'}
                            onMouseLeave={e => e.currentTarget.style.background = ''}
                          >
                            <span style={{ flex: 1, fontSize: '0.9rem', color: 'var(--text)' }}>{p.label}</span>
                            <span style={{ minWidth: 52, textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.9rem', color: '#c9922a' }}>{val}%</span>
                            <span style={{ minWidth: 44, textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: '#3498db' }}>{Math.floor(val / 2)}%</span>
                            <span style={{ minWidth: 44, textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: '#8e44ad' }}>{Math.floor(val / 5)}%</span>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
