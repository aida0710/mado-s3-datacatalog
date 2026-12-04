// ユーザーID（ログインID）の決まり。APIの検証と、画面の入力欄のpattern属性で同じ文字列を使う。
// ブラウザはpattern属性をvフラグの正規表現として読み、文字クラスの中のエスケープしていない - を
// 不正として属性ごと無視する。そのため - は \- と書く。
export const USERNAME_PATTERN = String.raw`[A-Za-z0-9][A-Za-z0-9_.\-]{0,63}`
