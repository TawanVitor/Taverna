import { adjustMoveIndex } from 'react-arborist'

const END_OF_LIST = 2147483647

function compareTreeItems(left, right) {
  const sortDifference = (left.source.sort_order ?? END_OF_LIST) - (right.source.sort_order ?? END_OF_LIST)
  if (sortDifference) return sortDifference
  const createdDifference = new Date(left.source.created_at || 0) - new Date(right.source.created_at || 0)
  if (createdDifference) return createdDifference
  if (left.kind !== right.kind) return left.kind === 'folder' ? -1 : 1
  return left.name.localeCompare(right.name)
}

export function buildDiaryTreeItems(folders, pages) {
  const foldersByParent = new Map()
  const pagesByFolder = new Map()
  for (const folder of folders) {
    const parentKey = folder.parent_id || ''
    const siblings = foldersByParent.get(parentKey) || []
    siblings.push(folder)
    foldersByParent.set(parentKey, siblings)
  }
  for (const page of pages) {
    const parentKey = page.folder_id || ''
    const siblings = pagesByFolder.get(parentKey) || []
    siblings.push(page)
    pagesByFolder.set(parentKey, siblings)
  }

  function buildChildren(parentId) {
    const parentKey = parentId || ''
    const childFolders = (foldersByParent.get(parentKey) || []).map(folder => ({
      id: folder.id,
      name: folder.name,
      kind: 'folder',
      source: folder,
      children: buildChildren(folder.id),
    }))
    const childPages = (pagesByFolder.get(parentKey) || []).map(page => ({
      id: page.id,
      name: page.title,
      kind: 'page',
      source: page,
    }))
    return [...childFolders, ...childPages].sort(compareTreeItems)
  }

  return buildChildren(null)
}

function cloneTreeItems(items) {
  return items.map(item => ({
    ...item,
    ...(Array.isArray(item.children) ? { children: cloneTreeItems(item.children) } : {}),
  }))
}

function findTreeItem(items, id) {
  for (const item of items) {
    if (item.id === id) return item
    const found = item.children && findTreeItem(item.children, id)
    if (found) return found
  }
  return null
}

function containsTreeItem(item, id) {
  return item.id === id || (item.children || []).some(child => containsTreeItem(child, id))
}

export function getDiaryTreeChildren(items, parentId) {
  if (parentId === null) return items
  const parent = findTreeItem(items, parentId)
  return parent?.kind === 'folder' ? parent.children || [] : []
}

function findParentId(items, targetId, parentId = null) {
  for (const item of items) {
    if (item.id === targetId) return { parentId }
    const found = item.children && findParentId(item.children, targetId, item.id)
    if (found) return found
  }
  return null
}

function childrenForParent(items, parentId) {
  if (parentId === null) return items
  const parent = findTreeItem(items, parentId)
  return parent?.kind === 'folder' ? parent.children : null
}

export function moveDiaryTreeItems(items, dragIds, parentId, index) {
  const treeItems = cloneTreeItems(items)
  const destinationBeforeMove = childrenForParent(treeItems, parentId)
  if (!destinationBeforeMove || !dragIds.length) return null

  const foundParents = dragIds.map(id => findParentId(treeItems, id))
  if (foundParents.some(parent => !parent)) return null
  const sourceParentIds = new Set(foundParents.map(parent => parent.parentId))
  const siblingsBeforeMove = destinationBeforeMove.map(item => item.id)
  const destinationIndex = adjustMoveIndex({ index, dragIds, siblingIds: siblingsBeforeMove })
  const draggedItems = dragIds.map(id => findTreeItem(treeItems, id))
  if (draggedItems.some(item => !item)) return null
  if (parentId !== null && draggedItems.some(item => containsTreeItem(item, parentId))) return null

  const draggedIdSet = new Set(dragIds)
  function removeDragged(itemsToSearch) {
    return itemsToSearch.filter(item => {
      if (draggedIdSet.has(item.id)) return false
      if (Array.isArray(item.children)) item.children = removeDragged(item.children)
      return true
    })
  }

  const withoutDragged = removeDragged(treeItems)
  const destinationAfterMove = childrenForParent(withoutDragged, parentId)
  if (!destinationAfterMove) return null
  destinationAfterMove.splice(destinationIndex, 0, ...draggedItems)

  const parentIds = new Set([...sourceParentIds, parentId])
  const updates = []
  for (const affectedParentId of parentIds) {
    const children = childrenForParent(withoutDragged, affectedParentId)
    if (!children) return null
    children.forEach((item, sortOrder) => {
      updates.push({
        id: item.id,
        kind: item.kind,
        parentId: affectedParentId,
        sortOrder,
      })
    })
  }

  return { treeItems: withoutDragged, updates }
}
