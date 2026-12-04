import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, History, Pencil, Plus } from 'lucide-react'
import { ErrorNotice } from '@mado/design-system/react'
import { api } from '../lib/api/client'
import type { z } from 'zod'
import { Readme } from '../lib/api/types'
import { encPath } from '../lib/route'
import { fmtDateTime } from '../lib/format'
import { CacheBanner } from './storage/CacheBanner'
import { MarkdownView } from './MarkdownView'
import { useCapabilities } from '../lib/useCapabilities'
import { useHasPermission } from '../lib/useHasPermission'
import { canRetryReadmeLoad, isReadmeLocationUnavailable } from './readmeLoadFailure'
import { createRevalidationReceiver } from '../lib/revalidationReceiver'
import { loadFailedMessage } from '../i18n/loadFailedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

// 履歴ビューワは「ボタンを押した後にだけ」マウントされる。
// React.lazy() で別チャンクに分け、初回ロード時の JS / CSS 量を絞る。
const ReadmeHistoryModal = lazy(() =>
  import('./ReadmeHistoryModal').then(m => ({ default: m.ReadmeHistoryModal })),
)

type ReadmeData = z.infer<typeof Readme>

// 取得の状態。期限切れのキャッシュを出しながら裏で取り直す (stale-while-revalidate) ので、
// デザインシステムの useQuery ではなく自分で持つ。
type ReadmeState =
  | { status: 'loading' }
  | { status: 'loaded'; value: ReadmeData }
  | { status: 'failed'; error: unknown }

const LOADING: ReadmeState = { status: 'loading' }

interface Props {
  connectionId: string
  bucket: string
  prefix: string
  /** この場所にオブジェクトが 1 つも無いか (一覧の 1 ページ目が空)。分からない間は undefined。
   *  S3 では空のディレクトリとパスの誤りを区別できないので、バケットの直下以外で 0 件なら
   *  README を作る導線を出さない (打ち間違えた URL に README を作らないため)。 */
  directoryIsEmpty?: boolean
}

export function ReadmeView({ connectionId, bucket, prefix, directoryIsEmpty }: Props) {
  useLocale()
  const caps = useCapabilities(connectionId)
  // 作成・編集・履歴からの書き戻しは、接続で編集を許していて、かつユーザーが readmes:write を持つとき
  // (どちらも API が確かめる)。
  const canWriteReadme = useHasPermission('readmes:write')
  const canEdit = caps.readmeWrite && canWriteReadme
  // 取得の失敗は「README なし」と分けて持つ。失敗を「なし」と見せると「作成」から
  // 書き始めて、既存の README を保存で上書きしてしまうため。
  const [readmeState, setReadmeState] = useState<ReadmeState>(LOADING)
  // 期限切れキャッシュを表示したまま裏で再取得中か (stale-while-revalidate)。
  const [revalidating, setRevalidating] = useState(false)
  // 遅い応答が prefix 切替をまたいで届いたときに別ディレクトリの README を
  // 描かないための gate。SWR で応答が数十秒後に届きうるので必須。
  const sessionRef = useRef(0)
  const [historyOpen, setHistoryOpen] = useState(false)
  const headingId = useId()
  // README は普段は 15 行で打ち切り。長い時だけ「すべて表示」が出る。
  // 文字組みは編集履歴と同じ `.markdown-body`。ここでは折りたたみだけを足す。
  // 親が README の identity を key にしているため、別ディレクトリへ移れば
  // component ごと再生成され、展開状態も自然に初期値へ戻る。
  const [expanded, setExpanded] = useState(false)
  const [needsExpand, setNeedsExpand] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  // refresh: 通常のリロード。キャッシュが効いていれば即時に解決する。
  // forceRefresh: 再読み込みのボタンから呼ぶ。キャッシュを破棄してから fetch する
  // (例: 他人がダッシュボード経由で編集した、aws cli で直接書き換えた、等)。
  const refresh = useCallback(() => {
    // 読み込みが無効な接続では GET すら投げない (投げても 403)。
    if (!caps.readmeRead) return
    const sid = ++sessionRef.current
    const current = (): boolean => sessionRef.current === sid
    const receiver = createRevalidationReceiver<ReadmeData>(value => {
      if (current()) setReadmeState({ status: 'loaded', value })
    })
    api.readme({
      connectionId, bucket, prefix,
      // 期限切れキャッシュが返ってきたときだけ呼ばれる。stale をそのまま出しつつ、
      // 到着した最新で差し替える (失敗したら stale のまま「更新中」だけ消す)。
      onRevalidate: fresh => {
        if (!current()) return
        setRevalidating(true)
        fresh
          .then(r => { if (current()) { receiver.receiveRevalidated(r); setRevalidating(false) } })
          .catch(() => { if (current()) setRevalidating(false) })
      },
    })
      .then(receiver.receiveInitial)
      .catch((error: unknown) => { if (current()) setReadmeState({ status: 'failed', error }) })
  }, [connectionId, bucket, prefix, caps.readmeRead])

  const forceRefresh = useCallback(() => {
    api.invalidateReadme(connectionId, bucket, prefix)
    refresh()
  }, [connectionId, bucket, prefix, refresh])

  // 取得に失敗したあとの再試行。初回の読み込みと同じく、届くまでは何も出さない。
  const retryAfterFailure = useCallback(() => {
    setReadmeState(LOADING)
    refresh()
  }, [refresh])

  useEffect(() => { refresh() }, [refresh])

  // 折りたたみ中に「内容が 15 行を超えているか」を判定。展開中は再測定しない
  // (overflow が消えてもボタンを出し続けるため)。ResizeObserver で画面幅変化にも追従。
  const data = readmeState.status === 'loaded' ? readmeState.value : null
  const currentBody = data?.exists ? data.body : ''
  useLayoutEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const check = () => {
      if (expanded) return
      setNeedsExpand(el.scrollHeight > el.clientHeight + 1)
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [currentBody, expanded])

  // 読み込みが無効なら README セクションごと出さない。
  if (!caps.readmeRead) return null
  if (readmeState.status === 'loading') return null
  if (readmeState.status === 'failed' && isReadmeLocationUnavailable(readmeState.error)) return null

  // 編集ページへの URL — bucket は単一セグメントなので encodeURIComponent で十分。
  // prefix は `/` を含み得るので encPath で path segment ごとに encode。
  const editHref = `/storage/${encodeURIComponent(connectionId)}/edit-readme/${encodeURIComponent(bucket)}/${encPath(prefix)}`

  const pathHasNoObjects = directoryIsEmpty === true && prefix !== ''
  const canCreate = canEdit && !pathHasNoObjects
  // オブジェクトの無いパスで、README も履歴も無ければ、出すものが無いので欄ごと出さない。
  if (data && !data.exists && pathHasNoObjects && !data.has_history) return null

  const editLabel = translate('common.editReadme')
  // is-collapsed: max-height でクリップ (高さ判定に必須なので未展開なら常時付与)。
  // is-faded: 下端のもや。実際にあふれている時だけ — 短い README には出さない。
  const collapseClass = expanded ? undefined : needsExpand ? 'is-collapsed is-faded' : 'is-collapsed'

  return (
    <section className="readme-panel" aria-labelledby={headingId}>
      <div className="section-heading">
        <div className="readme-panel__title">
          <h2 id={headingId}>{translate('readmeView.readme')}</h2>
          {data?.exists && data.last_editor && (
            <span className="muted">
              {translate('common.lastBy')}{' '}{data.last_editor}
              {data.last_edited_at && <> · <time dateTime={data.last_edited_at}>{fmtDateTime(data.last_edited_at)}</time></>}
            </span>
          )}
        </div>
        <div className="readme-panel__actions">
          <span className="readme-panel__icons">
            {canEdit && data?.exists && (
              <Link
                className="icon-button"
                to={editHref}
                aria-label={editLabel}
                title={editLabel}
              >
                <Pencil size={16} aria-hidden="true" />
              </Link>
            )}
            {/* 履歴はこの接続で記録したものだけ。無ければ「履歴はありません」だけのダイアログを開かせない。 */}
            {data?.has_history && (
              <button
                type="button"
                className="icon-button"
                onClick={() => setHistoryOpen(true)}
                aria-label={translate('common.history')}
                title={translate('common.showEditHistory')}
              >
                <History size={16} aria-hidden="true" />
              </button>
            )}
          </span>
          <CacheBanner
            fetchedAt={api.lastFetched.readme(connectionId, bucket, prefix)}
            revalidating={revalidating}
            onRefresh={forceRefresh}
            compact
          />
        </div>
      </div>
      <div className="readme-panel__body">
        {readmeState.status === 'failed' ? (
          <ErrorNotice
            message={loadFailedMessage({ subject: 'README', error: readmeState.error })}
            retry={canRetryReadmeLoad(readmeState.error) ? retryAfterFailure : undefined}
            retryLabel={translate('common.retry')}
          />
        ) : data?.exists && data.body.trim() === '' ? (
          <p className="muted">{translate('readmeView.readmeIsEmpty')}</p>
        ) : data?.exists ? (
          <>
            <MarkdownView ref={bodyRef} source={data.body} className={collapseClass} />
            {(needsExpand || expanded) && (
              <button
                type="button"
                className="button small readme-panel__expand"
                onClick={() => setExpanded(current => !current)}
                aria-expanded={expanded}
              >
                {expanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                {expanded ? translate('readmeView.collapse') : translate('readmeView.showAll')}
              </button>
            )}
          </>
        ) : (
          <div className="readme-panel__absent">
            <p className="muted">{translate('readmeView.noReadme')}</p>
            {canCreate && (
              <Link className="button small" to={editHref}>
                <Plus size={14} aria-hidden="true" />
                {translate('readmeView.createReadme')}
              </Link>
            )}
          </div>
        )}
      </div>
      {historyOpen && (
        <Suspense fallback={null}>
          <ReadmeHistoryModal
            connectionId={connectionId}
            bucket={bucket}
            prefix={prefix}
            currentBody={data?.exists ? data.body : null}
            canEdit={canEdit}
            onClose={() => setHistoryOpen(false)}
          />
        </Suspense>
      )}
    </section>
  )
}
