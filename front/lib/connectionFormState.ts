import { ALL_CAPABILITIES_ON } from './api/types'
import type {
  Capabilities,
  Capability,
  Connection,
  ConnectionBehaviorInput,
  ConnectionCheckInput,
  ConnectionCreateInput,
  ConnectionPricingInput,
  ConnectionUpdateInput,
  ListObjectsVersion,
  Provider,
  StorageClassKey,
} from './api/types'
import type { PlainMessageKey } from '../i18n/plainMessageKey'
import { CAPABILITY_UI } from '../i18n/connectionOptions'

// 接続フォームの状態と、それを API の入力へ変換する純粋ロジック。
// 画面 (ConnectionForm) はここを呼ぶだけで、差分の計算をしない。

/** 容量の入力単位。表示 (fmtSize) と同じ 1024 系の TiB で扱う。 */
export const TIB = 1024 ** 4

/** 欄の下に誤りを出す入力欄。並びは画面の上からの順で、最初の誤りへ移るのに使う。 */
export const VALIDATED_FIELDS = [
  'name', 'endpoint', 'region', 'accessKeyId', 'secretAccessKey', 'listCacheTtlSec',
  'pricingReadMbps', 'pricingWriteMbps', 'pricingInstability', 'pricingCapacityTb', 'pricingStoragePerGbMonth',
] as const
export type ValidatedField = typeof VALIDATED_FIELDS[number]
/** 欄ごとの誤り。文ではなくカタログの項目で持ち、表示の言語を切り替えても出し直せるようにする。 */
export type FieldErrors = Partial<Record<ValidatedField, PlainMessageKey>>

export interface FormState {
  name: string
  endpoint: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
  listObjectsVersion: ListObjectsVersion
  /** 利用者が選んだ値。前提の操作が切れている間も覚えておき、戻したときに元へ戻す。
   *  保存するのは effectiveCapabilities (画面に見えている値)。 */
  capabilities: Capabilities
  visibilityMode: 'public' | 'whitelist'
  allowedUserIds: string[]
  /** 配下の走査を許可するか。 */
  scanEnabled: boolean
  scanPageSize: 100 | 250 | 500 | 1000
  capacityMetricsEnabled: boolean
  // 数の欄は入力欄の文字のまま持つ。空欄を 0 に変えると、消しただけなのに 0 で保存しようとするため。
  /** 一覧キャッシュの保持秒数。 */
  listCacheTtlSec: string
  /** connection配下の全bucketに適用する容量計測設定。 */
  capacityTrackingEnabled: boolean
  capacityTrackingIntervalSeconds: number
  // ── 転送見積もり (spec: 2026-08-22-transfer-estimate-design.md) ──
  // 単価の手動上書き (cost.*) は API にはあるが、ここには出していない。
  // カタログに載っているリージョンなら触る必要が無いため。
  /** '' = エンドポイントから自動判定。 */
  pricingProvider: Provider | ''
  pricingStorageClass: StorageClassKey
  /** 帯域と不安定さの '' は、プロバイダの既定に従う (新しい接続ではプロバイダがまだ決まらない)。 */
  pricingReadMbps: string
  pricingWriteMbps: string
  /** '' = 未設定 (容量の警告を出さない)。単位は TiB。 */
  pricingCapacityTb: string
  pricingInstability: string
  /** '' = カタログに従う。料金 API の無いプロバイダで実契約単価を入れる用。 */
  pricingStoragePerGbMonth: string
  showSecret: boolean
  saving: boolean
  error: string | null
  fieldErrors: FieldErrors
}

export type FieldName = Exclude<keyof FormState, 'saving' | 'error' | 'fieldErrors' | 'capabilities' | 'allowedUserIds'>

export type Action =
  | { type: 'setField'; field: FieldName; value: FormState[FieldName] }
  | { type: 'toggleCapability'; cap: Capability; value: boolean }
  | { type: 'toggleAllowedUser'; userId: string; value: boolean }
  | { type: 'clearAllowedUsers' }
  | { type: 'startSave' }
  | { type: 'saveFailed'; error: string }
  | { type: 'saveDone' }
  | { type: 'setFieldErrors'; fieldErrors: FieldErrors }

export function reducer(state: FormState, action: Action): FormState {
  switch (action.type) {
    case 'setField': {
      // 直し始めた欄の誤りは消す (直したのに赤いままだと、まだ違うのかと迷う)。
      const fieldErrors = { ...state.fieldErrors }
      delete fieldErrors[action.field as ValidatedField]
      return { ...state, [action.field]: action.value, fieldErrors }
    }
    case 'toggleCapability':
      return { ...state, capabilities: { ...state.capabilities, [action.cap]: action.value } }
    case 'toggleAllowedUser': {
      const allowedUserIds = action.value
        ? [...new Set([...state.allowedUserIds, action.userId])].sort()
        : state.allowedUserIds.filter(id => id !== action.userId)
      return { ...state, allowedUserIds }
    }
    case 'clearAllowedUsers':
      return { ...state, allowedUserIds: [] }
    case 'startSave':
      return { ...state, saving: true, error: null }
    case 'saveFailed':
      return { ...state, saving: false, error: action.error }
    case 'saveDone':
      return { ...state, saving: false }
    case 'setFieldErrors':
      return { ...state, fieldErrors: action.fieldErrors }
  }
}

export function initialState(current: Connection | null): FormState {
  return {
    name: current ? current.name : '',
    endpoint: current ? current.endpoint : '',
    region: current ? current.region : 'auto',
    accessKeyId: '',
    secretAccessKey: '',
    forcePathStyle: current ? current.forcePathStyle : true,
    listObjectsVersion: current ? current.listObjectsVersion : 'v2',
    capabilities: current ? current.capabilities : ALL_CAPABILITIES_ON,
    visibilityMode: current ? current.visibility.mode : 'public',
    allowedUserIds: current ? current.visibility.allowedUsers.map(user => user.id).sort() : [],
    scanEnabled: current ? current.scanEnabled : true,
    scanPageSize: current ? current.scanPageSize : 1000,
    capacityMetricsEnabled: current ? current.capacityMetricsEnabled : true,
    listCacheTtlSec: String(current ? current.listCacheTtlSec : 86400),
    capacityTrackingEnabled: current ? current.capacityTracking.enabled : false,
    capacityTrackingIntervalSeconds: current ? current.capacityTracking.intervalSeconds : 86400,
    pricingProvider: current?.pricing.providerExplicit ? current.pricing.provider : '',
    pricingStorageClass: current?.pricing.storageClass ?? 'STANDARD',
    pricingReadMbps: current ? String(current.pricing.readMbps) : '',
    pricingWriteMbps: current ? String(current.pricing.writeMbps) : '',
    pricingCapacityTb: current?.pricing.capacityBytes != null
      ? String(Math.round((current.pricing.capacityBytes / TIB) * 10) / 10)
      : '',
    pricingInstability: current ? String(current.pricing.instability) : '',
    pricingStoragePerGbMonth: current?.pricing.storagePerGbMonth != null ? String(current.pricing.storagePerGbMonth) : '',
    showSecret: false,
    saving: false,
    error: null,
    fieldErrors: {},
  }
}

// ── 選択肢の前提 ───────────────────────────────────────────────────────
// 前提の操作が切れていると、その下の操作は使えない。一覧が切れていれば何も見られず、
// 音声情報が無ければスペクトログラムも出せず、README は読めなければ編集できない (API も 400)。
export const CAPABILITY_PREREQUISITE: Partial<Record<Capability, Capability>> = {
  preview: 'list',
  download: 'list',
  archive: 'list',
  audioInfo: 'list',
  audioSpectrogram: 'audioInfo',
  readmeRead: 'list',
  readmeWrite: 'readmeRead',
}

/** 前提の操作をたどった深さ。一覧 (0) の下に各操作 (1)、その下に音声のスペクトログラムなど (2)。 */
export function capabilityDepth(key: Capability): number {
  const prerequisite = CAPABILITY_PREREQUISITE[key]
  return prerequisite === undefined ? 0 : capabilityDepth(prerequisite) + 1
}

/** 前提のうち、いちばん上でオフになっている操作。前提がどれもオンなら null で、その操作は選べる。 */
export function blockingPrerequisite(capabilities: Capabilities, key: Capability): Capability | null {
  const prerequisite = CAPABILITY_PREREQUISITE[key]
  if (prerequisite === undefined) return null
  return blockingPrerequisite(capabilities, prerequisite) ?? (capabilities[prerequisite] ? null : prerequisite)
}

/** 画面に見えている (= 保存する) 権限。前提が切れている操作はオフ。 */
export function effectiveCapabilities(capabilities: Capabilities): Capabilities {
  const effective = { ...capabilities }
  for (const { key } of CAPABILITY_UI) {
    effective[key] = capabilities[key] && blockingPrerequisite(capabilities, key) === null
  }
  return effective
}

/** 画面に見えている (= 保存する) 走査と計測の設定。容量の計測は走査に、定期計測は計測に乗る。 */
export function effectiveBehavior(state: Pick<FormState, 'scanEnabled' | 'capacityMetricsEnabled' | 'capacityTrackingEnabled'>) {
  const capacityMetricsEnabled = state.scanEnabled && state.capacityMetricsEnabled
  return {
    scanEnabled: state.scanEnabled,
    capacityMetricsEnabled,
    capacityTrackingEnabled: capacityMetricsEnabled && state.capacityTrackingEnabled,
  }
}

// ── 入力の検証 ─────────────────────────────────────────────────────────
const HTTP_URL = /^https?:\/\/\S/i

/** 空欄なら null、そうでなければ数。数として読めない文字は NaN。 */
function optionalNumber(text: string): number | null {
  return text.trim() === '' ? null : Number(text)
}

/** 送信前に画面側で弾く誤りを、欄ごとに全部返す。空なら送ってよい。 */
export function validateForm(state: FormState, isEdit: boolean): FieldErrors {
  const errors: FieldErrors = {}
  if (!state.name.trim()) errors.name = 'common.enterAName'
  if (!state.endpoint.trim()) errors.endpoint = 'connectionFormState.enterAnEndpoint'
  else if (!HTTP_URL.test(state.endpoint.trim())) errors.endpoint = 'connectionFormState.endpointMustStartWithHttp'
  if (!state.region.trim()) errors.region = 'connectionFormState.enterARegion'
  if (!isEdit) {
    if (!state.accessKeyId.trim()) errors.accessKeyId = 'connectionFormState.enterAnAccessKeyId'
    if (!state.secretAccessKey) errors.secretAccessKey = 'connectionFormState.enterASecretAccessKey'
  }
  const ttl = optionalNumber(state.listCacheTtlSec)
  if (ttl === null || !Number.isInteger(ttl) || ttl < 1) errors.listCacheTtlSec = 'connectionFormState.enterAPositiveInteger'

  // 見積もりの欄は空欄を「既定に従う」とし、入れた値だけを API と同じ範囲で確かめる。
  const positiveOrBlank = (text: string) => {
    const value = optionalNumber(text)
    return value === null || (Number.isFinite(value) && value > 0)
  }
  const zeroOrMoreOrBlank = (text: string) => {
    const value = optionalNumber(text)
    return value === null || (Number.isFinite(value) && value >= 0)
  }
  if (!positiveOrBlank(state.pricingReadMbps)) errors.pricingReadMbps = 'connectionFormState.enterAPositiveNumberOrLeaveBlank'
  if (!positiveOrBlank(state.pricingWriteMbps)) errors.pricingWriteMbps = 'connectionFormState.enterAPositiveNumberOrLeaveBlank'
  if (!zeroOrMoreOrBlank(state.pricingInstability)) errors.pricingInstability = 'connectionFormState.enterZeroOrMoreOrLeaveBlank'
  if (!positiveOrBlank(state.pricingCapacityTb)) errors.pricingCapacityTb = 'connectionFormState.enterAPositiveNumberOrLeaveBlank'
  if (!zeroOrMoreOrBlank(state.pricingStoragePerGbMonth)) {
    errors.pricingStoragePerGbMonth = 'connectionFormState.enterZeroOrMoreOrLeaveBlank'
  }
  return errors
}

/** 誤りのうち画面でいちばん上の欄。そこへ移って直してもらう。 */
export function firstInvalidField(errors: FieldErrors): ValidatedField | null {
  return VALIDATED_FIELDS.find(field => errors[field] !== undefined) ?? null
}

// ── API の入力への変換 ─────────────────────────────────────────────────

/** 走査・計測・一覧キャッシュのうち、元の状態から変わったものだけ。 */
function behaviorChanges(state: FormState, baseline: FormState): ConnectionBehaviorInput {
  const changes: ConnectionBehaviorInput = {}
  const now = effectiveBehavior(state)
  const before = effectiveBehavior(baseline)
  if (now.scanEnabled !== before.scanEnabled) changes.scanEnabled = now.scanEnabled
  if (state.scanPageSize !== baseline.scanPageSize) changes.scanPageSize = state.scanPageSize
  if (now.capacityMetricsEnabled !== before.capacityMetricsEnabled) {
    changes.capacityMetricsEnabled = now.capacityMetricsEnabled
  }
  if (state.listCacheTtlSec !== baseline.listCacheTtlSec) changes.listCacheTtlSec = Number(state.listCacheTtlSec)
  if (now.capacityTrackingEnabled !== before.capacityTrackingEnabled
      || state.capacityTrackingIntervalSeconds !== baseline.capacityTrackingIntervalSeconds) {
    changes.capacityTracking = {
      enabled: now.capacityTrackingEnabled,
      intervalSeconds: state.capacityTrackingIntervalSeconds,
    }
  }
  return changes
}

/**
 * 見積もり設定のうち、元の状態から変わったものだけ。**null は「既定に戻す」** (API 側で行を消す) で、
 * 未指定の「触らない」とは別物なので、自動判定や既定に戻したいときは null を明示的に送る。
 */
function pricingChanges(state: FormState, baseline: FormState): ConnectionPricingInput {
  const pricing: ConnectionPricingInput = {}
  if (state.pricingProvider !== baseline.pricingProvider) {
    pricing.provider = state.pricingProvider === '' ? null : state.pricingProvider
  }
  if (state.pricingStorageClass !== baseline.pricingStorageClass) pricing.storageClass = state.pricingStorageClass
  if (state.pricingReadMbps !== baseline.pricingReadMbps) pricing.readMbps = optionalNumber(state.pricingReadMbps)
  if (state.pricingWriteMbps !== baseline.pricingWriteMbps) pricing.writeMbps = optionalNumber(state.pricingWriteMbps)
  if (state.pricingInstability !== baseline.pricingInstability) {
    pricing.instability = optionalNumber(state.pricingInstability)
  }
  if (state.pricingCapacityTb !== baseline.pricingCapacityTb) {
    const capacityTb = optionalNumber(state.pricingCapacityTb)
    pricing.capacityBytes = capacityTb === null ? null : Math.round(capacityTb * TIB)
  }
  if (state.pricingStoragePerGbMonth !== baseline.pricingStoragePerGbMonth) {
    pricing.storagePerGbMonth = optionalNumber(state.pricingStoragePerGbMonth)
  }
  return pricing
}

/** 見積もりの単価に効く選択 (プロバイダ・ストレージクラス・単価の上書き) を、保存済みの設定から変えたか。 */
export function changesPricingRates(state: FormState, current: Connection): boolean {
  const pricing = pricingChanges(state, initialState(current))
  return 'provider' in pricing || 'storageClass' in pricing || 'storagePerGbMonth' in pricing
}

/** 新しい接続。走査・計測・見積もりは既定から変えたものだけを送り、残りは API の既定に任せる。 */
export function toCreateInput(state: FormState): ConnectionCreateInput {
  const defaults = initialState(null)
  const pricing = pricingChanges(state, defaults)
  return {
    name: state.name.trim(),
    endpoint: state.endpoint.trim(),
    region: state.region.trim(),
    accessKeyId: state.accessKeyId.trim(),
    secretAccessKey: state.secretAccessKey,
    forcePathStyle: state.forcePathStyle,
    listObjectsVersion: state.listObjectsVersion,
    capabilities: effectiveCapabilities(state.capabilities),
    visibility: { mode: state.visibilityMode, allowedUserIds: state.allowedUserIds },
    ...behaviorChanges(state, defaults),
    ...(Object.keys(pricing).length > 0 ? { pricing } : {}),
  }
}

/** 現在の接続と比べて変わった項目だけを入れた更新入力。何も変わっていなければ {}。 */
export function toUpdateInput(state: FormState, current: Connection): ConnectionUpdateInput {
  const {
    name, endpoint, region, accessKeyId, secretAccessKey,
    forcePathStyle, listObjectsVersion, visibilityMode, allowedUserIds,
  } = state
  const input: ConnectionUpdateInput = {}
  if (name.trim() !== current.name) input.name = name.trim()
  if (endpoint.trim() !== current.endpoint) input.endpoint = endpoint.trim()
  if (region.trim() !== current.region) input.region = region.trim()
  if (forcePathStyle !== current.forcePathStyle) input.forcePathStyle = forcePathStyle
  if (listObjectsVersion !== current.listObjectsVersion) input.listObjectsVersion = listObjectsVersion
  // 権限も差分。変えたトグルだけ送る (API 側も差分更新)。
  const capabilities = effectiveCapabilities(state.capabilities)
  const capabilityChanges: Partial<Capabilities> = {}
  for (const { key } of CAPABILITY_UI) {
    if (capabilities[key] !== current.capabilities[key]) capabilityChanges[key] = capabilities[key]
  }
  if (Object.keys(capabilityChanges).length > 0) input.capabilities = capabilityChanges
  const currentAllowedUserIds = current.visibility.allowedUsers.map(user => user.id).sort()
  const allowedUsersChanged = allowedUserIds.length !== currentAllowedUserIds.length
    || allowedUserIds.some((id, index) => id !== currentAllowedUserIds[index])
  if (visibilityMode !== current.visibility.mode || allowedUsersChanged) {
    input.visibility = { mode: visibilityMode, allowedUserIds }
  }
  const baseline = initialState(current)
  Object.assign(input, behaviorChanges(state, baseline))
  const pricing = pricingChanges(state, baseline)
  if (Object.keys(pricing).length > 0) input.pricing = pricing

  if (accessKeyId.trim()) input.accessKeyId = accessKeyId.trim()
  if (secretAccessKey) input.secretAccessKey = secretAccessKey
  return input
}

/** 保存していない変更があるか。離れる前に確かめるのに使う。 */
export function hasUnsavedChanges(state: FormState, current: Connection | null): boolean {
  if (current) return Object.keys(toUpdateInput(state, current)).length > 0
  return JSON.stringify(toCreateInput(state)) !== JSON.stringify(toCreateInput(initialState(null)))
}

/** 接続の確認 (ListBuckets) に使う値。編集で鍵を空のままにしたら、保存済みの鍵で試す。 */
export function toCheckInput(state: FormState, current: Connection | null): ConnectionCheckInput {
  return {
    ...(current ? { connectionId: current.id } : {}),
    endpoint: state.endpoint.trim(),
    region: state.region.trim(),
    ...(state.accessKeyId.trim() ? { accessKeyId: state.accessKeyId.trim() } : {}),
    ...(state.secretAccessKey ? { secretAccessKey: state.secretAccessKey } : {}),
    forcePathStyle: state.forcePathStyle,
  }
}

/** 保存の前に接続を確かめるか。新しい接続と、つなぎ方 (エンドポイント・リージョン・鍵・Path-style) を変えたとき。 */
export function changesConnectionTarget(state: FormState, current: Connection | null): boolean {
  if (!current) return true
  const input = toUpdateInput(state, current)
  return ['endpoint', 'region', 'accessKeyId', 'secretAccessKey', 'forcePathStyle'].some(key => key in input)
}
