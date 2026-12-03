// A quiet, optional soundtrack for Drift, made on the spot by the browser (no sound files).
// A slow, warm synth drone, a little tape hiss, and soft echoing notes now and then.
// It is off until the visitor presses Sound, and stops when they leave Drift.
let ac = null, master = null, echo = null, voices = [], noteTimer = 0, on = false;

// A minor pentatonic, two octaves: always sounds calm, never wrong
const NOTES = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784];

function build() {
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);

  // echo, for the notes: a delay that feeds back into itself through a dull filter
  echo = ac.createDelay(2); echo.delayTime.value = .48;
  const fb = ac.createGain(); fb.gain.value = .42;
  const dull = ac.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 1800;
  echo.connect(dull); dull.connect(fb); fb.connect(echo); dull.connect(master);

  // the drone: pairs of slightly out-of-tune saws through a slowly breathing filter
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 2;
  const lfo = ac.createOscillator(); lfo.frequency.value = .045;
  const lfoAmt = ac.createGain(); lfoAmt.gain.value = 260;
  lfo.connect(lfoAmt); lfoAmt.connect(lp.frequency); lfo.start();
  const droneGain = ac.createGain(); droneGain.gain.value = .05;
  lp.connect(droneGain); droneGain.connect(master);
  for (const f of [55, 82.4, 110, 164.8]) for (const det of [-6, 7]) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
    const g = ac.createGain(); g.gain.value = f < 100 ? .5 : .28;
    o.connect(g); g.connect(lp); o.start();
    voices.push(o);
  }

  // tape hiss
  const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const hiss = ac.createBufferSource(); hiss.buffer = buf; hiss.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = .6;
  const hg = ac.createGain(); hg.gain.value = .012;
  hiss.connect(bp); bp.connect(hg); hg.connect(master); hiss.start();
}

function note(freq, vol = .06, when = 0) {
  if (!ac || !on) return;
  const t = ac.currentTime + when;
  const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
  const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.001;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .03); g.gain.exponentialRampToValueAtTime(.0001, t + 3.5);
  const g2 = ac.createGain(); g2.gain.value = .3;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(master); g.connect(echo);
  o.start(t); o2.start(t); o.stop(t + 3.6); o2.stop(t + 3.6);
}

function wander() {
  clearTimeout(noteTimer);
  if (!on) return;
  note(NOTES[Math.floor(Math.random() * NOTES.length)], .035);
  noteTimer = setTimeout(wander, 2500 + Math.random() * 5000);
}

export function soundOn() { return on; }

export function toggleSound() { on ? stopSound() : startSound(); }

function startSound() {
  try {
    if (!ac) build();
    ac.resume();
    on = true;
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setTargetAtTime(.7, ac.currentTime, 1.2);
    noteTimer = setTimeout(wander, 1500);
  } catch { on = false; /* no sound on this device: Drift carries on silently */ }
}

export function stopSound() {
  if (!on) return;
  on = false;
  clearTimeout(noteTimer);
  try {
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setTargetAtTime(0, ac.currentTime, .25);
    setTimeout(() => { if (!on) ac.suspend(); }, 1500);
  } catch { /* ignore */ }
}

// A soft three-note chord when you come across something
export function chime() {
  if (!on) return;
  const root = Math.floor(Math.random() * 4);
  [0, 2, 4].forEach((k, i) => note(NOTES[root + k + 2], .045, i * .12));
}
