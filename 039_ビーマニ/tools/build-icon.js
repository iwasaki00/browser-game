// Regenerate the Windows assets with Node and a local Chromium renderer. No network or npm packages.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const dest = fileURLToPath(new URL('../editor/WinForms/Assets/', import.meta.url));
const temp = mkdtempSync(join(tmpdir(),'rhythm-icon-'));
const browser = [process.env.LAB_CHROME, process.env.ProgramFiles + '/Google/Chrome/Application/chrome.exe',
  process.env['ProgramFiles(x86)'] + '/Microsoft/Edge/Application/msedge.exe'].find(p => p && existsSync(p));
if (!browser) throw Error('Set LAB_CHROME to a local Chromium executable.');
const svg = name => 'data:image/svg+xml;base64,' + readFileSync(join(dest, name + '.svg')).toString('base64');

async function render(sources) {
  const images = await Promise.all(sources.map(async src => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  }));
  const canvas = (width, height = width) => Object.assign(document.createElement('canvas'), {width, height});
  const png = c => c.toDataURL().split(',')[1];
  const sheet = canvas(1024, 576), g = sheet.getContext('2d');
  const files = {};
  for (const size of [16,24,32,48,64,128,256,1024]) {
    const target = canvas(size), paint = target.getContext('2d');
    const high = canvas(Math.min(2048,size * 8));
    high.getContext('2d').drawImage(images[size <= 24 ? 1 : 0], 0, 0, high.width, high.height);
    paint.imageSmoothingQuality = 'high';
    paint.drawImage(high,0,0,size,size);
    files[size] = png(target);
  }
  const sizes = [16,24,32,48,64,128,256];
  const icons = await Promise.all(sizes.map(async s => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + files[s];
    await image.decode();
    return image;
  }));
  for (let row=0; row<2; row++) {
    const y = row*288;
    g.fillStyle = row ? '#edf2f7' : '#182539';
    g.fillRect(0,y,1024,288);
    g.fillStyle = row ? '#243752' : '#d6e7fe';
    g.font = '600 15px Segoe UI';
    g.textAlign = 'center';
    sizes.forEach((s,i) => {
      const x = [56,144,232,328,438,596,846][i];
      g.drawImage(icons[i],x-s/2,y+134-s/2);
      g.fillText(s+' px',x,y+280);
    });
  }
  document.body.textContent = JSON.stringify({ files, sheet:png(sheet) });
}

const page = join(temp,'icon.html');
writeFileSync(page, '<!doctype html><body><script>(' + render + ')(' +
    JSON.stringify([svg('RhythmAudioLab'),svg('Compact')]) + ')<\/script>');
const dom = execFileSync(browser, ['--headless=new','--disable-background-networking','--no-first-run',
    '--user-data-dir='+join(temp,'profile'),'--virtual-time-budget=5000','--dump-dom',pathToFileURL(page).href],
    {windowsHide:true,encoding:'utf8',maxBuffer:8000000,stdio:['ignore','pipe','ignore']});
const {files,sheet} = JSON.parse(dom.match(/<body>(\{.*\})<\/body>/)[1]);
const entries = Object.entries(files).filter(([s]) => s !== '1024');
const dir = Buffer.alloc(6 + entries.length * 16);
dir.writeUInt16LE(1,2);
dir.writeUInt16LE(entries.length,4);
let offset = dir.length;
const data = entries.map(([s,base64],i) => {
  const buf = Buffer.from(base64,'base64');
  if (buf.readUInt32BE(16) !== +s || buf.readUInt32BE(20) !== +s || buf[24] !== 8 || buf[25] !== 6)
    throw Error('Expected RGBA8 PNG ' + s);
  const pos = 6 + 16*i;
  dir[pos] = dir[pos+1] = +s % 256;
  dir.writeUInt16LE(1,pos+4);
  dir.writeUInt16LE(32,pos+6);
  dir.writeUInt32LE(buf.length,pos+8);
  dir.writeUInt32LE(offset,pos+12);
  offset += buf.length;
  return buf;
});
writeFileSync(join(dest,'RhythmAudioLab.ico'),Buffer.concat([dir,...data]));
writeFileSync(join(dest,'RhythmAudioLab.png'),Buffer.from(files[1024],'base64'));
writeFileSync(join(dest,'IconSizes.png'),Buffer.from(sheet,'base64'));
console.log('ICO: ' + entries.map(([s])=>s).join(', ') + ' / 32-bit RGBA');
