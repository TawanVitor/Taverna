import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../lib/AuthContext'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/Toast'
import CosmosEye from '../components/CosmosEye'
import DiaryTree, { DiaryTreeIcon } from '../components/DiaryTree'
import { getNavigationState, pushNavigationState, replaceNavigationState } from '../lib/navigation'
import {
  applyDiaryHighlights,
  getSelectionOffsets,
  sanitizeDiaryHtml,
  signDiaryImages,
} from '../lib/diary'
import { buildDiaryTreeItems, getDiaryTreeChildren } from '../lib/diaryTree'

const RichTextEditor = lazy(() => import('../components/RichTextEditor'))

function getNotePlainText(html) {
  const container = document.createElement('div')
  container.innerHTML = sanitizeDiaryHtml(html)
  return container.textContent || ''
}

function PlayerDiaryTreeNode({ node, style, onOpenPage, onOpenFolder }) {
  const item = node.data
  const stop = event => event.stopPropagation()

  if (item.kind === 'folder') {
    return (
      <div style={style} className={`diary-arborist-row${node.isSelected ? ' selected' : ''}`}>
        <button
          type="button"
          className="diary-arborist-disclosure"
          aria-label={`${node.isOpen ? 'Recolher' : 'Expandir'} ${item.name}`}
          aria-expanded={node.isOpen}
          onClick={event => {
            stop(event)
            node.toggle()
          }}
        >
          {node.isOpen ? '⌄' : '›'}
        </button>
        <button
          type="button"
          className="diary-arborist-label"
          onClick={event => {
            stop(event)
            node.toggle()
          }}
        >
          <DiaryTreeIcon kind="folder" className="diary-arborist-icon" />
          <span>{item.name}</span>
        </button>
        <button
          type="button"
          className="diary-arborist-open-folder"
          aria-label={`Abrir pasta ${item.name}`}
          title="Abrir pasta"
          onClick={event => {
            stop(event)
            onOpenFolder(item.source)
          }}
        >
          ›
        </button>
      </div>
    )
  }

  return (
    <div style={style} className={`diary-arborist-row${node.isSelected ? ' selected' : ''}`}>
      <button
        type="button"
        className="diary-arborist-label diary-arborist-page"
        onClick={event => {
          stop(event)
          onOpenPage(item.source)
        }}
      >
        <DiaryTreeIcon kind="page" className="diary-arborist-icon" />
        <span>{item.name}</span>
        <small>{new Date(item.source.published_at).toLocaleDateString()}</small>
      </button>
    </div>
  )
}

function HighlightedContent({ html, highlights, contentRef: externalRef, onSelectionChange }) {
  const internalRef = useRef(null)
  const contentRef = externalRef || internalRef

  useEffect(() => {
    if (!contentRef.current) return
    contentRef.current.innerHTML = sanitizeDiaryHtml(html)
    applyDiaryHighlights(contentRef.current, highlights)
  }, [html, highlights, contentRef])

  return (
    <div
      ref={contentRef}
      className="diary-rich-content"
      onMouseUp={onSelectionChange}
      onKeyUp={onSelectionChange}
    />
  )
}

function PageBody({ page, highlights = [], contentRef, onSelectionChange, onImageClick }) {
  return (
    <>
      <div className="diary-reader-images">
        {(page.images || []).map(image => (
          <button
            type="button"
            key={image.path}
            className="diary-reader-image-button"
            onClick={() => onImageClick(page, image)}
            aria-label={`Ampliar imagem da página ${page.title}`}
          >
            <img src={image.url} alt="" loading="lazy" />
          </button>
        ))}
      </div>
      <HighlightedContent
        html={page.content_html}
        highlights={highlights}
        contentRef={contentRef}
        onSelectionChange={onSelectionChange}
      />
    </>
  )
}

function DiaryImageLightbox({ imageUrl, pageTitle, onClose }) {
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const dragRef = useRef(null)

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  function setZoomLevel(level) {
    const next = Math.min(4, Math.max(1, level))
    setZoom(next)
    if (next === 1) setOffset({ x: 0, y: 0 })
  }

  function zoomBy(amount) {
    setZoomLevel(zoom + amount)
  }

  function beginDrag(event) {
    if (zoom === 1) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    }
  }

  function moveImage(event) {
    if (dragRef.current?.pointerId !== event.pointerId) return
    setOffset({
      x: dragRef.current.offsetX + event.clientX - dragRef.current.x,
      y: dragRef.current.offsetY + event.clientY - dragRef.current.y,
    })
  }

  function endDrag(event) {
    if (dragRef.current?.pointerId !== event.pointerId) return
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div
      className="diary-image-lightbox-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="diary-image-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={`Imagem ampliada: ${pageTitle}`}
      >
        <header className="diary-image-lightbox-controls">
          <span>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => zoomBy(-0.25)}
            disabled={zoom <= 1}
            aria-label="Diminuir zoom"
          >
            −
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => zoomBy(0.25)}
            disabled={zoom >= 4}
            aria-label="Aumentar zoom"
          >
            +
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setZoomLevel(1)} disabled={zoom === 1}>
            Ajustar
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose} aria-label="Fechar imagem ampliada">
            ×
          </button>
        </header>
        <div
          className="diary-image-lightbox-viewport"
          onWheel={event => {
            event.preventDefault()
            zoomBy(event.deltaY < 0 ? 0.25 : -0.25)
          }}
        >
          <img
            src={imageUrl}
            alt={`Imagem da página ${pageTitle}`}
            draggable="false"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
            onDoubleClick={() => setZoomLevel(zoom === 1 ? 2 : 1)}
            onPointerDown={beginDrag}
            onPointerMove={moveImage}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          />
        </div>
      </section>
    </div>
  )
}

export default function DiaryPlayerPage({ diary }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [folders, setFolders] = useState([])
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(true)
  const [currentFolderId, setCurrentFolderId] = useState(null)
  const [selectedPage, setSelectedPage] = useState(null)
  const [expandedFolders, setExpandedFolders] = useState(() => new Set())
  const [announcement, setAnnouncement] = useState(null)
  const [lightboxImage, setLightboxImage] = useState(null)
  const [coverImageUrl, setCoverImageUrl] = useState(null)
  const coverImageUrlRef = useRef(coverImageUrl)
  coverImageUrlRef.current = coverImageUrl
  const [notes, setNotes] = useState([])
  const [newNote, setNewNote] = useState('')
  const [noteEditorReady, setNoteEditorReady] = useState(false)
  const [noteEditorResetKey, setNoteEditorResetKey] = useState(0)
  const [tags, setTags] = useState([])
  const [attachedTagIds, setAttachedTagIds] = useState([])
  const [newTag, setNewTag] = useState('')
  const [highlights, setHighlights] = useState([])
  const [savingNote, setSavingNote] = useState(false)
  const [annotationLoading, setAnnotationLoading] = useState(false)
  const contentRef = useRef(null)
  const noteEditorRef = useRef(null)
  const knownPageIdsRef = useRef(new Set())
  const annotationRequestRef = useRef(0)
  const selectedTextRef = useRef(null)
  const pagesRef = useRef(pages)
  const currentFolderIdRef = useRef(currentFolderId)
  const selectedPageRef = useRef(selectedPage)
  pagesRef.current = pages
  currentFolderIdRef.current = currentFolderId
  selectedPageRef.current = selectedPage
  const treeItems = useMemo(() => buildDiaryTreeItems(folders, pages), [folders, pages])
  const visibleTreeItems = useMemo(
    () => getDiaryTreeChildren(treeItems, currentFolderId),
    [treeItems, currentFolderId],
  )
  const initialOpenState = useMemo(
    () => Object.fromEntries(folders.map(folder => [folder.id, expandedFolders.has(folder.id)])),
    [folders, expandedFolders],
  )
  const currentFolder = folders.find(folder => folder.id === currentFolderId)
  const newNoteText = getNotePlainText(newNote)
  const recentPages = pages.slice(0, 3)

  useEffect(() => {
    let active = true

    async function loadDiary() {
      setLoading(true)
      const [folderResult, pageResult] = await Promise.all([
        supabase.from('diary_folders').select('*').eq('diary_id', diary.id).order('name'),
        supabase.from('diary_pages').select('*').eq('diary_id', diary.id)
          .eq('published', true).order('published_at', { ascending: false }),
      ])
      if (!active) return
      if (folderResult.error || pageResult.error) {
        toast(`Erro ao carregar o diário: ${folderResult.error?.message || pageResult.error?.message}`, 'error')
        setLoading(false)
        return
      }

      try {
        const hydrated = await Promise.all((pageResult.data || []).map(hydratePage))
        if (!active) return
        knownPageIdsRef.current = new Set(hydrated.map(page => page.id))
        setFolders(folderResult.data || [])
        setExpandedFolders(new Set((folderResult.data || []).map(folder => folder.id)))
        setPages(hydrated)
      } catch (error) {
        toast(`Erro ao carregar imagens do diário: ${error.message}`, 'error')
      }
      setLoading(false)
    }

    loadDiary()
    const channel = supabase
      .channel(`diary-player-${diary.id}-${user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'diary_pages',
        filter: `diary_id=eq.${diary.id}`,
      }, async payload => {
        if (payload.eventType === 'DELETE' || !payload.new?.published) {
          const removedId = payload.old?.id || payload.new?.id
          knownPageIdsRef.current.delete(removedId)
          setPages(previous => previous.filter(page => page.id !== removedId))
          setSelectedPage(previous => previous?.id === removedId ? null : previous)
          return
        }

        try {
          const page = await hydratePage(payload.new)
          const isNewlyVisible = !knownPageIdsRef.current.has(page.id)
          knownPageIdsRef.current.add(page.id)
          setPages(previous => {
            const exists = previous.some(item => item.id === page.id)
            const next = exists
              ? previous.map(item => item.id === page.id ? page : item)
              : [page, ...previous]
            return next.sort((a, b) => new Date(b.published_at) - new Date(a.published_at))
          })
          setSelectedPage(previous => previous?.id === page.id ? page : previous)
          if (isNewlyVisible) {
            const currentNavigation = getNavigationState()?.diaryPlayer || {
              screen: 'library',
              folderId: currentFolderIdRef.current,
              folderStack: [null],
            }
            pushNavigationState({
              diaryPlayer: {
                ...currentNavigation,
                screen: 'announcement',
                announcementPageId: page.id,
              },
            })
            setAnnouncement(page)
          }
        } catch (error) {
          toast(`Erro ao abrir a nova informação: ${error.message}`, 'error')
        }
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'diary_folders',
        filter: `diary_id=eq.${diary.id}`,
      }, payload => {
        if (payload.eventType === 'DELETE') {
          setFolders(previous => previous.filter(folder => folder.id !== payload.old.id))
        } else {
          setFolders(previous => {
            const exists = previous.some(folder => folder.id === payload.new.id)
            return exists
              ? previous.map(folder => folder.id === payload.new.id ? payload.new : folder)
              : [...previous, payload.new]
          })
        }
      })
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(channel)
    }
  }, [diary.id, user.id])

  useEffect(() => {
    let active = true
    async function loadCoverImage() {
      if (!diary.cover_image_path) {
        setCoverImageUrl(null)
        return
      }
      const { data, error } = await supabase.storage
        .from('campaign-diary-images')
        .createSignedUrl(diary.cover_image_path, 21600)
      if (!active) return
      if (error) {
        toast(`Erro ao carregar a capa do diário: ${error.message}`, 'error')
        setCoverImageUrl(null)
        return
      }
      setCoverImageUrl(data.signedUrl)
    }
    loadCoverImage()
    return () => { active = false }
  }, [diary.cover_image_path, toast])

  async function hydratePage(page) {
    const images = await signDiaryImages(page.image_paths || [])
    return { ...page, images }
  }

  function navigateToFolder(folderId) {
    if (folderId === currentFolderIdRef.current) return
    const currentNavigation = getNavigationState()?.diaryPlayer || {
      screen: 'library',
      folderId: currentFolderIdRef.current,
      folderStack: [null],
    }
    const folderStack = currentNavigation.folderStack || [currentFolderIdRef.current]
    pushNavigationState({
      diaryPlayer: {
        screen: 'library',
        folderId,
        folderStack: [...folderStack, folderId],
      },
    })
    currentFolderIdRef.current = folderId
    setCurrentFolderId(folderId)
  }

  function toggleFolder(folderId) {
    setExpandedFolders(previous => {
      const next = new Set(previous)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }

  async function openPage(page, options = {}) {
    const currentNavigation = getNavigationState()?.diaryPlayer || {
      screen: 'library',
      folderId: currentFolderIdRef.current,
      folderStack: [null],
    }
    const nextNavigation = {
      ...currentNavigation,
      screen: 'reader',
      folderId: options.folderId === undefined ? currentFolderIdRef.current : options.folderId,
      pageId: page.id,
    }
    if (options.historyAction === 'replace') replaceNavigationState({ diaryPlayer: nextNavigation })
    else if (options.historyAction !== 'none') pushNavigationState({ diaryPlayer: nextNavigation })

    currentFolderIdRef.current = nextNavigation.folderId
    setCurrentFolderId(nextNavigation.folderId)
    selectedTextRef.current = null
    selectedPageRef.current = page
    setSelectedPage(page)
    setNewNote('')
    setNoteEditorReady(false)
    setNotes([])
    setAttachedTagIds([])
    setHighlights([])
    setAnnotationLoading(true)
    const requestId = ++annotationRequestRef.current
    const [noteResult, tagResult, attachedResult, highlightResult] = await Promise.all([
      supabase.from('diary_notes').select('*').eq('page_id', page.id).eq('user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('diary_tags').select('*').eq('diary_id', diary.id).eq('user_id', user.id).order('name'),
      supabase.from('diary_page_tags').select('tag_id').eq('page_id', page.id).eq('user_id', user.id),
      supabase.from('diary_highlights').select('*').eq('page_id', page.id).eq('user_id', user.id).order('start_offset'),
    ])
    if (requestId !== annotationRequestRef.current) return

    const error = noteResult.error || tagResult.error || attachedResult.error || highlightResult.error
    if (error) {
      toast(`Erro ao carregar suas anotações: ${error.message}`, 'error')
    } else {
      setNotes(noteResult.data || [])
      setTags(tagResult.data || [])
      setAttachedTagIds((attachedResult.data || []).map(item => item.tag_id))
      setHighlights(highlightResult.data || [])
    }
    setAnnotationLoading(false)
  }

  async function addNote(event) {
    event.preventDefault()
    const contentHtml = noteEditorRef.current?.getContent().contentHtml || ''
    const plainText = getNotePlainText(contentHtml).trim()
    if (!selectedPage || !plainText || !noteEditorReady) return
    if (plainText.length > 10000) {
      toast('A anotação deve ter no máximo 10.000 caracteres.', 'error')
      return
    }
    setSavingNote(true)
    const { data, error } = await supabase
      .from('diary_notes')
      .insert({ page_id: selectedPage.id, user_id: user.id, content: contentHtml })
      .select()
      .single()
    setSavingNote(false)
    if (error) {
      toast(`Erro ao salvar anotação: ${error.message}`, 'error')
      return
    }
    setNotes(previous => [data, ...previous])
    setNewNote('')
    setNoteEditorReady(false)
    setNoteEditorResetKey(previous => previous + 1)
  }

  async function deleteNote(note) {
    const { error } = await supabase.from('diary_notes').delete().eq('id', note.id)
    if (error) {
      toast(`Erro ao excluir anotação: ${error.message}`, 'error')
      return
    }
    setNotes(previous => previous.filter(item => item.id !== note.id))
  }

  async function createTag(event) {
    event.preventDefault()
    const name = newTag.trim()
    if (!name || !selectedPage) return
    const { data, error } = await supabase
      .from('diary_tags')
      .insert({ diary_id: diary.id, user_id: user.id, name })
      .select()
      .single()
    if (error) {
      toast(`Erro ao criar tag: ${error.message}`, 'error')
      return
    }

    const { error: attachError } = await supabase
      .from('diary_page_tags')
      .insert({ page_id: selectedPage.id, tag_id: data.id, user_id: user.id })
    if (attachError) {
      await supabase.from('diary_tags').delete().eq('id', data.id)
      toast(`Erro ao associar tag: ${attachError.message}`, 'error')
      return
    }
    setTags(previous => [...previous, data])
    setAttachedTagIds(previous => [...previous, data.id])
    setNewTag('')
  }

  async function toggleTag(tagId) {
    if (!selectedPage) return
    const isAttached = attachedTagIds.includes(tagId)
    const result = isAttached
      ? await supabase.from('diary_page_tags').delete()
        .eq('page_id', selectedPage.id).eq('tag_id', tagId).eq('user_id', user.id)
      : await supabase.from('diary_page_tags')
        .insert({ page_id: selectedPage.id, tag_id: tagId, user_id: user.id })
    if (result.error) {
      toast(`Erro ao atualizar tag: ${result.error.message}`, 'error')
      return
    }
    setAttachedTagIds(previous => isAttached
      ? previous.filter(id => id !== tagId)
      : [...previous, tagId])
  }

  async function addHighlight(color) {
    if (!selectedPage || !contentRef.current) return
    const selection = selectedTextRef.current || getSelectionOffsets(contentRef.current)
    if (!selection || contentRef.current.textContent.slice(selection.start_offset, selection.end_offset) !== selection.selected_text) {
      selectedTextRef.current = null
      toast('Selecione um trecho do texto para grifar.', 'error')
      return
    }
    const { data, error } = await supabase
      .from('diary_highlights')
      .insert({
        page_id: selectedPage.id,
        user_id: user.id,
        ...selection,
        color,
      })
      .select()
      .single()
    if (error) {
      toast(`Erro ao salvar marca-texto: ${error.message}`, 'error')
      return
    }
    setHighlights(previous => [...previous, data].sort((a, b) => a.start_offset - b.start_offset))
    selectedTextRef.current = null
    window.getSelection()?.removeAllRanges()
  }

  async function removeHighlight(highlight) {
    const { error } = await supabase.from('diary_highlights').delete().eq('id', highlight.id)
    if (error) {
      toast(`Erro ao remover marca-texto: ${error.message}`, 'error')
      return
    }
    setHighlights(previous => previous.filter(item => item.id !== highlight.id))
  }

  function closeReader() {
    annotationRequestRef.current += 1
    selectedTextRef.current = null
    selectedPageRef.current = null
    setSelectedPage(null)
    setNotes([])
    setTags([])
    setAttachedTagIds([])
    setHighlights([])
  }

  function openImageLightbox(page, image) {
    const currentNavigation = getNavigationState()?.diaryPlayer || {
      screen: selectedPageRef.current ? 'reader' : 'announcement',
      folderId: currentFolderIdRef.current,
      folderStack: [null],
    }
    pushNavigationState({
      diaryPlayer: {
        ...currentNavigation,
        screen: 'lightbox',
        returnScreen: currentNavigation.screen,
        returnPageId: page.id,
        imagePath: image.path,
      },
    })
    setLightboxImage({ imageUrl: image.url, pageId: page.id, pageTitle: page.title })
  }

  function openCoverLightbox() {
    if (!coverImageUrl) return
    const currentNavigation = getNavigationState()?.diaryPlayer || {
      screen: 'library',
      folderId: currentFolderIdRef.current,
      folderStack: [null],
    }
    pushNavigationState({
      diaryPlayer: {
        ...currentNavigation,
        screen: 'lightbox',
        returnScreen: currentNavigation.screen,
        returnPageId: null,
        imagePath: diary.cover_image_path,
      },
    })
    setLightboxImage({ imageUrl: coverImageUrl, pageTitle: diary.name })
  }

  function closeImageLightbox() {
    setLightboxImage(null)
    if (getNavigationState()?.diaryPlayer?.screen === 'lightbox') {
      window.history.back()
    }
  }

  function dismissAnnouncement() {
    setAnnouncement(null)
    if (getNavigationState()?.diaryPlayer?.screen === 'announcement') {
      window.history.back()
    }
  }

  useEffect(() => {
    function handlePopState(event) {
      const navigation = getNavigationState(event.state)
      if (navigation?.app?.page !== 'diary-player') return

      const destination = navigation.diaryPlayer || {
        screen: 'library',
        folderId: null,
        folderStack: [null],
      }
      currentFolderIdRef.current = destination.folderId || null
      setCurrentFolderId(currentFolderIdRef.current)

      if (destination.screen === 'lightbox') {
        const page = pagesRef.current.find(item => item.id === destination.returnPageId)
        const image = page?.images?.find(item => item.path === destination.imagePath)
        if (
          !destination.returnPageId
          && destination.imagePath === diary.cover_image_path
          && coverImageUrlRef.current
        ) {
          setLightboxImage({ imageUrl: coverImageUrlRef.current, pageTitle: diary.name })
        } else if (image && page) {
          setLightboxImage({ imageUrl: image.url, pageId: page.id, pageTitle: page.title })
        } else {
          setLightboxImage(null)
        }
        if (destination.returnScreen === 'announcement' && page) {
          setAnnouncement(page)
        } else if (destination.returnScreen === 'reader' && page && selectedPageRef.current?.id !== page.id) {
          openPage(page, { historyAction: 'none', folderId: destination.folderId })
          setAnnouncement(null)
        }
      } else if (destination.screen === 'reader') {
        setLightboxImage(null)
        const page = pagesRef.current.find(item => item.id === destination.pageId)
        if (page && selectedPageRef.current?.id !== page.id) {
          openPage(page, { historyAction: 'none', folderId: destination.folderId })
        } else if (!page) {
          closeReader()
        }
        setAnnouncement(null)
      } else if (destination.screen === 'announcement') {
        setLightboxImage(null)
        const page = pagesRef.current.find(item => item.id === destination.announcementPageId)
        if (page) setAnnouncement(page)
      } else {
        setLightboxImage(null)
        setAnnouncement(null)
        closeReader()
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    if (!announcement) return undefined
    function dismissOnEscape(event) {
      if (event.key === 'Escape') dismissAnnouncement()
    }
    window.addEventListener('keydown', dismissOnEscape)
    return () => window.removeEventListener('keydown', dismissOnEscape)
  }, [announcement])

  function cacheTextSelection() {
    selectedTextRef.current = getSelectionOffsets(contentRef.current)
  }

  function openAnnouncementPage() {
    const page = announcement
    setAnnouncement(null)
    const parentFolder = folders.find(folder => folder.id === page.folder_id)
    const folderId = parentFolder?.id || null
    currentFolderIdRef.current = folderId
    setCurrentFolderId(folderId)
    openPage(page, { historyAction: 'replace', folderId })
  }

  return (
    <div className="app-shell diary-shell">
      <nav className="topnav">
        <span className="topnav-title">{diary.name}</span>
        <span className="diary-player-label">Diário</span>
      </nav>

      <main
        className={`page diary-player-page${!selectedPage && coverImageUrl ? ' has-cover-background' : ''}`}
        style={!selectedPage && coverImageUrl
          ? { '--diary-cover-background': `url(${JSON.stringify(coverImageUrl)})` }
          : undefined}
      >
        {selectedPage ? (
          <>
            <header className="diary-player-header">
              <CosmosEye />
              <h1>{diary.name}</h1>
              <p>{diary.description || 'As descobertas da campanha'}</p>
            </header>
            <section className="card diary-reader-card">
            <header className="diary-reader-title">
              <span>{selectedPage.folder_id ? folders.find(item => item.id === selectedPage.folder_id)?.name : 'Diário'}</span>
              <h2>{selectedPage.title}</h2>
              {selectedPage.published_at && (
                <time dateTime={selectedPage.published_at}>
                  Liberado em {new Date(selectedPage.published_at).toLocaleString()}
                </time>
              )}
            </header>
            <PageBody
              page={selectedPage}
              highlights={highlights}
              contentRef={contentRef}
              onSelectionChange={cacheTextSelection}
              onImageClick={openImageLightbox}
            />

            <section className="diary-personal-tools">
              <div className="diary-highlight-tools">
                <span>Selecione um trecho e grife:</span>
                {[
                  ['#f0d95c', 'Amarelo'],
                  ['#8dd8a5', 'Verde'],
                  ['#91c9ef', 'Azul'],
                  ['#e9a1ce', 'Rosa'],
                ].map(([color, label]) => (
                  <button
                    key={color}
                    type="button"
                    className="diary-highlight-swatch"
                    style={{ '--highlight-color': color }}
                    onMouseDown={() => {
                      selectedTextRef.current = getSelectionOffsets(contentRef.current)
                    }}
                    onClick={() => addHighlight(color)}
                    aria-label={`Grifar de ${label.toLowerCase()}`}
                    title={`Grifar de ${label.toLowerCase()}`}
                  />
                ))}
              </div>

              {!!highlights.length && (
                <ul className="diary-highlight-list">
                  {highlights.map(highlight => (
                    <li key={highlight.id}>
                      <span style={{ '--highlight-color': highlight.color }}>{highlight.selected_text}</span>
                      <button type="button" className="btn btn-ghost" onClick={() => removeHighlight(highlight)}>
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="diary-tag-section">
                <h4>Tags desta página</h4>
                <div className="diary-tag-list">
                  {tags.map(tag => (
                    <label key={tag.id} className={`diary-tag-chip${attachedTagIds.includes(tag.id) ? ' selected' : ''}`}>
                      <input
                        type="checkbox"
                        checked={attachedTagIds.includes(tag.id)}
                        onChange={() => toggleTag(tag.id)}
                      />
                      {tag.name}
                    </label>
                  ))}
                  {!tags.length && <span className="diary-muted">Você ainda não criou tags.</span>}
                </div>
                <form className="diary-tag-create" onSubmit={createTag}>
                  <input
                    type="text"
                    value={newTag}
                    maxLength={40}
                    placeholder="Criar uma tag pessoal"
                    onChange={event => setNewTag(event.target.value)}
                  />
                  <button type="submit" className="btn btn-ghost">Criar tag</button>
                </form>
              </div>

              <div className="diary-note-section">
                <h4>Anotações pessoais</h4>
                <form onSubmit={addNote}>
                  <Suspense fallback={<p className="diary-editor-message">Carregando editor...</p>}>
                    <RichTextEditor
                      key={`${selectedPage.id}-${noteEditorResetKey}`}
                      ref={noteEditorRef}
                      valueHtml=""
                      onReady={setNoteEditorReady}
                      onLoadError={error => toast(`Erro ao carregar o editor de anotações: ${error.message}`, 'error')}
                      onChange={() => {
                        const content = noteEditorRef.current?.getContent().contentHtml || ''
                        setNewNote(content)
                      }}
                      className="diary-note-editor"
                    />
                  </Suspense>
                  <div className="diary-note-form-footer">
                    <span className={newNoteText.length > 10000 ? 'diary-note-limit-exceeded' : ''}>
                      {newNoteText.length.toLocaleString()} / 10.000 caracteres
                    </span>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={savingNote || !noteEditorReady || !newNoteText.trim() || newNoteText.length > 10000}
                    >
                      {savingNote ? 'Salvando...' : 'Adicionar anotação'}
                    </button>
                  </div>
                </form>
                {annotationLoading && <p className="diary-muted">Carregando suas marcações...</p>}
                <div className="diary-note-list">
                  {notes.map(note => (
                    <article key={note.id} className="diary-note">
                      <div
                        className="diary-note-content diary-rich-content"
                        dangerouslySetInnerHTML={{ __html: sanitizeDiaryHtml(note.content) }}
                      />
                      <time dateTime={note.created_at}>{new Date(note.created_at).toLocaleString()}</time>
                      <button type="button" className="btn btn-ghost" onClick={() => deleteNote(note)}>Excluir</button>
                    </article>
                  ))}
                  {!annotationLoading && !notes.length && <p className="diary-muted">Nenhuma anotação nesta página.</p>}
                </div>
              </div>
            </section>
            <p className="diary-personal-disclaimer">
              As anotações, tags e marca-textos são privados e não alteram o texto do mestre.
            </p>
            </section>
          </>
        ) : (
          <section className="diary-player-dashboard">
            <div className="diary-player-dashboard-main">
              <section className="diary-player-cover-card">
                <div className="diary-player-cover-art">
                  {coverImageUrl ? (
                    <button
                      type="button"
                      className="diary-player-cover-image-button"
                      aria-label={`Ampliar imagem de capa do diário ${diary.name}`}
                      onClick={openCoverLightbox}
                    >
                      <img src={coverImageUrl} alt="" />
                    </button>
                  ) : (
                    <div className="diary-player-cover-empty" aria-hidden="true">✦</div>
                  )}
                  <div className="diary-player-cover-title">
                    <span>Diário de campanha</span>
                    <h1>{diary.name}</h1>
                  </div>
                </div>
                <p>{diary.description || 'As descobertas da campanha'}</p>
              </section>

              <section className="diary-library">
                <div className="diary-library-heading">
                  <div>
                    <h2>{currentFolder?.name || 'Biblioteca'}</h2>
                  </div>
                  <span>{pages.length} {pages.length === 1 ? 'página liberada' : 'páginas liberadas'}</span>
                </div>

                {loading ? (
                  <div className="card diary-empty-state">Carregando conteúdo...</div>
                ) : currentFolderId === null ? (
                  <nav className="diary-player-tree" aria-label="Pastas e páginas do diário">
                    <div className="diary-player-tree-root">
                      <DiaryTreeIcon kind="folder" className="diary-player-tree-root-icon" />
                      <strong>Raiz</strong>
                    </div>
                    <DiaryTree
                      data={visibleTreeItems}
                      ariaLabel="Pastas e páginas do diário"
                      initialOpenState={initialOpenState}
                      onToggle={toggleFolder}
                      disableDrag
                    >
                      {props => (
                        <PlayerDiaryTreeNode
                          {...props}
                          onOpenPage={page => openPage(page, { folderId: page.folder_id })}
                          onOpenFolder={folder => navigateToFolder(folder.id)}
                        />
                      )}
                    </DiaryTree>
                    {!visibleTreeItems.length && (
                      <p className="diary-empty-state">Nada revelado ainda. Aguarde o mestre.</p>
                    )}
                  </nav>
                ) : (
                  <div className="diary-player-folder-view">
                    <button
                      type="button"
                      className="diary-player-root-link"
                      onClick={() => navigateToFolder(null)}
                    >
                      ‹ Voltar para a raiz
                    </button>
                    <nav className="diary-player-tree" aria-label="Subpastas e páginas desta pasta">
                      <DiaryTree
                        data={visibleTreeItems}
                        ariaLabel="Subpastas e páginas desta pasta"
                        initialOpenState={initialOpenState}
                        onToggle={toggleFolder}
                        disableDrag
                      >
                        {props => (
                          <PlayerDiaryTreeNode
                            {...props}
                            onOpenPage={page => openPage(page, { folderId: page.folder_id })}
                            onOpenFolder={folder => navigateToFolder(folder.id)}
                          />
                        )}
                      </DiaryTree>
                    </nav>
                    {!visibleTreeItems.length ? (
                      <div className="diary-empty-state">Nada revelado ainda. Aguarde o mestre.</div>
                    ) : null}
                  </div>
                )}
              </section>
            </div>

            <div className="diary-player-eye">
              <CosmosEye />
            </div>
            <section className="diary-player-dashboard-card diary-player-recent">
                <h2>Adicionado recentemente</h2>
                {recentPages.length ? (
                  <div className="diary-player-recent-list">
                    {recentPages.map(page => (
                      <button
                        type="button"
                        key={page.id}
                        className="diary-player-recent-item"
                        onClick={() => openPage(page, { folderId: page.folder_id })}
                      >
                        <span className="diary-player-recent-image">
                          {page.images?.[0] ? (
                            <img src={page.images[0].url} alt="" loading="lazy" />
                          ) : (
                            <span aria-hidden="true">✦</span>
                          )}
                        </span>
                        <span className="diary-player-recent-copy">
                          <strong>{page.title}</strong>
                          <small>{new Date(page.published_at).toLocaleDateString()}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p>Nenhuma página foi liberada ainda.</p>
                )}
            </section>

            <section className="diary-player-dashboard-card diary-player-tips">
                <h2>Dicas de uso</h2>
                <p>Expanda as pastas para explorar os arquivos liberados pelo mestre.</p>
                <p>Abra uma página para ler, grifar trechos e registrar suas anotações pessoais.</p>
            </section>
          </section>
        )}
      </main>

      {announcement && (
        <div className="diary-announcement-backdrop" role="presentation">
          <section
            className="diary-announcement"
            role="dialog"
            aria-modal="true"
            aria-labelledby="diary-announcement-title"
          >
            <header>
              <div>
                <span className="diary-announcement-kicker">Nova descoberta</span>
                <h2 id="diary-announcement-title">{announcement.title}</h2>
              </div>
              <button
                type="button"
                className="diary-announcement-close"
                onClick={dismissAnnouncement}
                aria-label="Fechar nova descoberta"
              >
                ×
              </button>
            </header>
            <div className="diary-announcement-content">
              <PageBody page={announcement} onImageClick={openImageLightbox} />
            </div>
            <footer>
              <button type="button" className="btn btn-ghost" onClick={dismissAnnouncement}>
                Fechar
              </button>
              <button type="button" className="btn btn-primary" onClick={openAnnouncementPage}>
                Abrir página para anotar
              </button>
            </footer>
          </section>
        </div>
      )}
      {lightboxImage && (
        <DiaryImageLightbox
          imageUrl={lightboxImage.imageUrl}
          pageTitle={lightboxImage.pageTitle}
          onClose={closeImageLightbox}
        />
      )}
    </div>
  )
}
