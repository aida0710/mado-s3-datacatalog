// 同じ取得を共有し、最後の利用者が離れたときだけ上流を中断する。
export class RequestQueueFullError extends Error {
  constructor() { super('request queue is full'); this.name = 'RequestQueueFullError' }
}

interface PendingRequest<T> {
  controller: AbortController
  promise: Promise<T>
  subscribers: Set<symbol>
  /** この取得を始めた人。相乗りした人は数えない。 */
  owner: string | undefined
}

// 上流を止めずに無制限の異なる取得を溜めない。
const MAX_PENDING_REQUESTS = 64
// 1人が始められる異なる取得の上限。全体の枠を1人で埋めて、ほかの人の要求を断らせないため、
// 全体の4分の1にする。
export const MAX_PENDING_REQUESTS_PER_OWNER = MAX_PENDING_REQUESTS / 4

export class SharedRequests<T> {
  private readonly pending = new Map<string, PendingRequest<T>>()

  /** owner を渡すと、その人が始める異なる取得を MAX_PENDING_REQUESTS_PER_OWNER までにする。 */
  run({ key, owner, signal, load }: {
    key: string
    owner?: string
    signal?: AbortSignal
    load: (signal: AbortSignal) => Promise<T>
  }): Promise<T> {
    signal?.throwIfAborted()
    let request = this.pending.get(key)
    if (!request) {
      if (this.pending.size >= MAX_PENDING_REQUESTS) throw new RequestQueueFullError()
      if (owner !== undefined && this.pendingCountOf(owner) >= MAX_PENDING_REQUESTS_PER_OWNER) {
        throw new RequestQueueFullError()
      }
      const controller = new AbortController()
      const created: PendingRequest<T> = {
        controller, subscribers: new Set(), owner,
        promise: Promise.resolve().then(() => load(controller.signal)).finally(() => {
          if (this.pending.get(key) === created) this.pending.delete(key)
        }),
      }
      this.pending.set(key, created)
      request = created
    }
    const shared = request
    const subscriber = Symbol()
    shared.subscribers.add(subscriber)
    return new Promise<T>((resolve, reject) => {
      const leave = (): void => {
        signal?.removeEventListener('abort', abort)
        shared.subscribers.delete(subscriber)
      }
      const abort = (): void => {
        leave()
        if (shared.subscribers.size === 0) {
          if (this.pending.get(key) === shared) this.pending.delete(key)
          shared.controller.abort(signal?.reason)
        }
        reject(signal?.reason)
      }
      signal?.addEventListener('abort', abort, { once: true })
      shared.promise.then(value => { leave(); resolve(value) }, error => { leave(); reject(error) })
    })
  }

  private pendingCountOf(owner: string): number {
    let count = 0
    for (const request of this.pending.values()) if (request.owner === owner) count++
    return count
  }
}
