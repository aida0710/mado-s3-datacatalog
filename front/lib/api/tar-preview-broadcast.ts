import type { TarEntry, TarPreviewCallbacks, TarPreviewProgress } from './tar-preview-stream'

/**
 * 読み込み中の tar の一覧 (1 ページ分) の進み具合を、同じページを開いたすべての画面へ配る。
 *
 * 一覧の取得はキャッシュが同じページの読み込みを 1 本にまとめるので、あとから同じページを開いた画面
 * (ドロワーとピン、StrictMode の再マウント) には、最初の画面のコールバックしか呼ばれない。そのままだと
 * あとの画面は読み終わるまで「0件」のまま止まって見える。あとから加わった画面には、それまでに届いた
 * mode・エントリ・最後の進み具合を先に渡してから、続きを届ける。
 */
export class TarPreviewBroadcast {
  private readonly subscribers: TarPreviewCallbacks[] = []
  private mode: 'range' | 'stream' | null = null
  private readonly entries: TarEntry[] = []
  private progress: TarPreviewProgress | null = null

  /** 読み込みに渡すコールバック。届いたものを覚え、今いる画面すべてへ渡す。 */
  readonly callbacks: Required<TarPreviewCallbacks> = {
    onMode: mode => {
      this.mode = mode
      for (const subscriber of this.subscribers) subscriber.onMode?.(mode)
    },
    onEntry: entry => {
      this.entries.push(entry)
      for (const subscriber of this.subscribers) subscriber.onEntry?.(entry)
    },
    onProgress: progress => {
      this.progress = progress
      for (const subscriber of this.subscribers) subscriber.onProgress?.(progress)
    },
  }

  /** 画面を加える。それまでに届いたものを、届いた順の形で先に渡す。 */
  subscribe(subscriber: TarPreviewCallbacks): void {
    if (this.mode !== null) subscriber.onMode?.(this.mode)
    for (const entry of this.entries) subscriber.onEntry?.(entry)
    if (this.progress !== null) subscriber.onProgress?.(this.progress)
    this.subscribers.push(subscriber)
  }
}
