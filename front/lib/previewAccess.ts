import { classify, classifyEntry } from './api/mime'
import type { Capabilities } from './api/types'

/** 本文 (表示・再生・tar の一覧) の取得に要る接続の権限。 */
export type ContentCapability = 'preview' | 'archive'

export interface PreviewTarget {
  key: string
  /** tar の中のエントリなら、その tar の中のパス。 */
  entryPath?: string
}

export interface PreviewAccess {
  /** 本文の取得に要る権限。tar 自体と tar の中のエントリは archive、それ以外の単体ファイルは preview。 */
  contentCapability: ContentCapability
  /** 本文を取得できるか。音声なら再生できるか。 */
  content: boolean
  /** 音声の解析 (波形・形式) を見られるか。解析は本文と別の権限 (audioInfo) で通るので、再生できなくても見られる。 */
  audioInfo: boolean
}

/**
 * 接続の権限で、そのファイル (または tar の中のエントリ) のプレビューの何を見せられるか。
 * ドロワーとピン留めのカードで同じ判定を使い、同じファイルで出るものを揃える。
 */
export function previewAccess(target: PreviewTarget, capabilities: Capabilities): PreviewAccess {
  const { key, entryPath } = target
  const isEntry = entryPath != null
  const kind = isEntry ? classifyEntry(entryPath) : classify(key)
  const contentCapability: ContentCapability = isEntry || kind === 'archive' ? 'archive' : 'preview'
  return {
    contentCapability,
    content: capabilities[contentCapability],
    audioInfo: kind === 'audio' && capabilities.audioInfo,
  }
}

/**
 * 何か見せられるものがあるか。無ければ理由だけを出し、ピン留めもさせない
 * (留めても理由しか出ないカードが増えるだけなので)。行のメニューも同じ判定でピン留めを出し分ける。
 */
export function hasViewablePreview(access: PreviewAccess): boolean {
  return access.content || access.audioInfo
}

/** 一覧のファイルの行で、プレビューに見せられるものがあるか。無い行は押しても開かない。 */
export function canPreviewFile(key: string, capabilities: Capabilities): boolean {
  return hasViewablePreview(previewAccess({ key }, capabilities))
}
