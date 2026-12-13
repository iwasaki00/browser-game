import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { DEFAULT_KEYS } from '../player/keys.js';

export async function runInputFeedbackScenario({ send, evaluate, wait, click, value, url, browser }) {
  await send('Page.navigate', { url });
  await send('Page.bringToFront');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 790, deviceScaleFactor: 1, mobile: false });
  await wait('document.querySelectorAll(".pad").length === 6', '6レーンの初期表示');
  await evaluate(`{
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = object => { if (object.type === 'application/json') window.qaLog = object.text().then(JSON.parse); return create(object); };
    HTMLAnchorElement.prototype.click = function () {};
  }`);
  const active = () => evaluate('[...document.querySelectorAll(".pad")].flatMap((pad, i) => pad.dataset.active === "true" ? [i] : [])');
  const pixel = lane => evaluate(`{
    const c = document.querySelector('#highway');
    [...c.getContext('2d').getImageData(Math.floor(c.width * (${lane} + .5) / 6), Math.floor(c.height * .95), 1, 1).data];
  }`);
  const padColor = lane => evaluate(`getComputedStyle(document.querySelectorAll('.pad')[${lane}]).backgroundColor`);
  const key = (lane, down, autoRepeat = false) => {
    const code = DEFAULT_KEYS[lane];
    return send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: lane === 5 ? ' ' : code.at(-1).toLowerCase(), autoRepeat });
  };
  const state = name => `document.querySelector('#status').dataset.state === '${name}'`;
  const playing = async button => {
    await click(button);
    await wait(`${state('playing')} && Number(document.querySelector('#position').dataset.frame) > 120`, '音声クロックの開始');
  };
  const capture = async label => {
    const folder = process.env.LAB_INPUT_ARTIFACTS;
    if (!folder) return;
    const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, `${browser.toLowerCase()}-${label}.png`), Buffer.from(data, 'base64'));
  };

  await key(0, true);
  assert.deepEqual(await active(), [], '曲読込前');
  await key(0, false);
  await click('#demo');
  await wait(state('ready'), '内蔵デモ');
  for (const mode of ['background', 'auto']) {
    await value('#mode', mode);
    await playing('#play');
    await key(0, true);
    assert.deepEqual(await active(), [], `${mode}の入力表示`);
    await key(0, false);
    await click('#stop');
  }
  await value('#mode', 'manual');
  await playing('#play');
  const normalPixel = await pixel(0);
  const normalPad = await padColor(0);
  for (const lane of [0, 1, 2, 3, 4, 5]) await key(lane, true);
  assert.deepEqual(await active(), [0, 1, 2, 3, 4, 5], '5鍵＋Spaceの同時押し');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".pad")).animationDuration'), '0.14s', '押下開始のフラッシュ');
  await delay(190);
  assert.notDeepEqual(await pixel(0), normalPixel, 'キャンバスに押下色が描画される');
  assert.notEqual(await padColor(0), normalPad, 'フラッシュ後も押下色を維持');
  assert.notEqual(await padColor(0), await padColor(5), 'SCRの専用色');
  await key(0, true, true);
  for (const lane of [1, 3, 4]) await key(lane, false);
  assert.deepEqual(await active(), [0, 2, 5]);
  await capture('keyboard');
  await key(0, false);
  assert.equal(await padColor(0), normalPad, 'キーアップ直後に消灯');
  await wait(`JSON.stringify([...document.querySelector('#highway').getContext('2d').getImageData(
    Math.floor(document.querySelector('#highway').width / 12), Math.floor(document.querySelector('#highway').height * .95), 1, 1).data])
    === ${JSON.stringify(JSON.stringify(normalPixel))}`, 'キャンバスも消灯');
  await click('#save-log');
  const log = await evaluate('window.qaLog');
  assert.equal(log.inputStates.filter(event => event.state === 'down' && event.lane === 'KEY1').length, 1, 'キーリピートを抑制');
  assert.ok(log.inputs.some(input => input.grade === null && input.sounds.length === 0), '発音しない入力でも表示済み');

  await click('#pause');
  assert.deepEqual(await active(), [], '一時停止で消灯');
  await key(5, false);
  await key(2, false);
  await key(0, true);
  assert.deepEqual(await active(), [], '一時停止中の入力');
  await key(0, false);
  await playing('#play');
  await key(0, true);
  await playing('#retry');
  assert.deepEqual(await active(), [], 'リトライで消灯');
  await key(0, false);
  await key(4, true);
  await click('#stop');
  assert.deepEqual(await active(), [], '停止で消灯');
  await key(4, false);
  await click('#diagnostics-open');
  await wait('document.querySelector("#diagnostics-data").textContent.includes("contextState")', '診断画面');
  await evaluate('document.querySelector("#diagnostics").close()');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await playing('#play');
  await key(0, true);
  assert.deepEqual(await active(), [0]);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".pad")).animationName'), 'none', '視覚効果を減らす設定では保持色のみ');
  await key(0, false);
  await click('#stop');
  await send('Emulation.setEmulatedMedia', { features: [] });

  await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await playing('#play');
  const points = await evaluate(`[...document.querySelectorAll('.pad')].map((pad, id) => {
    const r = pad.getBoundingClientRect(); return { id, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })`);
  const touch = (type, touchPoints = []) => send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', points.slice(0, 5));
  assert.deepEqual(await active(), [0, 1, 2, 3, 4], '5本指で同時に発光');
  await touch('touchEnd');
  assert.deepEqual(await active(), [], 'タッチ解放');
  await key(2, true);
  await touch('touchStart', [points[2], points[5]]);
  assert.deepEqual(await active(), [2], 'SCRに触れただけでは発光しない');
  await key(2, false);
  assert.deepEqual(await active(), [2], '同じレーンで残っている入力を維持');
  await touch('touchMove', [points[2], { ...points[5], x: points[5].x - 29 }]);
  assert.deepEqual(await active(), [2, 5], 'SCRをスワイプすると発光');
  await capture('touch');
  await touch('touchCancel');
  assert.deepEqual(await active(), [], 'タッチキャンセル');
  await click('#save-log');
  const touchLog = await evaluate('window.qaLog');
  assert.ok(touchLog.inputStates.some(event => event.state === 'cancel' && event.lane === 'SCRATCH'));
  assert.equal(touchLog.inputs.filter(input => input.kind === 'swipe').length, 1);
  await click('#demo');
  await wait(state('ready'), '再読込');
  assert.deepEqual(await active(), []);
  console.log(`${browser} · 5鍵＋SCRの発光、押下保持／解除、5指／スワイプ／キャンセル、各再生モードとログ保存 OK`);
}
