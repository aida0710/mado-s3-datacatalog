import { fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@mado/design-system/http'
import { Dialog } from '@mado/design-system/react'
import { ImageView } from './ImageView'

vi.mock('../lib/api/http', () => ({
  fetchApiResponse: vi.fn(),
}))

import { fetchApiResponse } from '../lib/api/http'

const OBJECT_URL = 'blob:image-1'

beforeEach(() => {
  // jsdom には blob の URL が無い。
  URL.createObjectURL = vi.fn(() => OBJECT_URL)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.clearAllMocks()
})

// jsdom の Response は jsdom の Blob を本文として読めないので、blob() だけを持つ応答にする。
function respondWithImage(bytes: number) {
  const image = new Blob([new Uint8Array(bytes)], { type: 'image/png' })
  vi.mocked(fetchApiResponse).mockResolvedValue({ blob: async () => image } as Response)
}

// jsdom は画像を読まないので、読み込めたときの寸法を入れてから load を起こす。
function loadImage(image: HTMLElement, { width, height }: { width: number; height: number }) {
  Object.defineProperty(image, 'naturalWidth', { value: width })
  Object.defineProperty(image, 'naturalHeight', { value: height })
  fireEvent.load(image)
}

describe('ImageView', () => {
  it('帯に解像度と大きさを出す', async () => {
    respondWithImage(2048)
    render(<ImageView src="/image" name="samples/large.png" />)
    const image = await screen.findByRole('img', { name: 'samples/large.png' })
    expect(screen.getByText('2.0 KiB')).toBeInTheDocument()
    loadImage(image, { width: 3840, height: 2160 })
    expect(screen.getByText('3840×2160 · 2.0 KiB')).toBeInTheDocument()
  })

  it('画像を押すと、原寸で見るダイアログを開く', async () => {
    respondWithImage(2048)
    render(<ImageView src="/image" name="samples/large.png" />)
    loadImage(await screen.findByRole('img', { name: 'samples/large.png' }), { width: 3840, height: 2160 })
    await userEvent.click(screen.getByRole('button', { name: 'large.pngを原寸で見る' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'large.png' })).toBeInTheDocument()
    expect(within(dialog).getByText('3840×2160 · 2.0 KiB')).toBeInTheDocument()
    expect(within(dialog).getByRole('img', { name: 'samples/large.png' })).toHaveAttribute('src', OBJECT_URL)
  })

  it('ダイアログの中で開いた原寸を Esc で閉じても、囲むダイアログは閉じない', async () => {
    respondWithImage(2048)
    const closeOuter = vi.fn()
    render(
      <Dialog title="./sample.png" onClose={closeOuter} closeLabel="閉じる">
        <ImageView src="/image" name="./sample.png" />
      </Dialog>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'sample.pngを原寸で見る' }))
    const actualSize = screen.getByRole('heading', { name: 'sample.png' }).closest('dialog')
    if (!actualSize) throw new Error('原寸のダイアログが無い')
    // Esc はブラウザが一番上のダイアログにだけ cancel を送る (泡立たない)。
    fireEvent(actualSize, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('heading', { name: 'sample.png' })).toBeNull()
    expect(closeOuter).not.toHaveBeenCalled()
  })

  it('取得に失敗したら API の文を出し、無い画像には操作を出さない', async () => {
    vi.mocked(fetchApiResponse).mockRejectedValue(new ApiError({
      status: 404,
      code: 'not_found',
      message: 'entry not found: ./missing.png',
    }))
    render(<ImageView src="/image" name="./missing.png" actions={<button type="button">ピン留め</button>} />)
    expect(await screen.findByText('entry not found: ./missing.png')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ピン留め' })).toBeNull()
  })

  it('無い (404) 画像は、対象が無いと知らせる。ほかの失敗では知らせない', async () => {
    vi.mocked(fetchApiResponse).mockRejectedValueOnce(new ApiError({ status: 404, code: 'not_found', message: 'object not found' }))
    const onMissing = vi.fn()
    const { unmount } = render(<ImageView src="/gone" name="gone.png" onMissing={onMissing} />)
    await screen.findByText('object not found')
    // 知らせるのは描画のあとの effect なので、文が出た直後にはまだ呼ばれていないことがある。
    await waitFor(() => expect(onMissing).toHaveBeenCalledOnce())
    unmount()

    vi.mocked(fetchApiResponse).mockRejectedValueOnce(new ApiError({ status: 403, code: 'forbidden', message: 'forbidden' }))
    const onForbidden = vi.fn()
    render(<ImageView src="/forbidden" name="secret.png" onMissing={onForbidden} />)
    await screen.findByText('forbidden')
    expect(onForbidden).not.toHaveBeenCalled()
  })

  it('閉じたら blob の URL を手放す', async () => {
    respondWithImage(16)
    const { unmount } = render(<ImageView src="/image" name="a.png" />)
    await screen.findByRole('img', { name: 'a.png' })
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(OBJECT_URL)
  })
})
