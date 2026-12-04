-- 1 件も数えないうちに一覧の取得に失敗した走査は、これまで「途中まで」の成功 (done・partial・0 件) として
-- 残していた。今は走査の失敗 (error) にしているので、残っている行も失敗に移す。
-- done のまま残すと、最後に成功した走査として、空のディレクトリ・費用 0 の見積もりに出続けるため。
-- 失敗の理由は残っていないので、文は理由の無いものにする。
UPDATE jobs
   SET status = 'error',
       result = NULL,
       error = 'the scan stopped before counting any object'
 WHERE kind = 'storage.scan'
   AND status = 'done'
   AND result->>'partial' = 'true'
   AND result->>'objectCount' = '0';
