// README 編集ページの左ペイン専用の軽量ファイルリスト。
//
// 現在の prefix の直下のエントリ (recursive: false) を表示する。名前の前方一致で絞り込め、
// 続きのページは「さらに読み込む」で後ろに足す (行数の多いディレクトリでも、どのファイルも挿入できるように)。
//
// 行クリック → onInsert を発火 (親が Monaco の現在カーソル位置に挿入)。
// ディレクトリ行末尾の「開く」(矢印) → 内部 state で prefix を切替えてそのサブディレクトリの
// 中身に進む。上部のパン屑で上位階層に戻れる。

import { useEffect, useState } from 'react'
import { ChevronRight, File, Folder, Search } from 'lucide-react'
import { useDirectoryListing } from '../lib/useDirectoryListing'
import { SEARCH_INPUT_DEBOUNCE_MS } from '../lib/searchInputDebounce'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocale } from '../i18n/useLocale'
import { translate } from '../i18n/translate'

export interface InsertableEntry {
  /** 表示用のファイル/ディレクトリ basename (末尾スラッシュなし)。 */
  name: string
  /** ディレクトリなら true。 */
  isDir: boolean
  /** S3 上のフルキー (prefix を含む)。ディレクトリの場合は末尾に '/' あり。 */
  fullKey: string
}

interface Props {
  connectionId: string
  bucket: string
  /** 初期 prefix。内部 state でサブディレクトリへ潜れる。 */
  prefix: string
  onInsert: (entry: InsertableEntry) => void
}

export function InsertableFileList({ connectionId, bucket, prefix: initialPrefix, onInsert }: Props) {
  useLocale()
  const [prefix, setPrefix] = useState(initialPrefix)
  // 入力中の文字と、打ち終えて一覧に効かせている文字。ディレクトリを移ったら両方消す。
  const [nameQuery, setNameQuery] = useState('')
  const [appliedQuery, setAppliedQuery] = useState('')
  const listing = useDirectoryListing({ connectionId, bucket, prefix: prefix + appliedQuery })

  useEffect(() => {
    if (nameQuery === appliedQuery) return
    const timer = window.setTimeout(() => setAppliedQuery(nameQuery), SEARCH_INPUT_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [nameQuery, appliedQuery])

  const openDirectory = (next: string) => {
    setPrefix(next)
    setNameQuery('')
    setAppliedQuery('')
  }

  // パン屑: bucket → セグメントへ。最後のセグメントは現在地なのでボタンにしない。
  // prefix = 'docs/sub/' なら crumbs = ['docs', 'sub']
  const crumbs = prefix.split('/').filter(Boolean)

  const goTo = (idx: number) => {
    // idx === -1 → bucket ルート (prefix = '')
    if (idx < 0) { openDirectory(''); return }
    openDirectory(crumbs.slice(0, idx + 1).join('/') + '/')
  }

  const { directories, files, hasMore, loading, error, loadMore } = listing
  const isEmpty = !loading && !error && directories.length === 0 && files.length === 0

  return (
    <div className="filelist">
      <nav className="breadcrumbs filelist__crumbs" aria-label={translate('insertableFileList.currentDirectory')}>
        <button
          type="button"
          className="filelist__crumb"
          onClick={() => goTo(-1)}
          disabled={crumbs.length === 0}
          title={translate('insertableFileList.goToRoot')}
        >
          {bucket}
        </button>
        {crumbs.map((seg, i) => (
          <span key={i} className="filelist__crumb-wrap">
            <span aria-hidden="true" className="filelist__crumb-sep">/</span>
            <button
              type="button"
              className="filelist__crumb"
              onClick={() => goTo(i)}
              disabled={i === crumbs.length - 1}
            >
              {seg}
            </button>
          </span>
        ))}
      </nav>

      <p className="filelist__hint muted">{translate('insertableFileList.clickToInsertALink')}</p>
      <div className="toolbar-search filelist__search" role="search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          value={nameQuery}
          onChange={event => setNameQuery(event.target.value)}
          placeholder={translate('insertableFileList.filterByNamePrefix')}
          aria-label={translate('insertableFileList.filterByNamePrefix')}
          spellCheck={false}
        />
      </div>

      <div className="filelist__scroll">
        {(directories.length > 0 || files.length > 0) && (
          <ul className="filelist__rows">
            {directories.map(d => {
              // d は prefix を含むフルパス。末尾 '/' を剥がして basename を取る。
              const base = d.slice(prefix.length).replace(/\/$/, '')
              return (
                <li key={d} className="filelist__row filelist__row--dir">
                  <button
                    type="button"
                    className="filelist__name"
                    onClick={() => onInsert({ name: base, isDir: true, fullKey: d })}
                  >
                    <Folder size={14} aria-hidden="true" />
                    <span>{base}/</span>
                  </button>
                  <button
                    type="button"
                    className="icon-button filelist__open"
                    onClick={() => openDirectory(d)}
                    title={translate('insertableFileList.openThisDirectory')}
                    aria-label={translate('common.openPath', { value0: base })}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
            {files.map(f => {
              const base = f.key.slice(prefix.length)
              return (
                <li key={f.key} className="filelist__row filelist__row--file">
                  <button
                    type="button"
                    className="filelist__name"
                    onClick={() => onInsert({ name: base, isDir: false, fullKey: f.key })}
                  >
                    <File size={14} aria-hidden="true" />
                    <span>{base}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {error && <p className="filelist__message filelist__error" role="alert">{localizeMessage(error)}</p>}
        {/* 続きの読み込みに失敗したときも「さらに読み込む」を残し、押し直せるようにする。 */}
        {loading ? (
          <p className="filelist__message muted">{translate('common.loading')}</p>
        ) : isEmpty ? (
          <p className="filelist__message muted">{translate('common.noEntries')}</p>
        ) : hasMore && (
          <div className="filelist__more">
            <button type="button" className="button small" onClick={loadMore}>
              {translate('insertableFileList.loadMore')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
