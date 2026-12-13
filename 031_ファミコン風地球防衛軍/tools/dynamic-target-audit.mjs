import {writeFileSync} from 'node:fs';
import {MISSION_AREAS,VERSION,WORLD} from '../js/data.js';
import {M02} from '../js/mission02.js';
import {M03} from '../js/mission03.js';
import {M04} from '../js/mission04.js';
import {M05} from '../js/mission05.js';
import {M06} from '../js/mission06.js';
import {M07} from '../js/mission07.js';
import {M08} from '../js/mission08.js';
import {REAL_BOSS_ANCHORS} from '../js/boss-anchor.js';
import {CAMPAIGN_MOVING_PLATFORMS} from '../js/wire.js';

const protectedAreas={
 M01:{3:['必須中ボス境界']},
 M02:{3:['上下分岐の隔壁・増殖巣'],5:['中央巣穴・弱点']},
 M03:{3:['対空砲台'],4:['水面・岸壁の落下復帰'],5:['触手・波・露出コア']},
 M04:{5:['必須砲台・発生装置・コア']},
 M05:{4:['制御装置・ハッチ'],5:['必須装置・コア']},
 M06:{2:['脈動壁'],3:['体液流'],4:['神経ノード'],5:['停止ノード・コア']},
 M07:{3:['可変隔壁'],4:['必須防衛装置'],5:['必須装置・コア']},
 M08:{3:['必須制御網'],4:['演出開始境界'],5:['防御ノード・形態遷移・コア・崩壊']}
};
const missions=[{id:'M01',areas:MISSION_AREAS,world:WORLD},M02,M03,M04,M05,M06,M07,M08];
const f3b=VERSION==='1.3.0-F3B',f3a2=VERSION.startsWith('1.3.0-F3A2');
const areas=missions.flatMap((mission,i)=>mission.areas.map(({x,name},index)=>{
 const end=mission.areas[index+1]?.x??mission.world.width;
 const number=index+1;
 const candidates=(mission.movers??[]).filter(p=>p.x>=x&&p.x<end).map(p=>({
  id:p.id,kind:'MOVING_PLATFORM',x:p.x,y:p.y,axis:p.axis??'x',width:p.w,height:p.h,
  travel:p.travel,speed:p.speed,phase:'F3B',
  status:f3b&&CAMPAIGN_MOVING_PLATFORMS[mission.id]?.[number]?.includes(p.id)?'READY':mission.id==='M04'?'CONDITIONAL':'NOT TESTED',
  concern:mission.id==='M04'?(f3b?'個別の無敵なし安全性、同一出撃、PC実ブラウザを確認。F3BのiPhone実機は未確認。':
   f3a2?'3兵科とも同一出撃の接地往復とボス撃破を確認。無敵なし・実地形の動的圧迫、落下復帰の連続条件が残る':'往復・連続乗継・圧迫・復帰・実戦入力'):'設置武器の追従・必須装置の短絡・圧迫・復帰'
 }));
 if(number===5)candidates.push({
  id:'B-0'+(i+1),kind:'BOSS_PART',phase:'F3C',
  status:REAL_BOSS_ANCHORS[mission.id]?'CONDITIONAL':'UNSUPPORTED',
  parts:REAL_BOSS_ANCHORS[mission.id]?[{id:'WEST',status:'CONDITIONAL'},{id:'EAST',status:'CONDITIONAL'}]:[],
  concern:REAL_BOSS_ANCHORS[mission.id]?'実戦中の接続更新・解除・撃破順・地上経路・難易度':'全フレームで不透明な安全矩形を確認できない'
 });
 const excluded=protectedAreas[mission.id]?.[number]??[];
 return {mission:mission.id,area:number,name,x,end,candidates,excluded,
  review:!candidates.length&&!excluded.length?'動的支持面候補なし。既存固定面と攻略ルートを回帰対象にする。':'既存の地上・WING経路を維持し、候補ごとの進行と安全復帰を回帰する。'};
}));
const directory=f3b?'moving-platform-f3b':f3a2?'dynamic-integration-f3a2':'dynamic-integration-f3a';
writeFileSync(new URL(`../reports/${directory}/dynamic-target-matrix.json`,import.meta.url),
 JSON.stringify({version:VERSION,scope:f3b?'M04_AREA03_TRANSPORTS':'DESIGN_AND_LAB_ONLY',areas},null,2)+'\n');
if(f3b)writeFileSync(new URL('../reports/moving-platform-f3b/campaign-allowlist.json',import.meta.url),
 JSON.stringify({version:VERSION,allowlist:CAMPAIGN_MOVING_PLATFORMS},null,2)+'\n');
