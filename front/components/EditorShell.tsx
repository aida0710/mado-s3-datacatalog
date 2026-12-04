// README の編集ページ (ReadmeEditPage) のレイアウト + 動作。
//
// - 上部: 何を編集しているかのパンくず (接続 › バケット › ディレクトリ) と、ページの見出し (h1)
// - 中央: 枠の中に「左サイドバー (leftPane) + Monaco エディタ」。900px 未満は縦に積み、
//   サイドバーは開閉ボタンで出す
// - 下部: エラー表示 + 保存に記録する署名 (変える場所へのリンク付き) + キャンセル/保存
//
// 本文を空にして保存すると README を消す (API が DeleteObject する)。README がまだ無いときは
// 空のまま保存できない (0 バイトの README を作らない)。
//
// 離脱警告:
//   - dirty (= 本文が変わった) のとき、ブラウザ閉じ・リロード時に
//     beforeunload 警告を出す
//   - 同サイト内のクライアントナビゲーション (Link 押下、戻る/進む) も React Router の
//     useBlocker で confirm ダイアログを挟む
//   - 保存成功直後は justSavedRef で 1 度だけ素通しさせる (保存後の遷移を阻害しない)

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useBlocker } from 'react-router-dom'
import { ChevronDown, ChevronRight, ChevronUp, Folder } from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import type { Crumb } from './Breadcrumb'
import { DeleteConfirmDialog } from './DeleteConfirmDialog'
import { localizeMessage } from '../i18n/localizeMessage'
import { TranslatedMessage } from '../i18n/TranslatedMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

/** 署名を変える画面。 */
const SIGNATURE_SETTINGS_PATH = '/settings/account'

interface Props {
  title: string
  /** 見出しの上のパンくず。最後が編集している README のディレクトリ (押すとそこへ戻る)。 */
  crumbs: Crumb[]
  /** 今サーバーにある本文。null = README がまだ無い。本文を変えたかどうかはこれと比べる。 */
  savedBody: string | null
  /** 編集を始める本文。履歴のバージョンを読み込んだときはその本文、それ以外は savedBody と同じ。 */
  initialBody: string
  /** エディタの上に出す知らせ (履歴のバージョンを読み込んだことなど)。 */
  notice?: ReactNode
  onSave: (body: string) => Promise<void>
  onSaved: () => void
  onCancel: () => void
  leftPane: ReactNode
  /** 子要素: body の state を受け取って Monaco を描画する render-prop 形式。 */
  children: (api: { body: string; setBody: (v: string) => void }) => ReactNode
}

/** 編集ページの見出し。読み込み中や取得の失敗で EditorShell を出せない間も、同じ見出しを出すのに使う。
 *  パンくずは Storage の画面の見出し (StorageHeader) と同じ形にそろえる。ただし接続の切り替えや
 *  URL のコピーは編集中に要らないので、StorageHeader は使わずにパンくずだけを描く。 */
export function EditorPageHeader({ title, crumbs }: { title: string; crumbs: Crumb[] }) {
  useLocale()
  return (
    <header className="page-header">
      <div>
        <nav className="eyebrow breadcrumbs" aria-label={translate('breadcrumb.breadcrumbs')}>
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.to}>
              {index > 0 && (
                <span className="breadcrumb-separator" aria-hidden="true">
                  <ChevronRight size={12} />
                </span>
              )}
              <Link to={crumb.to}>{crumb.label}</Link>
            </Fragment>
          ))}
        </nav>
        <h1>{title}</h1>
      </div>
    </header>
  )
}

/** 保存に記録される署名と、それを変える場所。入力欄の見た目にすると変えられそうに見えるので、文で出す。 */
function SignatureNote({ signature }: { signature: string }) {
  useLocale()
  const settingsLink = (
    <Link to={SIGNATURE_SETTINGS_PATH}>{translate('section.settings')} › {translate('section.account')}</Link>
  )
  return (
    <p className="editpage__signature">
      {signature
        ? <TranslatedMessage message="editorShell.signedAs" values={{ value0: <strong>{signature}</strong>, value1: settingsLink }} />
        : <TranslatedMessage message="editorShell.setASignatureToSave" values={{ value0: settingsLink }} />}
    </p>
  )
}

export function EditorShell({
  title, crumbs, savedBody, initialBody, notice,
  onSave, onSaved, onCancel,
  leftPane, children,
}: Props) {
  useLocale()
  const auth = useAuth()
  const [body, setBody] = useState(() => initialBody)
  const signature = auth.user?.signatureName ?? ''
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // モバイル時の sidebar (= ファイル参照ペイン) の開閉。デスクトップでは CSS により
  // この state は無視され、常時表示になる。
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // 「保存直後の onSaved → navigate」 を useBlocker で阻害しないためのフラグ。
  // useState だと state 更新が次レンダーまで反映されず blocker 関数のクロージャに
  // 古い値が残るので、ref で同期更新する。
  const justSavedRef = useRef(false)

  const dirty = body !== (savedBody ?? '')
  const bodyIsBlank = body.trim() === ''
  // 空の本文の保存は README を消すことになる。無い README は消せないので保存させない。
  const savingDeletesReadme = savedBody !== null && bodyIsBlank
  const nothingToCreate = savedBody === null && bodyIsBlank

  // 1. ブラウザレベル離脱 (タブ閉じ / リロード / 外部 URL 遷移)
  useEffect(() => {
    if (!dirty) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Chrome 等は returnValue を空文字でセットすると標準警告を出す
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  // 2. クライアント側ナビゲーション (Link 押下、戻る/進む) を React Router で堰き止め
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (justSavedRef.current) return false
    return dirty && currentLocation.pathname !== nextLocation.pathname
  })

  useEffect(() => {
    if (blocker.state === 'blocked') {
      const ok = window.confirm(translate('editorShell.youHaveUnsavedChangesLeaveThisPage'))
      if (ok) blocker.proceed()
      else blocker.reset()
    }
  }, [blocker])

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await onSave(body)
      justSavedRef.current = true
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  // 失敗はダイアログの中に出す (DeleteConfirmDialog が受け取る)。
  const deleteReadme = async () => {
    await onSave('')
    justSavedRef.current = true
    onSaved()
  }

  const handleSaveClick = () => {
    if (savingDeletesReadme) setConfirmingDelete(true)
    else void save()
  }

  const handleCancel = () => {
    if (dirty && !window.confirm(translate('editorShell.youHaveUnsavedChangesLeaveThisPage'))) return
    justSavedRef.current = true  // confirm 済みなので blocker は素通し
    onCancel()
  }

  return (
    <section className="editpage">
      <EditorPageHeader title={title} crumbs={crumbs} />
      {notice && <div className="notice editpage__notice">{notice}</div>}

      <div className="editpage__frame">
        {/* サイドバーの開閉は 900px 未満でだけ見える (CSS)。 */}
        <button
          type="button"
          className="editpage__sidebar-toggle"
          onClick={() => setSidebarOpen(o => !o)}
          aria-expanded={sidebarOpen}
          aria-controls="editpage-sidebar"
        >
          <Folder size={14} aria-hidden="true" />
          {sidebarOpen ? translate('common.close') : translate('editorShell.browseFiles')}
          {sidebarOpen ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
        </button>
        <div className="editpage__body">
          <aside
            id="editpage-sidebar"
            className="editpage__sidebar"
            data-mobile-open={sidebarOpen}
          >
            {leftPane}
          </aside>
          <div className="editpage__editor-area">
            {children({ body, setBody })}
          </div>
        </div>
      </div>

      {error && <p className="notice error editpage__error" role="alert">{localizeMessage(error)}</p>}
      <footer className="editpage__bar">
        <SignatureNote signature={signature} />
        <div className="editpage__actions">
          {nothingToCreate && <span className="muted">{translate('editorShell.writeSomethingToCreateTheReadme')}</span>}
          <button type="button" onClick={handleCancel} disabled={saving} className="button">
            {translate('common.cancel')}</button>
          <button
            type="button"
            onClick={handleSaveClick}
            disabled={saving || !signature || nothingToCreate}
            className="button primary"
          >
            {saving ? translate('common.saving') : translate('common.save')}
          </button>
        </div>
      </footer>
      {confirmingDelete && (
        <DeleteConfirmDialog
          title={translate('editorShell.deleteTheReadme')}
          onConfirm={deleteReadme}
          onCancel={() => setConfirmingDelete(false)}
        >
          {translate('editorShell.theContentIsEmptySavingDeletesTheReadme')}
        </DeleteConfirmDialog>
      )}
    </section>
  )
}
