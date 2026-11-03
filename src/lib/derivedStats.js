// Valores derivados confirmados para Chamado de Cthulhu 7ª edição nesta mesa.

/** Calcula os pontos de vida máximos a partir de CON e TAM. */
export function pvMax(con, tam) {
  return Math.floor((con + tam) / 10)
}

/** Calcula a sanidade inicial/máxima a partir de POD. */
export function sanMax(pod) {
  return pod
}

/** Keeps maximum HP/SAN in sync with their attributes and preserves depleted current values. */
export function syncDerivedStatus(previous, next, changedKey) {
  const updates = []
  if (changedKey === 'con_constituicao' || changedKey === 'tam_tamanho') {
    updates.push(['pv', pvMax(Number(next.con_constituicao) || 0, Number(next.tam_tamanho) || 0)])
  }
  if (changedKey === 'pod_poder') {
    updates.push(['san', sanMax(Number(next.pod_poder) || 0)])
  }

  for (const [key, maximum] of updates) {
    const maximumKey = `${key}_max`
    const currentKey = `${key}_atual`
    const previousMaximum = Number(previous[maximumKey]) || 0
    const current = Number(previous[currentKey]) || 0
    next[maximumKey] = maximum
    if (current === previousMaximum || (current === 0 && previousMaximum === 0)) {
      next[currentKey] = maximum
    }
  }

  return next
}

/** Calcula o movimento, incluindo a redução por idade. */
export function mov(forca, destreza, tamanho, idade) {
  const base = forca > tamanho && destreza > tamanho
    ? 9
    : forca >= tamanho || destreza >= tamanho
      ? 8
      : 7
  const redutorIdade = idade >= 40
    ? Math.min(5, Math.floor((idade - 40) / 10) + 1)
    : 0
  return base - redutorIdade
}

/** Calcula os pontos de magia máximos a partir de POD. */
export function mpMax(pod) {
  return Math.floor(pod / 5)
}

/** Calcula a perícia Esquivar, metade de DES arredondada para baixo. */
export function esquivarBase(des) {
  return Math.floor(des / 2)
}

/** Calcula a perícia Língua Natural, igual a EDU. */
export function linguaNatural(edu) {
  return edu
}

/** Calcula a metade de um atributo, arredondada para baixo. */
export function metadeAtributo(valor) {
  return Math.floor(valor / 2)
}

/** Calcula um quinto de um atributo, arredondado para baixo. */
export function quintoAtributo(valor) {
  return Math.floor(valor / 5)
}

/** Calcula os pontos de perícias de interesses pessoais. */
export function pontosInteressePessoal(inteligencia) {
  return inteligencia * 2
}

function faixaCombate(forca, tamanho) {
  const soma = forca + tamanho
  if (soma <= 64) return { dano: '-2', corpo: -2 }
  if (soma <= 84) return { dano: '-1', corpo: -1 }
  if (soma <= 124) return { dano: '0', corpo: 0 }
  if (soma <= 164) return { dano: '+1D4', corpo: 1 }
  if (soma <= 204) return { dano: '+1D6', corpo: 2 }

  const dados = 2 + Math.floor((soma - 205) / 80)
  return { dano: `+${dados}D6`, corpo: dados + 1 }
}

/** Calcula o dano extra (DX) conforme FOR + TAM. */
export function danoExtra(forca, tamanho) {
  return faixaCombate(forca, tamanho).dano
}

/** Calcula o Corpo (Build) conforme FOR + TAM. */
export function corpo(forca, tamanho) {
  return faixaCombate(forca, tamanho).corpo
}
