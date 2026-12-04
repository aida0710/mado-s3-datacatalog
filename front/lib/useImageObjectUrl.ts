import { useEffect, useState } from 'react'
import { isNotFoundError } from '@mado/design-system/http'
import { fetchApiResponse } from './api/http'
import { localizeMessage } from '../i18n/localizeMessage'
import { useLocalizedMemo } from '../i18n/useLocalizedMemo'

export type LoadedImage =
  | { status: 'loading' }
  | { status: 'ready'; objectUrl: string; bytes: number }
  | { status: 'error'; message: string; notFound: boolean }

const LOADING: LoadedImage = { status: 'loading' }

/**
 * 画像を取得して blob の URL にする。<img src> に API の URL を直接渡すと、ファイルの大きさも
 * 失敗の理由 (無い・権限が無い) も画面から読めないので、本文を自分で受け取る。
 */
export function useImageObjectUrl(url: string): LoadedImage {
  // 取得結果は「どの url のものか」と一緒に持ち、url が変わった瞬間に前の画像を出さない。
  const [result, setResult] = useState<{ url: string; value: LoadedImage } | null>(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    fetchApiResponse(url)
      .then(response => response.blob())
      .then(blob => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setResult({ url, value: { status: 'ready', objectUrl, bytes: blob.size } })
      })
      .catch((e: unknown) => {
        if (!cancelled) setResult({ url, value: { status: 'error', message: (e as Error).message, notFound: isNotFoundError(e) } })
      })
    return () => {
      cancelled = true
      // 画像を閉じたら blob を手放す。開いたままだとプレビューを開くたびにメモリが増える。
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  return useLocalizedMemo<LoadedImage>(() => {
    if (result?.url !== url) return LOADING
    if (result.value.status !== 'error') return result.value
    return { ...result.value, message: localizeMessage(result.value.message) }
  }, [result, url])
}
