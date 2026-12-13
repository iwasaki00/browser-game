# RC2 iPhone Safari受入

PCで `npm run selftest -- --lan=<PCのプライベートIPv4>` を実行する。同じLAN上のiPhone Safariで表示されたURLを開き、横向きで **WIRE FINAL CHECK / 1.3.0-RC2** を確認する。試験用セーブはメモリ上に作られる。最後に結果を確定し、JSON保存またはコピーを選ぶ。HTTPで直接コピーが使えない場合は表示されたJSONを選択する。

| 場面 | 最低限の確認 | 前工程との対応 |
|---|---|---|
| BASIC CONTROL | 左右、斜め、方向＋FIRE、片指を先に離す。WINGでFLY/HOLD。PAUSEと再開、縦横の回転 | I1の入力と表示 |
| STATIC WIRE | 梁の真下から↑、斜め上で別の梁へ。上で巻取、下で繰出、左右で振り、着地点へ向かう途中でJUMP解除。外した直後の押し直しも試す | RC1-B操作感と固定アンカー |
| M04 TRANSPORT | transport-1とtransport-2の接続、追従、解除、固定梁への乗り継ぎ。端に寄った際にプレイヤーと接続点を確認 | F3B 2基と追従・圧迫 |
| B04 BOSS BATTLE | WESTとEASTで1回ずつ接続し、FIRE、解除。危険範囲と直前の印を確認 | F3C B04候補、防御と攻撃予兆 |
| B08 FINAL BATTLE | PHASE1〜3で接続、CONTINUOUSで形態切替と解除。終了後にリトライ | F3C B08候補、形態遷移と後続操作 |
| 見た目と音 | STATICまたはB04でLEVEL1〜3を同じ操作で比較。射出・接続・伸縮の音、ミュート、PAUSE時の停止、カメラ、操作方法の読みやすさ | RC1-A／Bの演出、UI |
| PERFORMANCE | LEVEL3のLAB200で試行を開始。ゲームに戻り前景のまま60秒。中断した場合は新しい試行で30秒も保存 | F3DとRC2の長時間性能 |

各行で成功・問題点・未実施を自己申告する。B04・B08は隔離試験でのみ接続可能。旧版の正式なF3D確認として要求された項目は、[F3Dの受入用ZIP](../reports/wire-action-rc1-a/f3d-acceptance-runtime.zip)の版識別子でも記録できる。

通常難易度の体感は、別途通常出撃で確認する。M01の基本戦闘、M03の沿岸、M04の輸送足場とB04、M08のボスを優先し、兵科、武器、AREA、最後の被弾、回避操作、結果を記録する。
