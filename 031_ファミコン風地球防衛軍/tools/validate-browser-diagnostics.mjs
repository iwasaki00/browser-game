import {readFileSync,writeFileSync} from 'node:fs';
import {VERSION} from '../js/data.js';
import {validateDiagnosticReport} from '../js/browser-diagnostics-report.js';

const [path,...args]=process.argv.slice(2);
if(!path){console.error('Usage: node tools/validate-browser-diagnostics.mjs input.json [--compare=old.json] [--out=report.md]');process.exit(2)}
try{
 const parsed=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
 const result=validateDiagnosticReport(parsed,VERSION);
 const comparison=args.find(a=>a.startsWith('--compare='))?.slice(10);
 const previous=comparison?JSON.parse(readFileSync(comparison,'utf8').replace(/^\uFEFF/,'')):null;
 const esc=x=>String(x??'—').replace(/[\r\n|<>]/g,' ').slice(0,500);
 const rows=Array.isArray(parsed?.testResults)?parsed.testResults.filter(r=>r&&typeof r==='object'):[];
 const totals=rows.reduce((summary,r)=>(summary[r.status]=(summary[r.status]??0)+1,summary),Object.create(null));
 const lines=['# ブラウザ診断の検証','',`版 ${esc(parsed?.gameVersion)} / ${esc(parsed?.executedAt)} / ${esc(parsed?.diagnosticMode)}`,
  `環境 ${esc(parsed?.environment?.platformHint)} / ${esc(parsed?.environment?.browserUA)}`,
  `集計 ${Object.entries(totals).map(([name,count])=>esc(name)+' '+count).join('、')}`,'',
  '| 試験 | 結果 | 比較元 | エラー |','|---|---|---|---|'];
 for(const row of rows)lines.push(`| ${esc(row.testId)} | ${esc(row.status)} | ${esc(previous?.testResults?.find(r=>r?.testId===row.testId)?.status)} | ${esc(row.error)} |`);
 lines.push('','## FPS・例外');
 for(const row of Array.isArray(parsed?.performanceResults)?parsed.performanceResults.filter(Boolean):[])
  lines.push(`- ${esc(row.scenario)} — ${esc(row.status)} / FPS ${esc(row.fps)} / samples ${esc(row.samples)}`);
 for(const row of Array.isArray(parsed?.exceptions)?parsed.exceptions.filter(Boolean):[])
  lines.push(`- ${esc(row.stage)} — ${esc(row.message)}`);
 for(const message of [...result.failures,...result.warnings])lines.push('- '+esc(message));
 lines.push('','この検証は記録の構造・版を確認する。実機や人間による操作の証明は別途確認する。');
 const markdown=lines.join('\n')+'\n',out=args.find(a=>a.startsWith('--out='))?.slice(6);
 if(out)writeFileSync(out,markdown);
 else process.stdout.write(markdown);
 if(result.failures.length)process.exitCode=1;
}catch(error){console.error('診断JSONの検証が失敗しました',error.message);process.exitCode=1}
