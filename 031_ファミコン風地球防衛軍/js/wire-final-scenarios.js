const menu=(label,help,variants)=>Object.freeze({label,help,variants:Object.freeze(variants)});
const variants=Object.freeze({
 TRANSPORT:['transport-1','transport-2'],
 B08:['PHASE1','PHASE2','PHASE3','CONTINUOUS'],
 PERFORMANCE:['GROUND','STATIC','TRANSPORT','BOSS','FINAL','CROWD','LAB200']
});
export const FINAL_CHECK_MENUS=Object.freeze({
 BASIC:menu('BASIC CONTROL','方向、斜め、連続入力、方向＋FIRE／JUMP、個別指解除、SW、画面回転。WINGではFLYとHOLDを確認します。',['M05']),
 STATIC:menu('STATIC WIRE','上と斜め上へ射出し、伸縮、振り子、FIRE、JUMP解除、空中再接続を確認します。',['COURSE01']),
 TRANSPORT:menu('M04 TRANSPORT','足場へ接続し、追従、伸縮、FIRE、解除、固定梁・別足場への再接続を確認します。',['transport-1','transport-2']),
 B04:menu('B04 BOSS BATTLE','左右外装への接続、伸縮、FIRE、解除、外装・固定梁への再接続を確認します。',['WEST','EAST']),
 B08:menu('B08 FINAL BATTLE','各形態への接続と解除を確認します。連続試験ではノードを破壊して正規に形態を進めます。',variants.B08),
 PERFORMANCE:menu('PERFORMANCE','計測したい状態を作ってから計測開始を押します。ウォームアップ後、前景・プレイ中のフレームを集計します。',variants.PERFORMANCE)
});
export const FINAL_VARIANT_LABELS=Object.freeze({
 GROUND:'A 通常地上戦',STATIC:'B 固定ワイヤー',TRANSPORT:'C 移動足場',BOSS:'D ボスワイヤー',
 FINAL:'E B08最終戦',CROWD:'F 敵100体・弾',LAB200:'G LAB敵200体',CONTINUOUS:'全3形態連続',
 WEST:'左外装 WEST',EAST:'右外装 EAST'
});
export const FINAL_DURATIONS=Object.freeze([3000,30000,60000]);
export const FINAL_CLASSED=Object.freeze(['RANGER','SCOUT','GUARDIAN','WING']);
export function validFinalCheck(choice){
 if(!choice||!Object.hasOwn(FINAL_CHECK_MENUS,choice.menu))return false;
 const {menu,variant,classId,assist,level=1}=choice;
 return FINAL_CHECK_MENUS[menu].variants.includes(variant)&&FINAL_CLASSED.includes(classId)&&typeof assist==='boolean'&&
  [1,2,3].includes(level)&&
  (classId!=='WING'||menu==='BASIC'||menu==='PERFORMANCE'&&['GROUND','CROWD','LAB200'].includes(variant));
}
