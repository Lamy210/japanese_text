import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultWorkspaceState } from '../../src/core/workspace/defaults'
import { createIndexedDbAtomicOperations } from '../../src/storage/db/indexeddb-atomic-operations'
import { requestToPromise, transactionDone } from '../../src/storage/db/idb-utils'
import { openDatabase } from '../../src/storage/db/open-database'
import { STORE_DOCUMENT_SNAPSHOTS } from '../../src/storage/db/schema'
import { createIndexedDbRepositories } from '../../src/storage/repositories/indexeddb'
import { createMemoryStorageContext } from '../../src/storage/repositories/memory'
import type { AtomicOperationsPort } from '../../src/storage/repositories/ports'
import { createWorkspaceService } from '../../src/workspace/workspace-service'

async function rawGet(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<unknown> {
  const tx = db.transaction(storeName, 'readonly')
  const done = transactionDone(tx)
  const value = await requestToPromise(tx.objectStore(storeName).get(key))
  await done
  return value
}

function installIndexedDb(factory: IDBFactory): void {
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    writable: true,
    value: factory
  })
}

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'indexedDB')
  vi.resetModules()
})

describe('canonical config persistence', () => {
  it('does not let normal saveConfig enable Local Library on a private workspace', async () => {
    const factory = new IDBFactory()
    installIndexedDb(factory)
    vi.resetModules()
    const storage = await import('../../src/storage/storage')

    const config = (await storage.loadConfig())!
    expect(config.privacy).toEqual({ autoSave: false, privacyMode: true, ipadicLicenseAccepted: false })
    config.privacy = { autoSave: true, privacyMode: false, ipadicLicenseAccepted: false }
    await storage.saveConfig(config)

    await expect(storage.loadConfig()).resolves.toMatchObject({
      privacy: { autoSave: false, privacyMode: true, ipadicLicenseAccepted: false }
    })
    const context = await storage.getStorageContext()
    const activeId = await context.repositories.selection.getActiveWorkspaceId()
    expect((await context.repositories.workspaces.get(activeId!))?.storageMode).toBe('private-session')
  })

  it('does not let config import change the in-memory compatibility privacy view', async () => {
    const factory = new IDBFactory()
    installIndexedDb(factory)
    vi.resetModules()
    const storage = await import('../../src/storage/storage')
    const { appState } = await import('../../src/state/app-state')
    const actions = await import('../../src/state/actions')

    const current = (await storage.loadConfig())!
    expect(appState.loadConfigFrom(current).ok).toBe(true)
    const imported = structuredClone(current)
    imported.privacy = { autoSave: true, privacyMode: false, ipadicLicenseAccepted: false }
    const file = new File([JSON.stringify(imported)], 'config.json', { type: 'application/json' })

    await actions.importConfigFile(file)

    expect(appState.config.privacy).toEqual({ autoSave: false, privacyMode: true, ipadicLicenseAccepted: false })
  })
})

describe('atomic storage mode operations', () => {
  it('atomically enables Local Library and writes the first body', async () => {
    const db = await openDatabase(new IDBFactory())
    try {
      const repositories = createIndexedDbRepositories(db)
      const atomic = createIndexedDbAtomicOperations(db, () => 600)

      const state = createDefaultWorkspaceState(100)
      await repositories.preferences.save(state.preferences)
      await atomic.createWorkspaceAndActivate(state.workspace, state.profile)
      const document = {
        id: `local-recent-document:${state.workspace.id}`,
        workspaceId: state.workspace.id,
        name: 'draft.md',
        content: 'first body',
        docType: 'markdown' as const,
        sourceKind: 'local' as const,
        createdAt: 500,
        updatedAt: 500
      }

      await atomic.enableLocalLibrary(state.workspace.id, [document], document.id)

      expect((await repositories.workspaces.get(state.workspace.id))?.storageMode).toBe('local-library')
      await expect(repositories.documents.listByWorkspace(state.workspace.id)).resolves.toEqual([
        expect.objectContaining({ content: 'first body' })
      ])
      await expect(repositories.documentSelection.getActiveDocumentId(state.workspace.id)).resolves.toBe(document.id)
    } finally {
      db.close()
    }
  })

  it('atomically makes one Local workspace private and scrubs its bodies/snapshots only', async () => {
    const db = await openDatabase(new IDBFactory())
    try {
      const repositories = createIndexedDbRepositories(db)
      const atomic = createIndexedDbAtomicOperations(db, () => 900)

      const a = createDefaultWorkspaceState(100)
      a.workspace.id = 'workspace-a'
      a.workspace.activeRuleProfileId = 'profile-a'
      a.workspace.storageMode = 'local-library'
      a.profile.id = 'profile-a'
      const b = createDefaultWorkspaceState(200)
      b.workspace.id = 'workspace-b'
      b.workspace.activeRuleProfileId = 'profile-b'
      b.workspace.storageMode = 'local-library'
      b.profile.id = 'profile-b'
      await repositories.preferences.save(a.preferences)
      await atomic.createWorkspaceAndActivate(a.workspace, a.profile)
      await atomic.createWorkspaceAndActivate(b.workspace, b.profile)
      await repositories.documents.save({
        id: 'doc-a', workspaceId: 'workspace-a', name: 'a.md', content: 'A', docType: 'markdown',
        sourceKind: 'local', createdAt: 1, updatedAt: 1
      })
      await repositories.documents.save({
        id: 'doc-b', workspaceId: 'workspace-b', name: 'b.md', content: 'B', docType: 'markdown',
        sourceKind: 'local', createdAt: 1, updatedAt: 1
      })
      await repositories.documentSelection.setActiveDocumentId('workspace-a', 'doc-a')
      await repositories.documentSelection.setActiveDocumentId('workspace-b', 'doc-b')
      const tx = db.transaction(STORE_DOCUMENT_SNAPSHOTS, 'readwrite')
      const done = transactionDone(tx)
      tx.objectStore(STORE_DOCUMENT_SNAPSHOTS).put({
        id: 'snapshot-a', documentId: 'doc-a', revision: 1, content: 'A old', reason: 'manual', createdAt: 1
      })
      tx.objectStore(STORE_DOCUMENT_SNAPSHOTS).put({
        id: 'snapshot-b', documentId: 'doc-b', revision: 1, content: 'B old', reason: 'manual', createdAt: 1
      })
      await done

      await atomic.makeWorkspacePrivate('workspace-a')

      expect((await repositories.workspaces.get('workspace-a'))?.storageMode).toBe('private-session')
      await expect(repositories.documents.listByWorkspace('workspace-a')).resolves.toEqual([])
      await expect(repositories.documentSelection.getActiveDocumentId('workspace-a')).resolves.toBeUndefined()
      await expect(repositories.documents.listByWorkspace('workspace-b')).resolves.toHaveLength(1)
      await expect(repositories.documentSelection.getActiveDocumentId('workspace-b')).resolves.toBe('doc-b')
      expect(await rawGet(db, STORE_DOCUMENT_SNAPSHOTS, 'snapshot-a')).toBeUndefined()
      expect(await rawGet(db, STORE_DOCUMENT_SNAPSHOTS, 'snapshot-b')).toBeDefined()
    } finally {
      db.close()
    }
  })
})

describe('WorkspaceService storage policy', () => {
  it('rejects Local Library on a non-durable memory fallback', async () => {
    const memory = createMemoryStorageContext()
    const state = createDefaultWorkspaceState(100)
    await memory.repositories.preferences.save(state.preferences)
    await memory.atomicOperations.createWorkspaceAndActivate(state.workspace, state.profile)
    const service = createWorkspaceService({
      repositories: memory.repositories,
      atomic: memory.atomicOperations,
      durableBackend: false
    })
    const document = {
      id: 'doc',
      workspaceId: state.workspace.id,
      name: 'draft.md',
      content: 'current body',
      docType: 'markdown' as const,
      sourceKind: 'local' as const,
      createdAt: 500,
      updatedAt: 500
    }

    await expect(service.enableLocalLibrary(state.workspace.id, [document], document.id)).rejects.toThrow(
      'Local Library requires durable browser storage'
    )
    expect((await memory.repositories.workspaces.get(state.workspace.id))?.storageMode).toBe('private-session')
    await expect(memory.repositories.documents.listByWorkspace(state.workspace.id)).resolves.toEqual([])
  })

  it('does not partially mutate Local state when the atomic private transition fails', async () => {
    const memory = createMemoryStorageContext()
    const state = createDefaultWorkspaceState(100)
    await memory.repositories.preferences.save(state.preferences)
    await memory.atomicOperations.createWorkspaceAndActivate(state.workspace, state.profile)
    const document = {
      id: 'doc',
      workspaceId: state.workspace.id,
      name: 'draft.md',
      content: 'persisted',
      docType: 'markdown' as const,
      sourceKind: 'local' as const,
      createdAt: 1,
      updatedAt: 1
    }
    await memory.atomicOperations.enableLocalLibrary(state.workspace.id, [document], document.id)
    const failingAtomic: AtomicOperationsPort = {
      ...memory.atomicOperations,
      async makeWorkspacePrivate() {
        throw new Error('forced transition failure')
      }
    }
    const service = createWorkspaceService({
      repositories: memory.repositories,
      atomic: failingAtomic,
      durableBackend: true
    })

    await expect(service.makePrivate(state.workspace.id)).rejects.toThrow('forced transition failure')
    expect((await memory.repositories.workspaces.get(state.workspace.id))?.storageMode).toBe('local-library')
    await expect(memory.repositories.documents.listByWorkspace(state.workspace.id)).resolves.toEqual([
      expect.objectContaining({ id: 'doc', content: 'persisted' })
    ])
    await expect(memory.repositories.documentSelection.getActiveDocumentId(state.workspace.id)).resolves.toBe('doc')
  })
})
