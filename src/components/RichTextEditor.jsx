import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core'
import { pt } from '@blocknote/core/locales'
import { useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/mantine/style.css'
import { sanitizeDiaryHtml } from '../lib/diary'

const diarySchema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: defaultBlockSpecs.paragraph,
    heading: defaultBlockSpecs.heading,
    bulletListItem: defaultBlockSpecs.bulletListItem,
    numberedListItem: defaultBlockSpecs.numberedListItem,
    quote: defaultBlockSpecs.quote,
  },
  inlineContentSpecs: {
    text: defaultInlineContentSpecs.text,
    link: defaultInlineContentSpecs.link,
  },
  styleSpecs: {
    bold: defaultStyleSpecs.bold,
    italic: defaultStyleSpecs.italic,
    underline: defaultStyleSpecs.underline,
    strike: defaultStyleSpecs.strike,
    textColor: defaultStyleSpecs.textColor,
  },
})

const diaryTheme = {
  colors: {
    editor: { text: '#e8dfc7', background: '#292929' },
    menu: { text: '#e8dfc7', background: '#181309' },
    tooltip: { text: '#e8dfc7', background: '#2a2015' },
    hovered: { text: '#e8dfc7', background: '#2a2015' },
    selected: { text: '#e8dfc7', background: '#7a5510' },
    disabled: { text: '#77736a', background: '#181309' },
    shadow: 'rgba(0, 0, 0, 0.45)',
    border: 'rgba(100, 82, 55, 0.5)',
    sideMenu: '#af8434',
    highlights: {
      gray: { text: '#e8dfc7', background: '#55534e' },
      brown: { text: '#e8dfc7', background: '#7a5510' },
      red: { text: '#e8dfc7', background: '#9b2335' },
      orange: { text: '#181309', background: '#e4a32c' },
      yellow: { text: '#181309', background: '#e4a32c' },
      green: { text: '#e8dfc7', background: '#315b3d' },
      blue: { text: '#e8dfc7', background: '#28506c' },
      purple: { text: '#e8dfc7', background: '#5b2d82' },
      pink: { text: '#181309', background: '#d887a8' },
    },
  },
  borderRadius: 6,
  fontFamily: "'EB Garamond', Georgia, serif",
}

const RichTextEditor = forwardRef(function RichTextEditor({
  valueHtml,
  valueBlocks,
  onChange,
  onReady,
  onLoadError,
  className = '',
}, ref) {
  const editor = useCreateBlockNote({ schema: diarySchema, dictionary: pt })
  const [status, setStatus] = useState('loading')
  const hydratingRef = useRef(true)
  const onReadyRef = useRef(onReady)
  const onLoadErrorRef = useRef(onLoadError)
  onReadyRef.current = onReady
  onLoadErrorRef.current = onLoadError

  useImperativeHandle(ref, () => ({
    getContent() {
      const blocks = editor.document
      return {
        contentBlocks: blocks,
        contentHtml: sanitizeDiaryHtml(editor.blocksToHTMLLossy(blocks)),
      }
    },
  }), [editor])

  useEffect(() => {
    try {
      let blocks
      if (Array.isArray(valueBlocks)) {
        try {
          blocks = valueBlocks
          if (blocks.length) editor.replaceBlocks(editor.document, blocks)
        } catch (error) {
          blocks = editor.tryParseHTMLToBlocks(sanitizeDiaryHtml(valueHtml || ''))
          if (blocks.length) editor.replaceBlocks(editor.document, blocks)
          onLoadErrorRef.current(new Error(`Não foi possível abrir o formato salvo; o conteúdo HTML foi recuperado. ${error.message}`))
        }
      } else {
        blocks = editor.tryParseHTMLToBlocks(sanitizeDiaryHtml(valueHtml || ''))
        if (blocks.length) editor.replaceBlocks(editor.document, blocks)
      }
      hydratingRef.current = false
      setStatus('ready')
      onReadyRef.current(true)
    } catch (error) {
      hydratingRef.current = false
      setStatus('error')
      onReadyRef.current(false)
      onLoadErrorRef.current(error)
    }
  }, [editor])

  return (
    <div className={`diary-editor ${className}${status === 'loading' ? ' diary-editor-loading' : ''}`}>
      {status === 'loading' && <p className="diary-editor-message">Carregando editor...</p>}
      {status === 'error' ? (
        <p className="diary-editor-message diary-editor-error">
          Não foi possível carregar o conteúdo. Atualize a página ou tente novamente.
        </p>
      ) : (
        <BlockNoteView
          editor={editor}
          theme={diaryTheme}
          editable={status === 'ready'}
          sideMenu={false}
          onChange={() => {
            if (!hydratingRef.current) onChange()
          }}
        />
      )}
    </div>
  )
})

export default RichTextEditor
