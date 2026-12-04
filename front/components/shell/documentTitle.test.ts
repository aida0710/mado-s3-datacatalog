import { describe, expect, it } from 'vitest'
import { setLocale } from '../../i18n/locale'
import { documentTitle } from './documentTitle'

function titleOf(path: string): string {
  const url = new URL(path, 'http://localhost')
  return documentTitle({ pathname: url.pathname, search: url.search })
}

describe('ブラウザのタブの名前', () => {
  it('ディレクトリでは、今いるディレクトリ・バケットの順に並べ、製品名を後ろに付ける', () => {
    expect(titleOf('/storage/c1/audio-datasets/raw/samples/')).toBe('samples — audio-datasets | mado S3 Data Catalog')
  })

  it('バケットの直下ではバケットの名前だけを出す', () => {
    expect(titleOf('/storage/c1/audio-datasets/')).toBe('audio-datasets | mado S3 Data Catalog')
  })

  it('URL に符号化された名前は読める形に戻す', () => {
    expect(titleOf('/storage/c1/example-bucket/%E9%9F%B3%E5%A3%B0%20data/')).toBe('音声 data — example-bucket | mado S3 Data Catalog')
  })

  it('プレビューを開いていても、一覧のディレクトリの名前にする', () => {
    expect(titleOf('/storage/c1/example-bucket/raw/?preview=raw%2Fa.wav')).toBe('raw — example-bucket | mado S3 Data Catalog')
  })

  it('バケットの一覧と、容量メトリクス・タグ検索の画面は Storage の中の画面として出す', () => {
    expect(titleOf('/storage')).toBe('Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/')).toBe('Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/?view=capacity')).toBe('バケット容量メトリクス — Storage | mado S3 Data Catalog')
    expect(titleOf('/storage/c1/?view=tags')).toBe('タグ検索 — Storage | mado S3 Data Catalog')
  })

  it('README の編集では、編集している場所を後ろに足す', () => {
    expect(titleOf('/storage/c1/edit-readme/example-bucket/docs/')).toBe('READMEを編集 — docs — example-bucket | mado S3 Data Catalog')
  })

  it('Settings のタブは、タブ・Settings の順に並べる', () => {
    expect(titleOf('/settings/connections')).toBe('Connections — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/connections/new')).toBe('Connections — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/account')).toBe('Account — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/users')).toBe('Users — Access — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/tokens')).toBe('Access Tokens — Access — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/audit')).toBe('Audit — Access — Settings | mado S3 Data Catalog')
  })

  it('無いページは「ページが見つかりません」にする', () => {
    expect(titleOf('/storagex')).toBe('ページが見つかりません | mado S3 Data Catalog')
    expect(titleOf('/settings/unknown')).toBe('ページが見つかりません — Settings | mado S3 Data Catalog')
    expect(titleOf('/settings/access/unknown')).toBe('ページが見つかりません — Settings | mado S3 Data Catalog')
  })

  it('英語の画面では区分の名前を英語で出す', () => {
    setLocale('en')
    expect(titleOf('/storage/c1/?view=capacity')).toBe('Bucket capacity metrics — Storage | mado S3 Data Catalog')
    expect(titleOf('/unknown')).toBe('Page not found | mado S3 Data Catalog')
  })
})
