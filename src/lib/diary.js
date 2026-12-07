import DOMPurify from 'dompurify'
import { supabase } from './supabase'

const ALLOWED_TAGS = [
  'a', 'blockquote', 'br', 'div', 'em', 'font', 'h1', 'h2', 'h3',
  'li', 'ol', 'p', 's', 'span', 'strong', 'u', 'ul',
]
const ALLOWED_ATTR = ['color', 'href', 'style']

export function sanitizeDiaryHtml(html) {
  const clean = DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
  })
  const template = document.createElement('template')
  template.innerHTML = clean

  template.content.querySelectorAll('[style]').forEach(element => {
    const color = element.style.color
    const textAlign = element.style.textAlign
    element.removeAttribute('style')

    if (color && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(color)) {
      element.style.color = color
    }
    if (['left', 'center', 'right', 'justify'].includes(textAlign)) {
      element.style.textAlign = textAlign
    }
  })

  return template.innerHTML
}

export async function signDiaryImages(paths) {
  const results = await Promise.all(
    (paths || []).map(async path => {
      const { data, error } = await supabase
        .storage
        .from('campaign-diary-images')
        .createSignedUrl(path, 21600)
      if (error) throw error
      return { path, url: data.signedUrl }
    }),
  )
  return results
}

export function filenameForStorage(file) {
  const safeName = file.name
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(-100) || 'imagem'
  return `${crypto.randomUUID()}-${safeName}`
}

export function getSelectionOffsets(container) {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null

  const range = selection.getRangeAt(0)
  if (!container.contains(range.commonAncestorContainer)) return null

  const startRange = range.cloneRange()
  startRange.selectNodeContents(container)
  startRange.setEnd(range.startContainer, range.startOffset)

  const endRange = range.cloneRange()
  endRange.selectNodeContents(container)
  endRange.setEnd(range.endContainer, range.endOffset)

  const startOffset = startRange.toString().length
  const endOffset = endRange.toString().length
  const selectedText = (container.textContent || '').slice(startOffset, endOffset)
  if (!selectedText.trim()) return null

  return {
    start_offset: startOffset,
    end_offset: endOffset,
    selected_text: selectedText,
  }
}

export function applyDiaryHighlights(container, highlights) {
  const text = container.textContent || ''
  const valid = highlights
    .filter(item => text.slice(item.start_offset, item.end_offset) === item.selected_text)
    .sort((a, b) => a.start_offset - b.start_offset)
  if (!valid.length) return

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const nodes = []
  let node
  let globalOffset = 0

  while ((node = walker.nextNode())) {
    nodes.push({ node, start: globalOffset, end: globalOffset + node.nodeValue.length })
    globalOffset += node.nodeValue.length
  }

  nodes.forEach(({ node: textNode, start, end }) => {
    const applicable = valid.filter(item => item.start_offset < end && item.end_offset > start)
    if (!applicable.length) return

    const value = textNode.nodeValue
    const boundaries = new Set([0, value.length])
    applicable.forEach(item => {
      boundaries.add(Math.max(0, item.start_offset - start))
      boundaries.add(Math.min(value.length, item.end_offset - start))
    })
    const points = [...boundaries].sort((a, b) => a - b)
    const fragment = document.createDocumentFragment()

    for (let index = 0; index < points.length - 1; index += 1) {
      const from = points[index]
      const to = points[index + 1]
      if (from === to) continue
      const piece = value.slice(from, to)
      const highlight = applicable.find(item =>
        item.start_offset <= start + from && item.end_offset >= start + to,
      )

      if (!highlight) {
        fragment.append(document.createTextNode(piece))
        continue
      }

      const mark = document.createElement('mark')
      mark.className = 'diary-text-highlight'
      mark.dataset.highlightId = highlight.id
      mark.style.setProperty('--highlight-color', highlight.color)
      mark.textContent = piece
      fragment.append(mark)
    }

    textNode.parentNode.replaceChild(fragment, textNode)
  })
}
