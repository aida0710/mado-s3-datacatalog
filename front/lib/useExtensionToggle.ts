import { useState } from 'react'
import { fileExtension } from './fileExtension'

function readChoices(storageKey: string): Record<string, boolean> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    if (!stored || typeof stored !== 'object') return {}
    return Object.fromEntries(Object.entries(stored).filter(([, value]) => typeof value === 'boolean'))
  } catch {
    // localStorage が使えない・壊れた値: 覚えていないものとして扱う。
    return {}
  }
}

function storedChoice(storageKey: string, extension: string): boolean {
  const choices = readChoices(storageKey)
  // 自身のキーだけを引く ("x.constructor" のような名前で Object のメンバーを読まない)。
  return Object.hasOwn(choices, extension) && choices[extension] === true
}

function writeChoice({ storageKey, extension, on }: { storageKey: string; extension: string; on: boolean }): void {
  try {
    const choices = readChoices(storageKey)
    choices[extension] = on
    localStorage.setItem(storageKey, JSON.stringify(choices))
  } catch {
    // 保存できなくても、この画面の中では切り替わる。
  }
}

/**
 * プレビューの切り替え (折り返しなど) を拡張子ごとに覚える。同じ種類のファイルは、次に開いたときも
 * 同じ見え方にする (長い 1 行の .json を開くたびに折り返しを押し直させない)。
 */
export function useExtensionToggle({ storageKey, fileName }: { storageKey: string; fileName: string }): {
  on: boolean
  toggle: () => void
} {
  // 「.JSON」と「.json」は同じ種類のファイルなので、小文字にそろえたものを覚えるキーにする。
  const extension = fileExtension(fileName).toLowerCase()
  // このプレビューで切り替えた値。別の拡張子のファイルに変わったら、保存した値を読み直す。
  const [picked, setPicked] = useState<{ extension: string; on: boolean } | null>(null)
  const on = picked?.extension === extension ? picked.on : storedChoice(storageKey, extension)
  return {
    on,
    toggle: () => {
      setPicked({ extension, on: !on })
      writeChoice({ storageKey, extension, on: !on })
    },
  }
}
