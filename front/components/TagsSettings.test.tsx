import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../lib/api/client'
import { tagSettingsClient } from '../lib/api/tag-settings-client'
import { TagsSettings } from './TagsSettings'

afterEach(() => vi.restoreAllMocks())

function stubTags(tags: Array<{ id: string; name: string; color: string; assignment_count?: number }>) {
  return vi.spyOn(tagSettingsClient, 'tagsWithUsage')
    .mockResolvedValue(tags.map(tag => ({ assignment_count: 0, ...tag })))
}

describe('TagsSettings', () => {
  it('登録済みタグの一覧を表示する', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000' }])
    render(<TagsSettings />)
    expect(await screen.findByText('重要')).toBeInTheDocument()
  })

  it('「+ 追加」でフォームを開き、保存すると createTag を呼ぶ', async () => {
    stubTags([])
    const createSpy = vi.spyOn(api, 'createTag').mockResolvedValue({ id: 't1', name: '新規', color: '#123456' })
    render(<TagsSettings />)
    await waitFor(() => expect(screen.getByRole('button', { name: /追加/ })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: /追加/ }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: '新規' } })
    fireEvent.change(screen.getByLabelText('色'), { target: { value: '#123456' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => expect(createSpy).toHaveBeenCalledWith({ name: '新規', color: '#123456' }))
  })

  it('一覧に各タグの割り当ての数を出し、削除の確認で外れる数を知らせる', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000', assignment_count: 12 }, { id: 't2', name: '未使用', color: '#00ff00' }])
    render(<TagsSettings />)
    const row = (await screen.findByText('重要')).closest('tr')
    expect(row).toHaveTextContent('12')

    fireEvent.click(screen.getByRole('button', { name: '重要 を削除' }))
    expect(screen.getByRole('dialog', { name: 'タグを削除' })).toHaveTextContent('タグ「重要」を削除します。12件の割り当てが外れます。')
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    fireEvent.click(screen.getByRole('button', { name: '未使用 を削除' }))
    expect(screen.getByRole('dialog', { name: 'タグを削除' })).toHaveTextContent('タグ「未使用」を削除します。このタグはどこにも付いていません。')
  })

  it('名前の欄に上限と今の文字数を出し、上限より長くは打てない', async () => {
    stubTags([])
    render(<TagsSettings />)
    fireEvent.click(await screen.findByRole('button', { name: /追加/ }))
    const name = screen.getByLabelText('名前')
    expect(name).toHaveAttribute('maxLength', '32')
    fireEvent.change(name, { target: { value: 'readme' } })
    expect(name).toHaveAccessibleDescription('6 / 32')
  })

  it('ほかのタグと同じ名前は API に送らず、どの名前と重なったかを出す', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000' }])
    const createSpy = vi.spyOn(api, 'createTag')
    render(<TagsSettings />)
    await screen.findByText('重要')
    fireEvent.click(screen.getByRole('button', { name: /追加/ }))
    fireEvent.change(screen.getByLabelText('名前'), { target: { value: ' 重要 ' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('「重要」という名前のタグは既にあります。')).toBeInTheDocument()
    expect(createSpy).not.toHaveBeenCalled()
  })

  it('変更のダイアログは「タグを変更」と呼び、自分の名前のままなら保存できる', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000' }])
    const updateSpy = vi.spyOn(api, 'updateTag').mockResolvedValue({ id: 't1', name: '重要', color: '#3182ce' })
    render(<TagsSettings />)
    await screen.findByText('重要')
    fireEvent.click(screen.getByRole('button', { name: '編集' }))

    const dialog = screen.getByRole('dialog', { name: 'タグを変更' })
    // 候補の色を押すと色が変わり、見本のバッジにも同じ色の点が出る。
    fireEvent.click(within(dialog).getByRole('button', { name: '色#3182ceを使う' }))
    expect(within(dialog).getByLabelText('色')).toHaveValue('#3182ce')
    expect(within(dialog).getByRole('button', { name: '色#3182ceを使う' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: '保存' }))
    await waitFor(() => expect(updateSpy).toHaveBeenCalledWith('t1', { name: '重要', color: '#3182ce' }))
  })

  it('削除ボタン → 確認モーダルで確定すると deleteTag を呼ぶ', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000' }])
    const deleteSpy = vi.spyOn(api, 'deleteTag').mockResolvedValue(undefined)
    render(<TagsSettings />)
    await screen.findByText('重要')

    fireEvent.click(screen.getByRole('button', { name: '重要 を削除' }))
    fireEvent.click(screen.getByRole('button', { name: '削除' }))

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('t1'))
  })
})

// 環境をまたいでタグ定義を持ち運ぶための入出力。
describe('TagsSettings インポート / エクスポート', () => {
  const pickFile = async (json: unknown, mode: '追記' | '置き換え' = '追記') => {
    const input = screen.getByLabelText('タグをインポート') as HTMLInputElement
    const file = new File([JSON.stringify(json)], 'x.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [file] } })
    // ファイルを選ぶと取り込み方法を聞かれる。既定は追記。
    fireEvent.click(await screen.findByRole('button', { name: mode }))
  }

  it('mado のファイルでなければ取り込まない', async () => {
    stubTags([])
    const create = vi.spyOn(api, 'createTag')
    render(<TagsSettings />)
    await screen.findByLabelText('タグをインポート')

    await pickFile({ hello: 'world' })
    expect(await screen.findByRole('alert')).toHaveTextContent('エクスポートファイルではありません')
    expect(create).not.toHaveBeenCalled()
  })

  // 名前が UNIQUE。同名を上書きすると既存の割り当ての見た目が黙って変わるので
  // スキップする。
  it('同名タグはスキップし、新規だけ作る', async () => {
    stubTags([{ id: 't1', name: '重要', color: '#ff0000' }])
    const create = vi.spyOn(api, 'createTag').mockResolvedValue({ id: 't2', name: '処理前', color: '#00ff00' })
    render(<TagsSettings />)
    await screen.findByText('重要')

    await pickFile({
      mado: 'tags', version: 1,
      tags: [
        { name: '重要', color: '#0000ff' },   // 既存 → スキップ (色が違っても上書きしない)
        { name: '処理前', color: '#00ff00' }, // 新規
      ],
    })

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(create).toHaveBeenCalledWith({ name: '処理前', color: '#00ff00' })
    expect(await screen.findByText('追加 1 件 / スキップ 1 件')).toBeInTheDocument()
  })
})
