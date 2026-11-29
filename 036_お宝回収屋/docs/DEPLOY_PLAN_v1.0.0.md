# v1.0.0 公開計画（未実行）

## 調査した配信構成

ローカルmain、originは `https://github.com/iwasaki00/browser-game.git`。ルートREADMEはGitHub Pagesの「main / root」配信を説明しており、ルートmenu.jsは `./036_お宝回収屋/dist/index.html` を参照する。ローカルに `.github/workflows` はない。GitHub側の現在のPages設定・公開履歴は今回照会していないため、実行前に所有者がSettings > Pagesで確認する。

Viteはbase `./`、通常dist/、debugモードdist-debug/。静的配信でViteサーバーは不要。

## 必要な公開対象

通常版は `036_お宝回収屋/dist/index.html`、同 `dist/assets/` 全ファイル、`dist/THIRD_PARTY_NOTICES.txt`。正確なファイル名・サイズ・SHA256は `release-final/artifacts.json` のdist項目を参照する。既存のルートindex.html・menu.js・style・ゲームアイコンなどのメニュー依存も維持する。ビルドのハッシュ名ファイルは新旧を混ぜず、一式で配信する。

dist-debug/は今回公開可否を決定しない。公開リポジトリに入れればPagesへのリンクを隠しても第三者が取得できる可能性がある。現在のブランチ配信ではフォルダーも配信対象となり得る。**同梱するか除外するかのユーザー承認が得られるまで公開しない。** 除外する場合は公開専用成果物/ブランチなどの方法を別途承認し、現行の開発成果物を勝手に削除しない。

ソースマップは両ビルド0。node_modules、検証用セーブ、測定ログ、制作元ファイル等は通常実行に不要。公開リポジトリ自体に置くものの可否と、Web配信対象の可否は別に確認する。

## 承認後に実施する手順

1. 最終チェックリスト・ファイル一覧・素材来歴/通知・DEBUG公開方針を所有者が確認する。
2. 既存公開版の一式と復帰先commitを記録し、実利用セーブをゲーム内JSONで退避する。復帰先の識別子は今回作成しない。
3. 承認された変更だけcommit・pushする。tag/Releaseが必要ならそれぞれ別途承認する。今回これらの操作は行わない。
4. Pagesの反映完了後、下記URLを通常タブ/プライベートタブで確認し、Console・Networkの404や外部通信を点検する。
5. 保存を保持した通常ブラウザでRC由来セーブが継続し、別プロファイルで新規開始できることを確認する。砂浜・川底・河原、洗浄・図鑑・バックアップも確認する。

## 公開後の確認先（予定URL、今回公開・疎通確認はしていない）

- メニュー: `https://iwasaki00.github.io/browser-game/`
- 通常版: `https://iwasaki00.github.io/browser-game/036_%E3%81%8A%E5%AE%9D%E5%9B%9E%E5%8F%8E%E5%B1%8B/dist/index.html`
- 通常版の `?debug=1` でDEBUGや∞ FNが開かないことを確認する。
- DEBUG同梱が承認された場合のみ、同じパスの `dist-debug/index.html` を確認する。

## ロールバックとセーブ保持

問題時は配信物一式を事前記録した前版へ戻す。過去のハッシュ名JS/CSS/PNGも揃えて戻し、ブラウザキャッシュを含め再確認する。セーブキー・saveVersionを変えず、サイトデータ削除を案内しない。今回のVersion更新には形式変更がない。JSON復元はその時点へ進行が戻るため、現在のJSONも別途退避してから実施する。GitHubの履歴を書き換えるforce pushはこの計画に含めない。
