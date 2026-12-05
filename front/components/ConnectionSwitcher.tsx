import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Check, ChevronDown, Settings } from 'lucide-react'
import { api } from '../lib/api/client'
import type { Connection } from '../lib/api/types'
import { useConnection } from '../lib/connectionContext'
import { useHasPermission } from '../lib/useHasPermission'
import { storageDirectoryHref } from '../lib/route'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/**
 * 見出しの右に置く接続先の切り替え。押すと接続の一覧 (.popover) を開く。今の接続にはチェックを付ける。
 * 一覧は開いたときに初めて取得する。
 *
 * バケットの中で切り替えたときは、切り替え先に同じ名前のバケットがあれば同じ場所を開き、
 * 無ければ切り替え先のバケット一覧を開く。同じ場所の続き (?preview= など) は持っていかない。
 *
 * 「接続を管理…」は、接続を管理できる人にだけ出す。管理できない人が押しても、接続を変えられる画面は無い。
 */
export function ConnectionSwitcher() {
  useLocale()
  const current = useConnection()
  const navigate = useNavigate()
  // バケットの中 (StorageBucket の :bucket/*) で使われたときだけ bucket と '*' (prefix) が入る。
  const params = useParams<{ bucket: string; '*': string }>()
  const bucket = params.bucket ?? null
  const prefix = params['*'] ?? ''
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<Connection[] | null>(null)
  // 切り替え先に同じバケットがあるかを確かめている接続。確かめている間はその項目に出す。
  const [checkingConnectionId, setCheckingConnectionId] = useState<string | null>(null)
  // 確かめている間にメニューを閉じたり別の接続を選んだりしたら、遅れて届いた結果では移らない。
  const switchSessionRef = useRef(0)
  const ref = useRef<HTMLDivElement | null>(null)
  const headingId = useId()
  const canManageConnections = useHasPermission('connections:manage')

  const closeMenu = useCallback(() => {
    switchSessionRef.current++
    setCheckingConnectionId(null)
    setOpen(false)
  }, [])

  // 初回オープン時にリストを遅延フェッチする。
  useEffect(() => {
    if (open && list === null) {
      api.listConnections()
        .then(setList)
        .catch(() => setList([]))
    }
  }, [open, list])

  // 外部クリック / Escape でドロップダウンを閉じる。
  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeMenu()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenu() }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, closeMenu])

  // 画面を離れたあとに確かめた結果が届いても移らない。
  useEffect(() => () => { switchSessionRef.current++ }, [])

  const switchTo = (target: Connection) => {
    if (target.id === current.id) {
      closeMenu()
      return
    }
    const connectionTop = `/storage/${encodeURIComponent(target.id)}/`
    if (bucket === null) {
      closeMenu()
      navigate(connectionTop)
      return
    }
    const session = ++switchSessionRef.current
    setCheckingConnectionId(target.id)
    // バケットの一覧はキャッシュされるので、たいていはすぐ返る。取れなければ一覧へ倒し、
    // 取れない理由は移った先のバケット一覧が出す。
    api.buckets(target.id)
      .then(response => response.buckets.some(candidate => candidate.name === bucket))
      .catch(() => false)
      .then(hasSameBucket => {
        if (switchSessionRef.current !== session) return
        closeMenu()
        navigate(hasSameBucket ? storageDirectoryHref(target.id, bucket, prefix) : connectionTop)
      })
  }

  const others = (list ?? []).filter(c => c.id !== current.id)

  return (
    <div className="connection-switcher" ref={ref}>
      <button
        type="button"
        className="button connection-switcher-button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? closeMenu() : setOpen(true))}
      >
        <span className="connection-switcher-label">{translate('connectionSwitcher.connection')}</span>
        <span className="connection-switcher-name">{current.name}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="popover menu connection-switcher-menu" role="menu">
          <div className="connection-switcher-heading" id={headingId}>{translate('section.connections')}</div>
          {/* 接続が多いときにスクロールするのはこの中だけにする。「接続を管理…」を
              スクロールの下に隠さないため。 */}
          <div className="connection-switcher-list" role="group" aria-labelledby={headingId}>
            {list === null && <div className="connection-switcher-note">{translate('common.loading')}</div>}
            {list?.map(c => {
              const isCurrent = c.id === current.id
              const isChecking = c.id === checkingConnectionId
              return (
                <button
                  key={c.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isCurrent}
                  aria-busy={isChecking || undefined}
                  className="menu-item connection-switcher-item"
                  onClick={() => switchTo(c)}
                >
                  {isCurrent && <Check size={15} aria-hidden="true" className="connection-switcher-check" />}
                  {/* 接続名とアドレスは行を分ける。1 行に並べると、狭い画面では
                      名前の途中で折り返って「どこまでが名前か」が読めなくなる。 */}
                  <span className="connection-switcher-item-text">
                    <span className="connection-switcher-item-name">{c.name}</span>
                    {/* endpoint は空白を含まない長い 1 トークン (R2 の
                        https://<32桁hash>.r2.cloudflarestorage.com 等) になりうるので
                        語中改行を許可する。 */}
                    <span className="connection-switcher-endpoint">
                      {isChecking
                        ? translate('connectionSwitcher.checkingForBucket', { value0: bucket ?? '' })
                        : c.endpoint}
                    </span>
                  </span>
                </button>
              )
            })}
            {list !== null && others.length === 0 && (
              <div className="connection-switcher-note">{translate('connectionSwitcher.noOtherConnections')}</div>
            )}
          </div>
          {canManageConnections && (
            <Link
              role="menuitem"
              className="menu-item connection-switcher-manage"
              to="/settings"
              onClick={closeMenu}
            >
              <Settings size={14} aria-hidden="true" />
              {translate('connectionSwitcher.manageConnections')}</Link>
          )}
        </div>
      )}
    </div>
  )
}
