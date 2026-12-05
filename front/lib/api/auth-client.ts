import type { z } from 'zod'
import { isApiError, isUnauthorizedError, jsonRequestInit } from '@mado/design-system/http'
import { AuthConfig, AuthUser, AuthUserResponse, LogoutResult } from '../../../api/shared/schemas/auth'
import { OkResult } from './types'
import { requestApi, requestAuthApi } from './http'

export interface ProfileInput {
  displayName: string
  username: string
  signatureName: string
}

export interface PasswordChangeInput {
  currentPassword: string
  newPassword: string
}

/** /api/auth/me で確かめた、今の session。 */
export interface CheckedSession {
  /** 今の session の User。session が無い・切れていれば null。 */
  user: z.infer<typeof AuthUser> | null
  /**
   * User を無効にされて session が止まったときの API の文。ログイン画面でそのまま出し、
   * 打ち間違いではなく管理者に有効にしてもらう必要があると伝える。
   */
  accountDisabledMessage: string | null
}

// ログインと自分のアカウント（/api/auth）。ログイン・sessionの確認・ログアウトは401を自分で扱うので
// requestAuthApi、ログインした後の変更はsessionの後ろにあるのでrequestApiを使う。
export const authClient = {
  config: () => requestAuthApi('/api/auth/config', AuthConfig),

  currentSession: async (): Promise<CheckedSession> => {
    try {
      return { user: (await requestAuthApi('/api/auth/me', AuthUserResponse)).user, accountDisabledMessage: null }
    } catch (failure) {
      if (!isApiError(failure) || !isUnauthorizedError(failure)) throw failure
      return { user: null, accountDisabledMessage: failure.code === 'account_disabled' ? failure.message : null }
    }
  },

  login: (identifier: string, password: string) =>
    requestAuthApi('/api/auth/local/login', AuthUserResponse, jsonRequestInit('POST', { identifier, password })),

  logout: () => requestAuthApi('/api/auth/logout', LogoutResult, jsonRequestInit('POST')),

  updateProfile: (input: ProfileInput) => requestApi('/api/auth/profile', AuthUserResponse, jsonRequestInit('PUT', input)),

  changePassword: (input: PasswordChangeInput) =>
    requestApi('/api/auth/change-password', OkResult, jsonRequestInit('POST', input)),
}
