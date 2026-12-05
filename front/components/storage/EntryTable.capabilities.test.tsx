import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Capabilities } from '../../lib/api/types'
import { ConnectionContext } from '../../lib/connectionContext'
import { connectionWithCapabilities } from '../../tests/connectionWithCapabilities'
import { canPreviewFile } from '../../lib/previewAccess'
import { EntryTable } from './EntryTable'
import { itemAt } from '../../tests/itemAt'
import { SignedInAs } from '../../tests/SignedInAs'
import type { BuiltInRole } from '../../tests/authAsRole'

afterEach(() => vi.restoreAllMocks())

// タグを付けるには tags:write か tags:delete が要る。組み込みのロールでは curator と admin が持つ。
function setup({ capabilities = {}, dirs = [], files, role = 'curator' }: {
  capabilities?: Partial<Capabilities>
  dirs?: string[]
  files: string[]
  role?: BuiltInRole
}) {
  const onSelectFile = vi.fn()
  const connection = connectionWithCapabilities('c', capabilities)
  render(
    <MemoryRouter>
      <SignedInAs role={role}>
      <ConnectionContext.Provider value={connection}>
        <EntryTable
          dirs={dirs}
          files={files.map(key => ({ key, size: 10, lastModified: null }))}
          prefix=""
          connectionId="c"
          bucket="b"
          onSelectFile={onSelectFile}
          previewableKeys={files.filter(key => canPreviewFile(key, connection.capabilities))}
          allTags={[]}
          tagsEnabled
        />
      </ConnectionContext.Provider>
      </SignedInAs>
    </MemoryRouter>,
  )
  return { onSelectFile }
}

function rowOf(name: string): HTMLElement {
  const row = screen.getByTitle(name).closest('tr')
  if (!row) throw new Error(`row not found: ${name}`)
  return row
}

function menuLabels(entryName: string): string[] {
  fireEvent.click(screen.getByRole('button', { name: `${entryName}のアクション` }))
  return screen.getAllByRole('menuitem').map(item => item.firstChild?.textContent ?? '')
}

describe('EntryTable プレビューが無効な接続', () => {
  it('見せられるものが無いファイルの行は、押しても Enter でもプレビューを開かない', () => {
    const { onSelectFile } = setup({ capabilities: { preview: false, audioInfo: false }, files: ['metadata.json'] })
    const row = rowOf('metadata.json')
    expect(row).not.toHaveAttribute('role', 'button')
    fireEvent.click(itemAt(row.querySelectorAll('td'), 1))
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(onSelectFile).not.toHaveBeenCalled()
  })

  it('見せられるものが無いファイルのメニューには、ピン留めを出さない', () => {
    setup({ capabilities: { preview: false, audioInfo: false }, files: ['metadata.json'] })
    expect(menuLabels('metadata.json')).not.toContain('ピン留め')
  })

  it('解析が許された音声は、再生できなくても開けて、ピン留めも出す (ドロワーとカードと同じ)', () => {
    const { onSelectFile } = setup({ capabilities: { preview: false }, files: ['original.wav'] })
    fireEvent.click(itemAt(rowOf('original.wav').querySelectorAll('td'), 1))
    expect(onSelectFile).toHaveBeenCalledWith('original.wav')
    expect(menuLabels('original.wav')).toContain('ピン留め')
  })
})

describe('EntryTable 行のメニュー', () => {
  it('tar アーカイブにもピン留めを出す (カードに中身の一覧が出る)', () => {
    setup({ files: ['dataset-00001.tar'] })
    expect(menuLabels('dataset-00001.tar')).toContain('ピン留め')
  })

  it('アーカイブを開けない接続では、tar にピン留めを出さない', () => {
    setup({ capabilities: { archive: false }, files: ['dataset-00001.tar'] })
    expect(menuLabels('dataset-00001.tar')).not.toContain('ピン留め')
  })

  it('ファイルの行は「開く系 → タグ → ダウンロード → コピー」の順に並ぶ', () => {
    setup({ files: ['ch1.wav'] })
    expect(menuLabels('ch1.wav')).toEqual([
      '同期プレイヤーに追加', 'ピン留め', 'タグを付ける', 'このファイルをダウンロード', 'Web URL をコピー', 'S3 URL をコピー',
    ])
  })

  it('ディレクトリの行も同じ順 (タグ → コピー) に並ぶ', () => {
    setup({ dirs: ['train/'], files: [] })
    expect(menuLabels('train/')).toEqual(['タグを付ける', 'Web URL をコピー', 'S3 URL をコピー'])
  })

  it('タグを変える権限が無い人には、ファイルにもディレクトリにも「タグを付ける」を出さない', () => {
    setup({ dirs: ['train/'], files: ['ch1.wav'], role: 'viewer' })
    expect(menuLabels('ch1.wav')).not.toContain('タグを付ける')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(menuLabels('train/')).toEqual(['Web URL をコピー', 'S3 URL をコピー'])
  })
})
