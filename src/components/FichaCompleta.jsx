import { lazy, Suspense, useEffect, useRef } from 'react'
import Masonry from 'react-masonry-css'
import { CARACTERISTICAS, PERICIAS_GRUPOS, STATUS } from '../lib/characterFields'
import { corpo, danoExtra, esquivarBase, linguaNatural, mov, pvMax, sanMax } from '../lib/derivedStats'

const EyeResetButton = lazy(() => import('./EyeResetButton'))

const periciasBreakpoints = {
  default: 4,
  1200: 3,
  900: 2,
  600: 1,
}

function InfoTooltip({ text }) {
  return (
    <span className="info-tooltip-wrap" tabIndex={0}>
      <img src="/info-icon.png" alt="info" className="info-icon" />
      <span className="info-tooltip-text">{text}</span>
    </span>
  )
}

function numberValue(value, fallback = 0) {
  const parsed = parseInt(value, 10)
  return Number.isNaN(parsed) ? fallback : parsed
}

function arcPath(startAngle, endAngle, radius = 87) {
  const point = angle => {
    const radians = (angle * Math.PI) / 180
    return {
      x: 100 + radius * Math.cos(radians),
      y: 100 + radius * Math.sin(radians),
    }
  }
  const start = point(startAngle)
  const end = point(endAngle)
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 0 1 ${end.x} ${end.y}`
}

export default function FichaCompleta({
  char,
  onUpdate,
  onNudge,
  onClamp,
  editable,
  isMaster,
  autoCalc = false,
  confirmReset = false,
  resetting = false,
  onResetRequested,
  onCancelReset,
  onConfirmReset,
}) {
  const holdRef = useRef({ timeout: null, interval: null, handledPointer: false })
  const arcAngles = [-148, -28, 92]
  const derivedMov = mov(
    numberValue(char.for_forca),
    numberValue(char.des_destreza),
    numberValue(char.tam_tamanho),
    numberValue(char.age)
  )
  const combatSum = numberValue(char.for_forca) + numberValue(char.tam_tamanho)
  const damageBonus = danoExtra(numberValue(char.for_forca), numberValue(char.tam_tamanho))
  const build = corpo(numberValue(char.for_forca), numberValue(char.tam_tamanho))

  function maximumValue(status) {
    if (!autoCalc) return numberValue(char[`${status.key}_max`])
    if (status.key === 'pv') {
      return pvMax(numberValue(char.con_constituicao), numberValue(char.tam_tamanho))
    }
    if (status.key === 'san') return sanMax(numberValue(char.pod_poder))
    return numberValue(char[`${status.key}_max`])
  }

  function periciaValue(pericia) {
    if (pericia.calculado === 'des/2') {
      return esquivarBase(numberValue(char.des_destreza))
    }
    if (pericia.calculado === 'edu') {
      return linguaNatural(numberValue(char.edu_educacao))
    }
    return numberValue(char[pericia.key], pericia.base)
  }

  function clampMaximum(status) {
    const maxKey = `${status.key}_max`
    onClamp(maxKey, 0, 999)
  }

  function stopNudgeHold() {
    clearTimeout(holdRef.current.timeout)
    clearInterval(holdRef.current.interval)
    holdRef.current.timeout = null
    holdRef.current.interval = null
  }

  function startNudgeHold(key, delta, event) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    stopNudgeHold()
    holdRef.current.handledPointer = true
    onNudge(key, delta, 0, 999)
    holdRef.current.timeout = setTimeout(() => {
      holdRef.current.interval = setInterval(() => onNudge(key, delta, 0, 999), 80)
    }, 350)
  }

  function handleNudgeClick(key, delta) {
    if (holdRef.current.handledPointer) {
      holdRef.current.handledPointer = false
      return
    }
    onNudge(key, delta, 0, 999)
  }

  useEffect(() => () => stopNudgeHold(), [])

  return (
    <div className="ficha-page">
      <div className="ficha-top-grid">
        <section className="ficha-status-card" aria-label="Status do investigador">
          <div className="ficha-meter-wrap">
            <span className="ficha-meter-halo" aria-hidden="true" />
            <svg className="ficha-meter" viewBox="0 0 200 200" role="img" aria-label="Medidor de vida, sanidade e sorte">
              <defs>
                <radialGradient id="ficha-cosmos-gradient" cx="35%" cy="35%" r="70%">
                  <stop offset="0%" stopColor="#e8b84b" />
                  <stop offset="100%" stopColor="#7a5510" />
                </radialGradient>
              </defs>
              {STATUS.map((status, index) => {
                const current = numberValue(char[`${status.key}_atual`])
                const max = maximumValue(status)
                const hasOverflow = current > max
                const percentage = hasOverflow
                  ? Math.max(8, (max / current) * 100)
                  : max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0
                const overflowPercentage = hasOverflow ? 100 - percentage : 0
                const start = arcAngles[index]
                const labelAngle = start + 56
                const labelRadius = 110
                const labelRadians = (labelAngle * Math.PI) / 180
                return (
                  <g key={status.key}>
                    <path
                      d={arcPath(start, start + 112)}
                      pathLength="100"
                      fill="none"
                      stroke={status.color}
                      strokeOpacity="0.22"
                      strokeWidth="11"
                    />
                    {percentage > 0 && (
                      <path
                        d={arcPath(start, start + 112)}
                        pathLength="100"
                        fill="none"
                        stroke={status.color}
                        strokeWidth="11"
                        strokeLinecap="round"
                        strokeDasharray={`${percentage} 100`}
                        className="ficha-meter-fill"
                      />
                    )}
                    {overflowPercentage > 0 && (
                      <path
                        d={arcPath(start, start + 112)}
                        pathLength="100"
                        fill="none"
                        stroke={status.overflowColor}
                        strokeWidth="11"
                        strokeLinecap="round"
                        strokeDasharray={`${overflowPercentage} 100`}
                        strokeDashoffset={-percentage}
                        className="ficha-meter-overflow"
                      />
                    )}
                    <text
                      x={100 + labelRadius * Math.cos(labelRadians)}
                      y={100 + labelRadius * Math.sin(labelRadians)}
                      className="ficha-meter-value"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={status.color}
                    >
                      {current}/{max}
                    </text>
                  </g>
                )
              })}
              {(!editable || !onResetRequested) && (
                <>
                  <circle cx="100" cy="100" r="24" fill="url(#ficha-cosmos-gradient)" className="ficha-meter-logo-bg" />
                  <image href="/Cosmos.png" x="71" y="72" width="60" height="60" preserveAspectRatio="xMidYMid meet" />
                </>
              )}
            </svg>
            {editable && onResetRequested && (
              confirmReset ? (
                <div className="ficha-reset-confirm ficha-meter-reset-confirm" role="dialog" aria-label="Confirmar limpeza da ficha">
                  <strong>Restaurar valores padrão?</strong>
                  <span>A identificação será mantida.</span>
                  <div>
                    <button type="button" className="btn btn-ghost" onClick={onCancelReset}>Cancelar</button>
                    <button type="button" className="btn btn-danger" onClick={onConfirmReset} disabled={resetting}>
                      {resetting ? '...' : 'Resetar'}
                    </button>
                  </div>
                </div>
              ) : (
                <Suspense fallback={<div className="eye-reset-loading ficha-meter-eye-loading">...</div>}>
                  <EyeResetButton onClosed={onResetRequested} />
                </Suspense>
              )
            )}
          </div>

          <div className="ficha-status-controls">
            {STATUS.map(status => {
              const currentKey = `${status.key}_atual`
              const maxKey = `${status.key}_max`
              const current = numberValue(char[currentKey])
              const max = maximumValue(status)
              const calculatedMaximum = autoCalc && (status.key === 'pv' || status.key === 'san')

              return (
                <div className="ficha-status-control" key={status.key}>
                  <span className="ficha-status-label" style={{ color: status.color }}>{status.label}</span>
                  <div className="ficha-status-current">
                    {editable && (
                      <button
                        type="button"
                        className="stat-ctrl-btn"
                        aria-label={`Diminuir ${status.label}`}
                        onPointerDown={event => startNudgeHold(currentKey, -1, event)}
                        onPointerUp={stopNudgeHold}
                        onPointerCancel={() => {
                          stopNudgeHold()
                          holdRef.current.handledPointer = false
                        }}
                        onClick={() => handleNudgeClick(currentKey, -1)}
                      >−</button>
                    )}
                    {editable ? (
                      <input
                        type="number"
                        className="stat-input ficha-current-input"
                        aria-label={`Valor atual de ${status.label}`}
                        value={char[currentKey] ?? ''}
                        onChange={event => onUpdate(currentKey, event.target.value === '' ? '' : parseInt(event.target.value, 10))}
                        onBlur={() => onClamp(currentKey, 0, 999)}
                        min={0}
                        max={999}
                      />
                    ) : (
                      <span className="ficha-status-number">{current}</span>
                    )}
                    <div className="ficha-status-maximum">
                      <span>/</span>
                      {editable ? (
                        <input
                          type="number"
                          className="stat-input ficha-maximum-input"
                          aria-label={`Máximo de ${status.label}`}
                          value={calculatedMaximum ? max : char[maxKey] ?? ''}
                          readOnly={calculatedMaximum}
                          onChange={event => onUpdate(maxKey, event.target.value === '' ? '' : parseInt(event.target.value, 10))}
                          onBlur={() => !calculatedMaximum && clampMaximum(status)}
                          min={0}
                          max={999}
                        />
                      ) : (
                        <span>{max}</span>
                      )}
                    </div>
                    {editable && (
                      <button
                        type="button"
                        className="stat-ctrl-btn"
                        aria-label={`Aumentar ${status.label}`}
                        onPointerDown={event => startNudgeHold(currentKey, 1, event)}
                        onPointerUp={stopNudgeHold}
                        onPointerCancel={() => {
                          stopNudgeHold()
                          holdRef.current.handledPointer = false
                        }}
                        onClick={() => handleNudgeClick(currentKey, 1)}
                      >+</button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="card ficha-identity-card">
          <div className="ficha-identity-heading">
            <h2>Identificação</h2>
            {isMaster ? (
              <button
                type="button"
                className={`btn ${char.is_npc ? 'btn-danger' : 'btn-ghost'}`}
                onClick={() => onUpdate('is_npc', !char.is_npc)}
              >
                {char.is_npc ? '🤖 NPC — clique para marcar como Jogador' : '👤 Jogador — clique para marcar como NPC'}
              </button>
            ) : (
              <span className={`badge ${char.is_npc ? 'badge-red' : 'badge-gold'}`}>
                {char.is_npc ? 'NPC' : 'Jogador'}
              </span>
            )}
          </div>

          <div className="ficha-identity-fields">
            <div className="ficha-field ficha-field-name">
              <label htmlFor="ficha-name">Nome</label>
              <input
                id="ficha-name"
                type="text"
                value={char.name || ''}
                onChange={event => onUpdate('name', event.target.value)}
                placeholder="Nome completo..."
                readOnly={!editable}
              />
            </div>
            <div className="ficha-field ficha-field-birthplace">
              <label htmlFor="ficha-birthplace">Nascido em</label>
              <input
                id="ficha-birthplace"
                type="text"
                value={char.birthplace || ''}
                onChange={event => onUpdate('birthplace', event.target.value)}
                placeholder="Cidade, País..."
                readOnly={!editable}
              />
            </div>
            <div className="ficha-field ficha-field-residence">
              <label htmlFor="ficha-residence">Residência</label>
              <input
                id="ficha-residence"
                type="text"
                value={char.residence || ''}
                onChange={event => onUpdate('residence', event.target.value)}
                placeholder="Endereço atual..."
                readOnly={!editable}
              />
            </div>
            <div className="ficha-field ficha-field-occupation">
              <label htmlFor="ficha-occupation">Ocupação</label>
              <input
                id="ficha-occupation"
                type="text"
                value={char.occupation || ''}
                onChange={event => onUpdate('occupation', event.target.value)}
                placeholder="Detetive, Médico..."
                readOnly={!editable}
              />
            </div>
            <div className="ficha-field ficha-field-age">
              <label htmlFor="ficha-age">Idade</label>
              <input
                id="ficha-age"
                type="number"
                className="stat-input ficha-age-input"
                value={char.age ?? ''}
                onChange={event => onUpdate('age', event.target.value === '' ? '' : parseInt(event.target.value, 10))}
                onBlur={() => onClamp('age', 1, 120)}
                min={1}
                max={120}
                readOnly={!editable}
              />
            </div>
            <div className="ficha-field ficha-field-sex">
              <label>Sexo</label>
              <div className="ficha-sex-buttons">
                {['M', 'F'].map(sex => (
                  <button
                    key={sex}
                    type="button"
                    className={`btn ${char.sex === sex ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => editable && onUpdate('sex', sex)}
                    disabled={!editable}
                  >{sex}</button>
                ))}
              </div>
            </div>
          </div>

          <div className="ficha-attributes">
            {CARACTERISTICAS.map(attribute => (
              <div className="ficha-attribute-card" key={attribute.key}>
                <label className="ficha-attribute-label">
                  {attribute.label}
                  <InfoTooltip text={attribute.full} />
                </label>
                <div className="stat-ctrl">
                  {editable && (
                    <button
                      type="button"
                      className="stat-ctrl-btn"
                      aria-label={`Diminuir ${attribute.full}`}
                      onClick={() => onNudge(attribute.key, -1, 0, 99)}
                    >−</button>
                  )}
                  {editable ? (
                    <input
                      type="number"
                      className="stat-input"
                      value={autoCalc && attribute.key === 'taxa_mov' ? derivedMov : char[attribute.key] ?? ''}
                      readOnly={autoCalc && attribute.key === 'taxa_mov'}
                      onChange={event => onUpdate(attribute.key, event.target.value === '' ? '' : parseInt(event.target.value, 10))}
                      onBlur={() => onClamp(attribute.key, 0, 99)}
                      min={0}
                      max={99}
                    />
                  ) : (
                    <span className="stat-ctrl-val">
                      {autoCalc && attribute.key === 'taxa_mov' ? derivedMov : numberValue(char[attribute.key])}
                    </span>
                  )}
                  {editable && (
                    <button
                      type="button"
                      className="stat-ctrl-btn"
                      aria-label={`Aumentar ${attribute.full}`}
                      onClick={() => onNudge(attribute.key, 1, 0, 99)}
                    >+</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="ficha-pericias-section">
        <h2 className="ficha-pericias-title">Perícias</h2>
        <section className="card ficha-combat-card" aria-label="Valores de combate">
          <h3 className="ficha-combat-title">Combate</h3>
          <div className="ficha-combat-stats">
            <div className="ficha-combat-stat">
              <span className="ficha-combat-label">FOR + TAM</span>
              <span className="ficha-combat-value">{combatSum}</span>
            </div>
            <div className="ficha-combat-stat">
              <span className="ficha-combat-label">Dano Extra</span>
              <span className="ficha-combat-value">{damageBonus}</span>
            </div>
            <div className="ficha-combat-stat">
              <span className="ficha-combat-label">Corpo</span>
              <span className="ficha-combat-value">{build > 0 ? `+${build}` : build}</span>
            </div>
          </div>
        </section>
        <div className="ficha-pericias-legend">
          <span className="ficha-legend-label">Legenda:</span>
          <span className="ficha-legend-regular">Regular = valor cheio</span>
          <span className="ficha-legend-difficult">Difícil = ÷2</span>
          <span className="ficha-legend-extreme">Extremo = ÷5</span>
        </div>

        <Masonry
          breakpointCols={periciasBreakpoints}
          className="ficha-pericias-grid"
          columnClassName="ficha-pericias-column"
        >
          {PERICIAS_GRUPOS.map((group, groupIndex) => (
            <section
              className="card ficha-pericia-card"
              key={group.grupo}
              style={{ '--ficha-card-index': groupIndex }}
            >
              <h3 className="ficha-pericia-title">{group.grupo}</h3>
              <div className="ficha-pericia-columns" aria-hidden="true">
                <span>Perícia</span>
                <span>Base</span>
                <span>Reg.</span>
                <span>Dif.</span>
                <span>Ext.</span>
              </div>
              {[...group.pericias]
                .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
                .map(pericia => {
                  const value = periciaValue(pericia)
                  const calculated = !!pericia.calculado

                  return (
                    <div className="ficha-pericia-row" key={pericia.key}>
                      <span className="ficha-pericia-name" title={pericia.label}>{pericia.label}</span>
                      <span className="ficha-pericia-base">{pericia.base}%</span>
                      <div className="ficha-pericia-regular">
                        {calculated ? (
                          <span className="ficha-pericia-calculated">{value}%</span>
                        ) : editable ? (
                          <input
                            type="number"
                            className="pericia-input ficha-pericia-input"
                            aria-label={`${pericia.label} regular`}
                            value={char[pericia.key] ?? ''}
                            onChange={event => onUpdate(pericia.key, event.target.value === '' ? '' : parseInt(event.target.value, 10))}
                            onBlur={() => onClamp(pericia.key, 0, 99)}
                            min={0}
                            max={99}
                          />
                        ) : (
                          <span className="ficha-pericia-calculated">{value}%</span>
                        )}
                      </div>
                      <span className="ficha-pericia-difficult">{Math.floor(value / 2)}%</span>
                      <span className="ficha-pericia-extreme">{Math.floor(value / 5)}%</span>
                    </div>
                  )
                })}
            </section>
          ))}
        </Masonry>
      </section>
    </div>
  )
}
