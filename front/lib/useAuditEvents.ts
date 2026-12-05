import { useState } from 'react'
import type { z } from 'zod'
import { useQuery } from '@mado/design-system/react'
import type { AuditEvent, AuditEventPage } from '../../api/shared/schemas/audit'
import { api } from './api/client'
import type { AuditQuery } from './auditFilters'
import { translate } from '../i18n/translate'

export type AuditEventRow = z.infer<typeof AuditEvent>
type AuditPage = z.infer<typeof AuditEventPage>

/** 「さらに表示」で足したページ。どの最初のページの続きかを持ち、最初のページを読み直したら使わない。 */
interface LoadedMore {
  firstPage: AuditPage
  events: AuditEventRow[]
  nextCursor: string | null
  error: string | null
}

function failureMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : translate('adminPage.couldNotLoadAuditLogs')
}

/**
 * 絞り込みに合う監査ログを新しい順に読み、続きを cursor で足す。
 * 絞り込みを変えたときと「更新」では最初のページから読み直し、足したページは捨てる。
 */
export function useAuditEvents(query: AuditQuery) {
  const firstPage = useQuery({ key: `audit-events:${JSON.stringify(query)}`, load: () => api.auditEvents({ query }) })
  const [loadedMore, setLoadedMore] = useState<LoadedMore | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const more = firstPage.value && loadedMore?.firstPage === firstPage.value ? loadedMore : null
  const events = [...(firstPage.value?.events ?? []), ...(more?.events ?? [])]
  const nextCursor = more ? more.nextCursor : firstPage.value?.nextCursor ?? null

  const loadMore = async () => {
    const base = firstPage.value
    if (!base || !nextCursor || loadingMore) return
    setLoadingMore(true)
    try {
      const page = await api.auditEvents({ query, cursor: nextCursor })
      setLoadedMore({ firstPage: base, events: [...(more?.events ?? []), ...page.events], nextCursor: page.nextCursor, error: null })
    } catch (cause) {
      setLoadedMore({ firstPage: base, events: more?.events ?? [], nextCursor, error: failureMessage(cause) })
    } finally {
      setLoadingMore(false)
    }
  }

  return {
    events,
    nextCursor,
    loading: firstPage.loading,
    loadingMore,
    error: firstPage.error ? failureMessage(firstPage.error) : more?.error ?? null,
    reload: firstPage.reload,
    loadMore,
  }
}
