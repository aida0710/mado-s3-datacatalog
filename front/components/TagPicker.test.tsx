import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { api } from '../lib/api/client'
import { TagPicker } from './TagPicker'
import { SignedInAs } from '../tests/SignedInAs'

afterEach(() => vi.restoreAllMocks())

const TAGS = [
  { id: 't1', name: '重要', color: '#ff0000' },
  { id: 't2', name: '未整理', color: '#00ff00' },
]

describe('TagPicker', () => {
  it('割り当て済みタグがチェック済みで表示される', () => {
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={['t1']}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    expect(screen.getByRole('checkbox', { name: '重要' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '未整理' })).not.toBeChecked()
    // Settings でタグそのものを変えるダイアログ (タグを変更) と呼び分ける。
    expect(screen.getByRole('dialog', { name: 'タグを付ける' })).toBeInTheDocument()
  })

  it('チェックすると assignTag を呼び、onChange で反映する', async () => {
    const assignSpy = vi.spyOn(api, 'assignTag').mockResolvedValue(undefined)
    const onChange = vi.fn()
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={[]}
          onChange={onChange} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    fireEvent.click(screen.getByRole('checkbox', { name: '重要' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(assignSpy).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'file', path: 'a.txt', tagId: 't1' })
    expect(onChange).toHaveBeenCalledWith(['t1'])
  })

  it('チェックを外すと unassignTag を呼び、onChange で反映する', async () => {
    const unassignSpy = vi.spyOn(api, 'unassignTag').mockResolvedValue(undefined)
    const onChange = vi.fn()
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={['t1']}
          onChange={onChange} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    fireEvent.click(screen.getByRole('checkbox', { name: '重要' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(unassignSpy).toHaveBeenCalledWith({ connectionId: 'c1', bucket: 'bkt', kind: 'file', path: 'a.txt', tagId: 't1' })
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('API が失敗したらチェック状態を戻しエラーを表示する', async () => {
    vi.spyOn(api, 'assignTag').mockRejectedValue(new Error('boom'))
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={[]}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    fireEvent.click(screen.getByRole('checkbox', { name: '重要' }))
    expect(await screen.findByText('boom')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '重要' })).not.toBeChecked()
  })

  it('片方のタグの操作が進行中にもう片方が確定しても、失敗したタグのロールバックが相手を巻き戻さない', async () => {
    let rejectAssign: ((e: Error) => void) | undefined
    const assignPromise = new Promise<void>((_resolve, reject) => {
      rejectAssign = reject
    })
    vi.spyOn(api, 'assignTag').mockReturnValue(assignPromise)
    vi.spyOn(api, 'unassignTag').mockResolvedValue(undefined)
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={['t1']}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )

    // t2 をチェック → assignTag が呼ばれるが未解決のまま止まる (busyId は t2 のみ)
    fireEvent.click(screen.getByRole('checkbox', { name: '未整理' }))
    await Promise.resolve()

    // t1 は busy ではないので操作でき、unassignTag はすぐ解決する
    expect(screen.getByRole('checkbox', { name: '重要' })).not.toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: '重要' }))
    await Promise.resolve()
    await Promise.resolve()
    expect(screen.getByRole('checkbox', { name: '重要' })).not.toBeChecked()

    // t2 の assignTag が失敗 → 自分自身のロールバックのみ行い、既に確定した t1 の解除を巻き戻してはいけない
    rejectAssign?.(new Error('boom'))
    expect(await screen.findByText('boom')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '未整理' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: '重要' })).not.toBeChecked()
  })

  it('タグが 0 件なら案内メッセージを出す', () => {
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={[]} assignedTagIds={[]}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    expect(screen.getByText(/タグがまだありません/)).toBeInTheDocument()
  })

  it('右上の × (題に合わせた「タグ付けを閉じる」) と下の「閉じる」のどちらでも onClose が呼ばれる', () => {
    const onClose = vi.fn()
    render(
      <SignedInAs role="curator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={[]}
          onChange={() => {}} onClose={onClose}
        />
      </MemoryRouter></SignedInAs>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'タグ付けを閉じる' }))
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('タグを付け外しできないユーザーには、今のタグを見せるだけにして変えさせない', async () => {
    const assignSpy = vi.spyOn(api, 'assignTag')
    render(
      <SignedInAs role="viewer"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={TAGS} assignedTagIds={['t1']}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    expect(screen.getByText('表示のみです。変更には「Tags: 編集」の権限が必要です。')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: '重要' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '重要' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: '未整理' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: '未整理' }))
    expect(assignSpy).not.toHaveBeenCalled()
  })

  it('タグが 0 件でも、タグを作れないユーザーには Settings へ誘導しない', () => {
    render(
      <SignedInAs role="operator"><MemoryRouter>
        <TagPicker
          connectionId="c1" bucket="bkt" kind="file" path="a.txt" label="a.txt"
          allTags={[]} assignedTagIds={[]}
          onChange={() => {}} onClose={() => {}}
        />
      </MemoryRouter></SignedInAs>,
    )
    expect(screen.getByText('タグがまだありません。')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
  })
})
