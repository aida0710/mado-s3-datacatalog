/**
 * 入力のたびに一覧や検索を API に頼む欄で、打ち終わるのを待つ時間。
 * 1 文字ごとに上流の S3 や DB を叩かず、打ち終えてから待たされたと感じない長さにしている。
 */
export const SEARCH_INPUT_DEBOUNCE_MS = 250
