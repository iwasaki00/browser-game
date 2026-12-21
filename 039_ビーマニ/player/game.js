import { DEFAULT_KEYS } from './keys.js';
export { DEFAULT_KEYS };
export const WINDOWS = [['PERFECT', 25, 1000, 2], ['GREAT', 50, 800, 1], ['GOOD', 85, 500, 0.5], ['BAD', 130, 100, -4]];
const look = WINDOWS.at(-1)[1];

export function lowerBound(items, frame, position = note => note.judge) {
  let first = 0, last = items.length;
  while (first < last) {
    const middle = (first + last) >>> 1;
    if (position(items[middle]) < frame) first = middle + 1;
    else last = middle;
  }
  return first;
}

export function drawWindow(notes, frame, rate) {
  const approach = rate * 1.7;
  return [lowerBound(notes, frame - approach * 0.16), lowerBound(notes, frame + approach * 1.12)];
}

export class Game {
  constructor(song, startFrame = 0) {
    this.song = song;
    this.used = new Map();
    this.lanes = Array.from({ length: 6 }, () => []);
    for (const note of song.notes) this.lanes[note.lane].push(note);
    this.cursor = lowerBound(song.notes, startFrame);
    this.startFrame = startFrame;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.gauge = 50;
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, BAD: 0, MISS: 0 };
    this.last = null;
  }

  add(notes, grade, points, gauge, deltaMs = null) {
    for (const note of notes) {
      this.used.set(note.id, grade);
      this.score += points;
      this.combo = grade === 'BAD' || grade === 'MISS' ? 0 : this.combo + 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.gauge = Math.min(100, Math.max(0, this.gauge + gauge));
      this.counts[grade]++;
    }
    this.last = { grade, deltaMs, ids: notes.map(note => note.id) };
  }

  advance(frame, mode, finish = false) {
    const edge = look * this.song.rate / 1000;
    const results = [];
    if (mode === 'background') return results;
    while (this.cursor < this.song.notes.length) {
      const note = this.song.notes[this.cursor];
      if (mode === 'auto' ? note.judge > frame : !finish && note.judge + edge >= frame) break;
      this.cursor++;
      if (this.used.has(note.id)) continue;
      if (mode === 'auto') this.add([note], 'PERFECT', 1000, 2, 0);
      else {
        this.add([note], 'MISS', 0, -6);
        results.push(note);
      }
    }
    return results;
  }

  // Assignment follows the song clock, independent of input correction and scoring.
  assigned(lane, clockFrame) {
    const notes = this.lanes[lane];
    const end = lowerBound(notes, clockFrame + 1);
    if (!end) return clockFrame < 0 ? [] : (this.song.initialKeys ?? []).filter(note => note.lane === lane);
    return notes.slice(lowerBound(notes, notes[end - 1].judge), end);
  }

  press(lane, judgedFrame, clockFrame, freeKeys) {
    const result = this.hit(lane, judgedFrame);
    return { result, free: !result && freeKeys ? this.assigned(lane, clockFrame) : [] };
  }

  hit(lane, frame) {
    const notesInLane = this.lanes[lane];
    const edge = look * this.song.rate / 1000;
    const candidates = [];
    for (let i = lowerBound(notesInLane, frame - edge); i < notesInLane.length && notesInLane[i].judge <= frame + edge; i++) {
      if (notesInLane[i].judge >= this.startFrame && !this.used.has(notesInLane[i].id)) candidates.push(notesInLane[i]);
    }
    if (!candidates.length) return null;
    const nearest = candidates.reduce((a, b) => Math.abs(frame - a.judge) <= Math.abs(frame - b.judge) ? a : b);
    const deltaMs = (frame - nearest.judge) * 1000 / this.song.rate;
    const notes = candidates.filter(note => note.judge === nearest.judge);
    const [grade, , score, gauge] = WINDOWS.find(row => Math.abs(deltaMs) <= row[1]);
    this.add(notes, grade, score, gauge, deltaMs);
    return { grade, deltaMs, notes };
  }
}

export const laneForKey = (code, keys = DEFAULT_KEYS) => keys.indexOf(code);
export const scratchDistance = (origin, point) => Math.abs(point.x - origin.x) >= 20 || Math.abs(point.y - origin.y) >= 20;

export function noteY(judge, frame, rate, line, approach = 1.7) {
  return line * (1 - (judge - frame) / (rate * approach));
}
