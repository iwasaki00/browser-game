'use strict';
function createSound(button) {
  let context, enabled = true;
  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!enabled || !Audio) return;
    try {
      context ??= new Audio();
    } catch {
      return;
    }
    if (context.state !== 'running') context.resume().catch(() => {});
  }
  button.onclick = () => {
    enabled = !enabled;
    button.setAttribute('aria-pressed', String(enabled));
    if (enabled) unlock();
    else context?.suspend().catch(() => {});
  };
  function knock() {
    if (!enabled || !context) return;
    for (const [hz, volume, offset, length] of [[920,.12,0,.034],[330,.36,.009,.106],[174,.23,.02,.11]]) {
      const t = context.currentTime + offset;
      const osc = context.createOscillator(), amp = context.createGain();
      osc.frequency.setValueAtTime(hz, t);
      osc.frequency.exponentialRampToValueAtTime(hz * .68, t + length);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(volume, t + .002);
      amp.gain.exponentialRampToValueAtTime(.0001, t + length);
      osc.connect(amp).connect(context.destination);
      osc.start(t);
      osc.stop(t + length);
    }
  }
  function rustle() {
    if (!enabled || !context) return;
    const noise = context.createBuffer(1, Math.floor(context.sampleRate*.19), context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i=0; i<data.length; i++) {
      const t = i/context.sampleRate;
      data[i] = (Math.random()*2-1)*Math.exp(-18*t)*(.45+.2*Math.sin(120*t));
    }
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.frequency.value = 1650;
    source.connect(filter).connect(context.destination);
    source.start();
  }
  function metal(notes) {
    if (!enabled || !context) return;
    for (const [frequency, offset, duration, level] of notes) {
      const start = context.currentTime + offset;
      const tone = context.createOscillator(), envelope = context.createGain();
      tone.frequency.value = frequency;
      envelope.gain.setValueAtTime(0,start);
      envelope.gain.linearRampToValueAtTime(level,start+.002);
      envelope.gain.exponentialRampToValueAtTime(.0001,start+duration);
      tone.connect(envelope).connect(context.destination);
      tone.start(start);
      tone.stop(start+duration);
    }
  }
  const rim = () => metal([[1740,0,.09,.08],[3170,0,.06,.026]]);
  const chime = () => metal([[1320,0,.14,.11],[2790,0,.09,.035],
    [1976,.065,.29,.10],[4060,.065,.15,.022]]);
  function bottle(name) {
    if (!enabled || !context) return;
    if (name === 'air') {
      const src = context.createBufferSource(), filter = context.createBiquadFilter();
      const data = context.createBuffer(1,Math.floor(context.sampleRate*.19),context.sampleRate);
      const samples = data.getChannelData(0);
      for (let i=0;i<samples.length;i++) {
        samples[i] = (Math.random()-.5)*.34*Math.sin(Math.PI*i/samples.length)**2;
      }
      src.buffer = data;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1500,context.currentTime);
      filter.frequency.exponentialRampToValueAtTime(410,context.currentTime+.19);
      src.connect(filter).connect(context.destination);
      src.start();
    } else if (name === 'plastic') metal([[623,0,.09,.11],[1135,.004,.06,.06],[283,.01,.12,.14]]);
    else if (name === 'settle') metal([[454,0,.06,.08],[235,.012,.09,.15]]);
    else metal([[148,0,.16,.28],[312,.002,.085,.14],[835,0,.04,.05]]);
  }
  function hoops(name) {
    if (!enabled || !context) return;
    if (name === 'air') return bottle('air');
    if (name === 'rim') return rim();
    if (name === 'bank') return metal([[122,0,.18,.23],[338,0,.12,.09],[540,.01,.06,.06]]);
    if (name === 'buzzer') {
      const tone = context.createOscillator(), amp = context.createGain();
      const t = context.currentTime;
      tone.type = 'sawtooth';
      tone.frequency.value = 214;
      amp.gain.setValueAtTime(.065,t);
      amp.gain.exponentialRampToValueAtTime(.0001,t+.29);
      tone.connect(amp).connect(context.destination);
      tone.start(t);
      tone.stop(t+.29);
      return;
    }
    const src = context.createBufferSource(), filter = context.createBiquadFilter();
    const data = context.createBuffer(1,Math.floor(context.sampleRate*.24),context.sampleRate);
    const samples = data.getChannelData(0);
    for (let i=0;i<samples.length;i++) {
      const u = i/samples.length;
      samples[i] = (Math.random()-.5)*Math.min(1,u*12)*(1-u)**2;
    }
    src.buffer = data;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(4900,context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(900,context.currentTime+.21);
    src.connect(filter).connect(context.destination);
    src.start();
  }
  // Short envelopes and a combined peak below unity even on delayed frames.
  const poolNotes = {
    cue:[[440,0,.063,.10],[960,.002,.045,.045]],
    clack:[[1050,0,.085,.12],[2080,0,.05,.05]],
    click:[[780,0,.096,.105],[1530,.002,.06,.04]],
    rail:[[227,0,.09,.062],[435,0,.04,.018]],
    pocket:[[126,0,.16,.13],[282,.02,.12,.065],[475,.035,.06,.035]]
  };
  function pool(name) {
    metal(poolNotes[name]);
  }
  function puzzle(name) {
    if (name === 'bounce') return metal([[324,0,.09,.08],[680,.004,.04,.055]]);
    metal([[1260,0,.039,.12],[530,.005,.067,.105],[268,.011,.08,.08]]);
    if (name === 'complete') metal([[880,.045,.18,.08],[1320,.084,.25,.06]]);
  }
  return { unlock, knock, rustle, rim, chime, bottle, hoops, pool, puzzle };
}
