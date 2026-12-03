---
description: ディレクトリのREADMEを書く。Markdown編集と履歴。
---

# データのそばにREADMEを残す

ディレクトリの説明は **S3 README** に書きます。Markdownに対応し、編集履歴を確認できます。

## ディレクトリのREADMEを書く

Storageで対象のディレクトリを開き、READMEの見出しの右にある **編集**（鉛筆のボタン）を押します。まだREADMEがなければ **作成**（＋のボタン）から書けます。内容・ファイル形式・処理条件・利用上の注意などを記録してください。

<Screenshot src="/screenshots/storage-directory.png" alt="ファイル一覧の上に表示されたS3 README" caption="そのディレクトリの説明を、ファイルを開く前に読めます。" />

<Screenshot src="/screenshots/readme-edit.png" alt="ファイル一覧とMarkdownエディタを並べたREADME編集画面" caption="左側のファイルを本文へ挿入しながら、Markdownを編集できます。" />

READMEの本文はS3に書き戻します。そのため、書き込み可能な接続と、**README の編集** が許可された設定が必要です。

## 履歴から変更を確認する

**履歴** を押すと、編集者・編集時刻・過去の本文を確認できます。編集時の名前はAccountで設定した署名です。編集画面では名前を変更できません。署名はアカウントに保存され、ブラウザを変えても同じ名前を使います。

<Screenshot src="/screenshots/readme-history.png" alt="READMEの編集履歴を表示した画面" caption="更新の経緯を確認したいときは履歴を開きます。" />
