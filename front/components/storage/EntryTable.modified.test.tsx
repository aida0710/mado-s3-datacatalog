import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { EntryTable } from './EntryTable'

describe('EntryTable の更新日時', () => {
  it('ブラウザの時間帯の年月日と時分で出す (UTC の日付を切り出さない)', () => {
    // 日本時間の朝 8 時半の更新は、UTC では前の日になる。時間帯によらず確かめられるよう、ローカルの時刻から作る。
    const lastModified = new Date(2026, 9, 10, 8, 30).toISOString()
    render(
      <MemoryRouter>
        <EntryTable
          dirs={[]}
          files={[{ key: 'notes.txt', size: 2048, lastModified }]}
          previewableKeys={['notes.txt']}
          prefix=""
          connectionId="c"
          bucket="b"
        />
      </MemoryRouter>,
    )
    expect(screen.getByText(/2026-10-10 08:30/)).toBeInTheDocument()
  })
})
