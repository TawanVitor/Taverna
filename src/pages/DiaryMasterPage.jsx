import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/Toast'
import { filenameForStorage } from '../lib/diary'
import DiaryTree, { DiaryTreeIcon } from '../components/DiaryTree'
import { buildDiaryTreeItems, moveDiaryTreeItems } from '../lib/diaryTree'
import { getNavigationState, pushNavigationState } from '../lib/navigation'

const RichTextEditor = lazy(() => import('../components/RichTextEditor'))
const ROOT_FOLDER = 'diary-root'

function CreateItemPanel({ type, name, onNameChange, onTypeChange, onCancel, onSubmit, saving }) {
  if (!type) {
    return (
      <div className="diary-explorer-create-menu">
        <button type="button" onClick={() => onTypeChange('page')}>＋ Novo arquivo de texto</button>
        <button type="button" onClick={() => onTypeChange('folder')}>＋ Nova subpasta</button>
      </div>
    )
  }

  const isFolder = type === 'folder'
  return (
    <form className="diary-explorer-create-form" onSubmit={onSubmit}>
      <input
        autoFocus
        type="text"
        value={name}
        maxLength={isFolder ? 120 : 180}
        placeholder={isFolder ? 'Nome da pasta' : 'Nome do arquivo'}
        aria-label={isFolder ? 'Nome da pasta' : 'Nome do arquivo'}
        onChange={event => onNameChange(event.target.value)}
        required
      />
      <div>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancelar</button>
        <button type="submit" className="btn btn-primary" disabled={saving || !name.trim()}>
          {saving ? 'Criando...' : 'Criar'}
        </button>
      </div>
    </form>
  )
}

function MasterDiaryTreeNode({
  node,
  style,
  dragHandle,
  onOpenPage,
  onOpenCreate,
  onDeleteFolder,
  disabled,
}) {
  const item = node.data
  const stop = event => event.stopPropagation()

  return (
    <div
      style={style}
      className={`diary-arborist-row${node.isSelected ? ' selected' : ''}`}
    >
      <span ref={dragHandle} className="diary-arborist-drag-handle" aria-hidden="true">⠿</span>
      {item.kind === 'folder' ? (
        <>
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
          <div className="diary-arborist-actions">
            <button
              type="button"
              disabled={disabled}
              aria-label={`Criar dentro de ${item.name}`}
              title="Novo arquivo ou subpasta"
              onClick={event => {
                stop(event)
                node.open()
                onOpenCreate(item.id)
              }}
            >
              +
            </button>
            <button
              type="button"
              disabled={disabled}
              aria-label={`Excluir pasta ${item.name}`}
              title="Excluir pasta"
              onClick={event => {
                stop(event)
                onDeleteFolder(item.source)
              }}
            >
              ⋯
            </button>
          </div>
        </>
      ) : (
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
          <small className={`diary-status-pill${item.source.published ? ' published' : ''}`}>
            {item.source.published ? 'Liberada' : 'Rascunho'}
          </small>
        </button>
      )}
    </div>
  )
}

export default function DiaryMasterPage({ diary }) {
  const { toast } = useToast()
  const [folders, setFolders] = useState([])
  const [pages, setPages] = useState([])
  const [loading, setLoading] = useState(true)
  const [currentPage, setCurrentPage] = useState(null)
  const [title, setTitle] = useState('')
  const [folderId, setFolderId] = useState('')
  const [dirty, setDirty] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [editorReady, setEditorReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [expandedFolders, setExpandedFolders] = useState(() => new Set())
  const [movingItems, setMovingItems] = useState(false)
  const [creationParent, setCreationParent] = useState(null)
  const [creationType, setCreationType] = useState('')
  const [newItemName, setNewItemName] = useState('')
  const [creatingItem, setCreatingItem] = useState(false)
  const [imageUrls, setImageUrls] = useState([])
  const [uploading, setUploading] = useState(false)
  const [removingImage, setRemovingImage] = useState(null)
  const [coverImagePath, setCoverImagePath] = useState(diary.cover_image_path || '')
  const [coverImageUrl, setCoverImageUrl] = useState(null)
  const [uploadingCover, setUploadingCover] = useState(false)
  const fileInputRef = useRef(null)
  const coverInputRef = useRef(null)
  const editorRef = useRef(null)
  const imageRequestRef = useRef(0)
  const currentPageRef = useRef(currentPage)
  const dirtyRef = useRef(dirty)
  const pagesRef = useRef(pages)
  currentPageRef.current = currentPage
  dirtyRef.current = dirty
  pagesRef.current = pages
  const treeItems = useMemo(() => buildDiaryTreeItems(folders, pages), [folders, pages])
  const initialOpenState = useMemo(
    () => Object.fromEntries(folders.map(folder => [folder.id, expandedFolders.has(folder.id)])),
    [folders, expandedFolders],
  )

  useEffect(() => {
    loadContent()
    const channel = supabase
      .channel(`diary-master-${diary.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'diary_pages',
        filter: `diary_id=eq.${diary.id}`,
      }, payload => {
        if (payload.eventType === 'DELETE') {
          setPages(previous => previous.filter(page => page.id !== payload.old.id))
          setCurrentPage(previous => previous?.id === payload.old.id ? null : previous)
          return
        }
        setPages(previous => {
          const exists = previous.some(page => page.id === payload.new.id)
          return exists
            ? previous.map(page => page.id === payload.new.id ? payload.new : page)
            : [...previous, payload.new]
        })
      })
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [diary.id])

  useEffect(() => {
    let active = true
    async function loadCover() {
      if (!coverImagePath) {
        setCoverImageUrl(null)
        return
      }
      const { data, error } = await supabase.storage
        .from('campaign-diary-images')
        .createSignedUrl(coverImagePath, 3600)
      if (!active) return
      if (error) {
        toast(`Erro ao carregar a capa do diário: ${error.message}`, 'error')
        setCoverImageUrl(null)
        return
      }
      setCoverImageUrl(data.signedUrl)
    }
    loadCover()
    return () => { active = false }
  }, [coverImagePath, toast])

  async function loadContent() {
    setLoading(true)
    const [folderResult, pageResult] = await Promise.all([
      supabase.from('diary_folders').select('*').eq('diary_id', diary.id)
        .order('sort_order').order('created_at').order('name'),
      supabase.from('diary_pages').select('*').eq('diary_id', diary.id)
        .order('sort_order').order('updated_at', { ascending: false }),
    ])
    if (folderResult.error || pageResult.error) {
      toast(`Erro ao carregar o diário: ${folderResult.error?.message || pageResult.error?.message}`, 'error')
    } else {
      setFolders(folderResult.data || [])
      setPages(pageResult.data || [])
      setExpandedFolders(new Set((folderResult.data || []).map(folder => folder.id)))
    }
    setLoading(false)
  }

  async function createFolder(parentId, name) {
    const { data, error } = await supabase.rpc('create_diary_folder', {
      p_diary_id: diary.id,
      p_parent_id: parentId,
      p_name: name,
    })
    if (error) {
      toast(`Erro ao criar pasta: ${error.message}`, 'error')
      return false
    }
    setFolders(previous => [...previous, data])
    setExpandedFolders(previous => new Set([...previous, parentId, data.id]))
    toast('Pasta criada.')
    return true
  }

  async function deleteFolder(folder) {
    if (!window.confirm(`Excluir a pasta "${folder.name}"? As páginas serão movidas para a raiz.`)) return
    const { error } = await supabase.from('diary_folders').delete().eq('id', folder.id)
    if (error) {
      toast(`Erro ao excluir pasta: ${error.message}`, 'error')
      return
    }
    setFolders(previous => previous
      .filter(item => item.id !== folder.id)
      .map(item => item.parent_id === folder.id ? { ...item, parent_id: null } : item))
    setPages(previous => previous.map(page => page.folder_id === folder.id ? { ...page, folder_id: null } : page))
    setCurrentPage(previous => previous?.folder_id === folder.id ? { ...previous, folder_id: null } : previous)
    setExpandedFolders(previous => {
      const next = new Set(previous)
      next.delete(folder.id)
      return next
    })
    toast('Pasta excluída.')
  }

  async function createPage(parentId, pageTitle) {
    const { data, error } = await supabase.rpc('create_diary_page', {
      p_diary_id: diary.id,
      p_folder_id: parentId,
      p_title: pageTitle,
    })
    if (error) {
      toast(`Erro ao criar página: ${error.message}`, 'error')
      return false
    }
    setPages(previous => [data, ...previous])
    openPage(data)
    return true
  }

  function openCreateMenu(parentId) {
    setCreationParent(parentId === null ? ROOT_FOLDER : parentId)
    setCreationType('')
    setNewItemName('')
    if (parentId !== null) {
      setExpandedFolders(previous => new Set([...previous, parentId]))
    }
  }

  function cancelCreate() {
    setCreationParent(null)
    setCreationType('')
    setNewItemName('')
  }

  function toggleFolder(folderId) {
    setExpandedFolders(previous => {
      const next = new Set(previous)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }

  async function moveTreeItems({ dragIds, parentId, index }) {
    const result = moveDiaryTreeItems(treeItems, dragIds, parentId, index)
    if (!result || !result.updates.length) return

    const updatesById = new Map(result.updates.map(item => [item.id, item]))
    setFolders(previous => previous.map(folder => {
      const update = updatesById.get(folder.id)
      return update
        ? { ...folder, parent_id: update.parentId, sort_order: update.sortOrder }
        : folder
    }))
    setPages(previous => previous.map(page => {
      const update = updatesById.get(page.id)
      return update
        ? { ...page, folder_id: update.parentId, sort_order: update.sortOrder }
        : page
    }))

    setMovingItems(true)
    const responses = await Promise.all(result.updates.map(update => (
      update.kind === 'folder'
        ? supabase.from('diary_folders')
          .update({ parent_id: update.parentId, sort_order: update.sortOrder })
          .eq('id', update.id)
        : supabase.from('diary_pages')
          .update({ folder_id: update.parentId, sort_order: update.sortOrder })
          .eq('id', update.id)
    )))
    setMovingItems(false)
    const error = responses.find(response => response.error)?.error
    if (error) {
      toast(`Erro ao reorganizar o diário: ${error.message}`, 'error')
      await loadContent()
    }
  }

  async function submitCreate(event) {
    event.preventDefault()
    if (!creationType || !newItemName.trim() || creatingItem) return
    const parentId = creationParent === ROOT_FOLDER ? null : creationParent
    setCreatingItem(true)
    const created = creationType === 'folder'
      ? await createFolder(parentId, newItemName.trim())
      : await createPage(parentId, newItemName.trim())
    setCreatingItem(false)
    if (created) cancelCreate()
  }

  function openPage(page, addHistory = true) {
    if (addHistory && !currentPageRef.current) {
      pushNavigationState({
        diaryMaster: { screen: 'edit', pageId: page.id },
      })
    }
    imageRequestRef.current += 1
    currentPageRef.current = page
    setCurrentPage(page)
    setTitle(page.title)
    setFolderId(page.folder_id || '')
    setEditorReady(false)
    setDirty(false)
    setImageUrls([])
    if (page.image_paths?.length) loadImageUrls(page.image_paths)
  }

  async function loadImageUrls(paths) {
    const requestId = ++imageRequestRef.current
    const results = await Promise.all(paths.map(async path => {
      const { data, error } = await supabase.storage
        .from('campaign-diary-images')
        .createSignedUrl(path, 3600)
      if (error) {
        toast(`Erro ao carregar imagem: ${error.message}`, 'error')
        return null
      }
      return { path, url: data.signedUrl }
    }))
    if (requestId === imageRequestRef.current) setImageUrls(results.filter(Boolean))
  }

  async function saveDiaryCover(path) {
    const nextPath = path || null
    if (nextPath === (coverImagePath || null)) return true
    const previousPath = coverImagePath
    const { error } = await supabase
      .from('campaign_diaries')
      .update({ cover_image_path: nextPath })
      .eq('id', diary.id)
    if (error) {
      toast(`Erro ao atualizar a capa do diário: ${error.message}`, 'error')
      return false
    }

    setCoverImagePath(nextPath || '')
    if (previousPath?.includes('/covers/')) {
      const { error: removeError } = await supabase.storage
        .from('campaign-diary-images')
        .remove([previousPath])
      if (removeError) toast(`A capa foi alterada, mas a imagem anterior não pôde ser removida: ${removeError.message}`, 'error')
    }
    toast(nextPath ? 'Capa do diário atualizada.' : 'Capa do diário removida.')
    return true
  }

  async function uploadDiaryCover(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
      toast('Escolha uma imagem PNG, JPG, WEBP ou GIF de até 10 MB.', 'error')
      return
    }

    setUploadingCover(true)
    const path = `${diary.id}/covers/${filenameForStorage(file)}`
    const { error } = await supabase.storage
      .from('campaign-diary-images')
      .upload(path, file, { contentType: file.type, upsert: false })
    if (error) {
      setUploadingCover(false)
      toast(`Erro ao enviar a capa: ${error.message}`, 'error')
      return
    }

    const saved = await saveDiaryCover(path)
    if (!saved) {
      const { error: cleanupError } = await supabase.storage
        .from('campaign-diary-images')
        .remove([path])
      if (cleanupError) toast(`Não foi possível remover a imagem enviada: ${cleanupError.message}`, 'error')
    }
    setUploadingCover(false)
  }

  async function savePage() {
    if (!currentPage || !title.trim()) {
      toast('Informe um título para a página.', 'error')
      return false
    }
    if (!editorReady || !editorRef.current) {
      toast('O editor ainda está carregando. Tente novamente.', 'error')
      return false
    }
    const editorContent = editorRef.current.getContent()
    setSaving(true)
    const { data, error } = await supabase
      .from('diary_pages')
      .update({
        title: title.trim(),
        folder_id: folderId || null,
        content_blocks: editorContent.contentBlocks,
        content_html: editorContent.contentHtml,
      })
      .eq('id', currentPage.id)
      .select()
      .single()
    setSaving(false)
    if (error) {
      toast(`Erro ao salvar página: ${error.message}`, 'error')
      return false
    }
    setCurrentPage(data)
    setPages(previous => previous.map(page => page.id === data.id ? data : page))
    setDirty(false)
    toast('Página salva.')
    return true
  }

  async function togglePublished() {
    if (!currentPage) return
    if (dirty && !(await savePage())) return
    setPublishing(true)
    const { data, error } = await supabase
      .from('diary_pages')
      .update({ published: !currentPage.published })
      .eq('id', currentPage.id)
      .select()
      .single()
    setPublishing(false)
    if (error) {
      toast(`Erro ao alterar publicação: ${error.message}`, 'error')
      return
    }
    setCurrentPage(data)
    setPages(previous => previous.map(page => page.id === data.id ? data : page))
    toast(data.published ? 'Informação liberada aos jogadores.' : 'Informação ocultada dos jogadores.')
  }

  async function uploadImages(event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!currentPage || !files.length) return
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    const invalid = files.find(file => !allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024)
    if (invalid) {
      toast(`"${invalid.name}" não é uma imagem permitida ou excede 10 MB.`, 'error')
      return
    }

    setUploading(true)
    const uploaded = []
    for (const file of files) {
      const path = `${diary.id}/${currentPage.id}/${filenameForStorage(file)}`
      const { error } = await supabase.storage
        .from('campaign-diary-images')
        .upload(path, file, { contentType: file.type, upsert: false })
      if (error) {
        toast(`Erro ao enviar "${file.name}": ${error.message}`, 'error')
        break
      }
      uploaded.push(path)
    }

    if (uploaded.length) {
      const imagePaths = [...(currentPage.image_paths || []), ...uploaded]
      const { data, error } = await supabase
        .from('diary_pages')
        .update({ image_paths: imagePaths })
        .eq('id', currentPage.id)
        .select()
        .single()
      if (error) {
        await supabase.storage.from('campaign-diary-images').remove(uploaded)
        toast(`Erro ao associar as imagens à página: ${error.message}`, 'error')
      } else {
        setCurrentPage(data)
        setPages(previous => previous.map(page => page.id === data.id ? data : page))
        await loadImageUrls(imagePaths)
        toast('Imagem(ns) adicionada(s).')
      }
    }
    setUploading(false)
  }

  async function removeImage(path) {
    if (!currentPage || removingImage) return
    setRemovingImage(path)
    const imagePaths = currentPage.image_paths.filter(item => item !== path)
    const { data, error } = await supabase
      .from('diary_pages')
      .update({ image_paths: imagePaths })
      .eq('id', currentPage.id)
      .select()
      .single()
    if (error) {
      setRemovingImage(null)
      toast(`Erro ao remover imagem: ${error.message}`, 'error')
      return
    }
    setCurrentPage(data)
    setPages(previous => previous.map(page => page.id === data.id ? data : page))
    imageRequestRef.current += 1
    setImageUrls(previous => previous.filter(item => item.path !== path))
    const { error: storageError } = await supabase.storage.from('campaign-diary-images').remove([path])
    setRemovingImage(null)
    if (storageError) {
      toast(`Imagem removida da página, mas não do armazenamento: ${storageError.message}`, 'error')
      return
    }
    toast('Imagem removida.')
  }

  async function deletePage() {
    if (!currentPage || !window.confirm(`Excluir permanentemente "${currentPage.title}"?`)) return
    const paths = currentPage.image_paths || []
    if (paths.length) {
      const { error: storageError } = await supabase.storage.from('campaign-diary-images').remove(paths)
      if (storageError) {
        toast(`Erro ao remover imagens: ${storageError.message}`, 'error')
        return
      }
    }
    const { error } = await supabase.from('diary_pages').delete().eq('id', currentPage.id)
    if (error) {
      toast(`Erro ao excluir página: ${error.message}`, 'error')
      return
    }
    setPages(previous => previous.filter(page => page.id !== currentPage.id))
    currentPageRef.current = null
    dirtyRef.current = false
    setCurrentPage(null)
    setDirty(false)
    setEditorReady(false)
    if (getNavigationState()?.diaryMaster?.screen === 'edit') window.history.back()
    toast('Página excluída.')
  }

  function leaveCurrentPage() {
    imageRequestRef.current += 1
    currentPageRef.current = null
    dirtyRef.current = false
    setCurrentPage(null)
    setDirty(false)
    setEditorReady(false)
    setConfirmDiscard(false)
  }

  function discardChangesAndGoBack() {
    leaveCurrentPage()
    window.history.back()
  }

  useEffect(() => {
    function handlePopState(event) {
      const navigation = getNavigationState(event.state)
      if (navigation?.app?.page !== 'diary-master') return

      const destination = navigation.diaryMaster || { screen: 'library' }
      if (destination.screen === 'edit' && !currentPageRef.current) {
        const page = pagesRef.current.find(item => item.id === destination.pageId)
        if (page) openPage(page, false)
        return
      }

      if (destination.screen === 'library' && currentPageRef.current) {
        if (dirtyRef.current) {
          setConfirmDiscard(true)
          window.history.forward()
        } else {
          leaveCurrentPage()
        }
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const coverImageChoices = pages.flatMap(page => (page.image_paths || []).map((path, index) => ({
    path,
    label: `${page.title} — imagem ${index + 1}`,
  })))

  return (
    <div className="app-shell diary-shell">
      <nav className="topnav">
        <span className="topnav-title">{currentPage ? 'Editando página' : diary.name}</span>
        {currentPage && (
          <span className="diary-invite-code" title="Código para entrar no diário">{diary.invite_code}</span>
        )}
      </nav>

      <main className="page diary-master-page">
        {currentPage ? (
          <section className="card diary-edit-card">
            <div className="diary-page-edit-header">
              <div>
                <h1>Editar conteúdo</h1>
                <p>{currentPage.published ? 'Publicado para os jogadores' : 'Rascunho visível apenas para você'}</p>
              </div>
              <button
                type="button"
                className={`btn ${currentPage.published ? 'btn-ghost' : 'btn-primary'}`}
                onClick={togglePublished}
                disabled={publishing || saving || uploading}
              >
                {publishing ? '...' : currentPage.published ? 'Ocultar' : 'Liberar aos jogadores'}
              </button>
            </div>

            <label htmlFor="diary-page-title">Título da página</label>
            <input
              id="diary-page-title"
              type="text"
              value={title}
              maxLength={180}
              onChange={event => {
                setTitle(event.target.value)
                setDirty(true)
              }}
            />

            <label htmlFor="diary-page-folder">Pasta</label>
            <select
              id="diary-page-folder"
              value={folderId}
              onChange={event => {
                setFolderId(event.target.value)
                setDirty(true)
              }}
            >
              <option value="">Raiz do diário</option>
              {folders.map(folder => (
                <option key={folder.id} value={folder.id}>{folder.name}</option>
              ))}
            </select>

            <label>Texto</label>
            <Suspense fallback={<p className="diary-editor-message">Carregando editor...</p>}>
              <RichTextEditor
                key={currentPage.id}
                ref={editorRef}
                valueHtml={currentPage.content_html || ''}
                valueBlocks={currentPage.content_blocks}
                onReady={setEditorReady}
                onLoadError={error => toast(`Erro ao carregar o editor: ${error.message}`, 'error')}
                onChange={() => {
                  setDirty(true)
                }}
              />
            </Suspense>

            <div className="diary-image-section">
              <div className="diary-image-heading">
                <div>
                  <h2>Imagens</h2>
                  <p>Somente imagens PNG, JPG, WEBP ou GIF de até 10 MB.</p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Enviando...' : '+ Adicionar imagens'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  hidden
                  onChange={uploadImages}
                />
              </div>
              {!!imageUrls.length && (
                <div className="diary-image-grid">
                  {imageUrls.map(image => (
                    <figure key={image.path}>
                      <img src={image.url} alt="" />
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => removeImage(image.path)}
                        disabled={!!removingImage}
                      >
                        {removingImage === image.path ? 'Removendo...' : 'Remover'}
                      </button>
                    </figure>
                  ))}
                </div>
              )}
            </div>

            <div className="diary-editor-actions">
              <button type="button" className="btn btn-danger" onClick={deletePage}>Excluir página</button>
              <button type="button" className="btn btn-primary" onClick={savePage} disabled={!dirty || saving || !editorReady}>
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="card diary-code-card">
              <strong className="diary-code-card-code" title="Código da sala">
                {diary.invite_code}
              </strong>
              <div className="diary-code-card-copy">
                <h1>{diary.name}</h1>
                <p>{diary.description || 'Diário de campanha'}</p>
              </div>
            </section>

            <section className="card diary-cover-settings">
              <div className="diary-cover-settings-preview">
                {coverImageUrl ? (
                  <img src={coverImageUrl} alt="Capa atual do diário" />
                ) : (
                  <span aria-hidden="true">✦</span>
                )}
              </div>
              <div className="diary-cover-settings-content">
                <h2>Capa do diário</h2>
                <p>Escolha uma imagem já enviada ou envie uma capa exclusiva.</p>
                <select
                  aria-label="Escolher imagem de capa"
                  value={coverImagePath}
                  onChange={event => saveDiaryCover(event.target.value)}
                  disabled={uploadingCover}
                >
                  <option value="">Sem imagem de capa</option>
                  {coverImagePath && !coverImageChoices.some(image => image.path === coverImagePath) && (
                    <option value={coverImagePath}>Capa enviada</option>
                  )}
                  {coverImageChoices.map(image => (
                    <option key={image.path} value={image.path}>{image.label}</option>
                  ))}
                </select>
                <div className="diary-cover-settings-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => coverInputRef.current?.click()}
                    disabled={uploadingCover}
                  >
                    {uploadingCover ? 'Enviando...' : 'Enviar nova capa'}
                  </button>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    hidden
                    onChange={uploadDiaryCover}
                  />
                </div>
              </div>
            </section>

            <section className="card diary-explorer">
              {loading ? (
                <div className="diary-empty-state">Carregando diário...</div>
              ) : (
                <>
                  <div className="diary-explorer-row diary-explorer-root">
                    <div className="diary-explorer-root-label">
                      <strong>Raiz do diário</strong>
                    </div>
                    <button
                      type="button"
                      className="diary-explorer-add"
                      aria-label="Criar arquivo ou pasta na raiz"
                      title="Novo arquivo ou pasta"
                      onClick={() => openCreateMenu(null)}
                      disabled={creationParent !== null || movingItems}
                    >
                      +
                    </button>
                  </div>
                  {creationParent !== null && (
                    <div className="diary-explorer-create-placement">
                      <p>
                        Criando dentro de {creationParent === ROOT_FOLDER
                          ? 'Raiz do diário'
                          : folders.find(folder => folder.id === creationParent)?.name}
                      </p>
                      <CreateItemPanel
                        type={creationType}
                        name={newItemName}
                        onNameChange={setNewItemName}
                        onTypeChange={setCreationType}
                        onCancel={cancelCreate}
                        onSubmit={submitCreate}
                        saving={creatingItem}
                      />
                    </div>
                  )}
                  {treeItems.length ? (
                    <DiaryTree
                      data={treeItems}
                      ariaLabel="Arquivos e pastas do diário"
                      initialOpenState={initialOpenState}
                      onToggle={toggleFolder}
                      onMove={moveTreeItems}
                      disableDrag={creationParent !== null || movingItems}
                      disableDrop={({ parentNode, dragNodes }) => !parentNode.isRoot && (
                        parentNode.data.kind !== 'folder'
                        || dragNodes.some(node => node.id === parentNode.id || node.isAncestorOf(parentNode))
                      )}
                    >
                      {props => (
                        <MasterDiaryTreeNode
                          {...props}
                          onOpenPage={openPage}
                          onOpenCreate={openCreateMenu}
                          onDeleteFolder={deleteFolder}
                          disabled={movingItems || creationParent !== null}
                        />
                      )}
                    </DiaryTree>
                  ) : !creationParent ? (
                    <p className="diary-explorer-empty">Use o + na raiz para criar um arquivo ou uma subpasta.</p>
                  ) : null}
                </>
              )}
            </section>
          </>
        )}
      </main>
      {confirmDiscard && (
        <div
          className="diary-discard-backdrop"
          onClick={event => {
            if (event.target === event.currentTarget) setConfirmDiscard(false)
          }}
        >
          <section
            className="diary-discard-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="diary-discard-title"
            aria-describedby="diary-discard-description"
          >
            <h2 id="diary-discard-title">Descartar alterações?</h2>
            <p id="diary-discard-description">Há alterações que ainda não foram salvas.</p>
            <div className="diary-discard-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDiscard(false)}>
                Continuar editando
              </button>
              <button type="button" className="btn btn-danger" onClick={discardChangesAndGoBack}>
                Descartar e voltar
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
