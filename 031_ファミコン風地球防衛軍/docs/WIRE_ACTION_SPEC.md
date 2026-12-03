# WIRE ACTION試作仕様

1.3.0-E1でM01・M02の地上3兵科へ適用した。[通常キャンペーンの仕様](WIRE_CAMPAIGN_M01_M02.md)。

1.3.0-Dの兵科補正と計測は[CLASS WIRE SYSTEM](CLASS_WIRE_SYSTEM.md)を参照。

現行Cの操作補助は[WIRE_TECHNIQUE.md](WIRE_TECHNIQUE.md)、方式の基準値は[WIRE_PHYSICS_MODES.md](WIRE_PHYSICS_MODES.md)。以下はA-BASELINEの基準仕様。

[操作・パラメータ・物理・制限](WIRE_ACTION_LAB.md)を現行仕様とする。1.3.0-AはLAB専用で通常8ミッションへ適用しない。

上入力立上り→25ms方向確定→最大180pxまで飛翔→地形交差で固定→上保持で巻取り継続。失敗は回収し、同じ上保持で再発射しない。接続中Space/JUMP立上りで解除し速度100%維持。上入力を離すまで再発射は禁止。左右方向は武器照準とは独立。

後続：実機スライド入力の確認、谷・連続天井通過のQA、衝突と距離拘束の反復解法、最小距離・伸縮時の調整。兵科別性能・3方式比較・既存ミッション導入・ボスや移動足場への接続・ロープ攻撃は対象外。
