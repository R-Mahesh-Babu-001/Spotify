/*
 * Composes a short original piece for each demo track in the browser, so the player can be
 * tried without a backend or any recorded music. Development only.
 */
const RATE = 16_000;
const BARS = 8;
const TAU = Math.PI * 2;

const scales = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};
const progressions = [
  [0, 5, 2, 6],
  [0, 3, 5, 4],
  [0, 2, 3, 4],
  [0, 4, 5, 3],
];
/** How loud pad, bass, melody and drums are in each part of the song. */
const arrangement = [
  { until: 0.08, mix: [0.8, 0, 0, 0] },
  { until: 0.2, mix: [0.9, 0.5, 0.5, 0] },
  { until: 0.45, mix: [0.8, 1, 0.8, 0.8] },
  { until: 0.56, mix: [1, 0.2, 0.7, 0] },
  { until: 0.9, mix: [0.9, 1, 1, 1] },
  { until: 1.01, mix: [0.7, 0, 0.3, 0] },
] as const;

function randomFrom(seed: number): () => number {
  let state = seed * 2_654_435_761;
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) | 0;
    return ((state ^ (state >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function addNote(
  out: Float32Array,
  start: number,
  seconds: number,
  frequency: number,
  level: number,
  shape: { attack: number; decay: number; overtone: number },
): void {
  const from = Math.floor(start * RATE);
  const count = Math.floor(seconds * RATE);
  for (let i = 0; i < count; i++) {
    const t = i / RATE;
    const envelope =
      Math.min(1, t / shape.attack) * Math.exp(-t * shape.decay) * Math.min(1, (count - i) / 400);
    const phase = TAU * frequency * t;
    const wave = Math.sin(phase) + shape.overtone * Math.sin(phase * 2.003);
    const at = (from + i) % out.length;
    out[at] = (out[at] ?? 0) + wave * envelope * level;
  }
}

export function composeTrack(seed: number, durationMs: number): { url: string; peaks: number[] } {
  const random = randomFrom(seed + 1);
  const tempo = 76 + Math.floor(random() * 44);
  const beat = 60 / tempo;
  const root = 45 + Math.floor(random() * 10);
  const scale = random() > 0.4 ? scales.minor : scales.major;
  const chords = progressions[seed % progressions.length] ?? [0, 5, 2, 6];
  const pitch = (degree: number, octave: number): number => {
    const step = (scale[degree % 7] ?? 0) + 12 * (Math.floor(degree / 7) + octave);
    return 440 * 2 ** ((root + step - 69) / 12);
  };

  const length = Math.floor(BARS * 4 * beat * RATE);
  const pad = new Float32Array(length);
  const bass = new Float32Array(length);
  const melody = new Float32Array(length);
  const drums = new Float32Array(length);

  for (let bar = 0; bar < BARS; bar++) {
    const start = bar * 4 * beat;
    const chord = chords[bar % 4] ?? 0;
    for (const tone of [0, 2, 4]) {
      addNote(pad, start, 4 * beat, pitch(chord + tone, 1), 0.075, { attack: 0.5, decay: 0.25, overtone: 0.3 });
    }
    for (const at of [0, 1.5, 2.5]) {
      addNote(bass, start + at * beat, beat, pitch(chord, 0), 0.24, { attack: 0.01, decay: 2.5, overtone: 0.35 });
    }
    for (let step = 0; step < 8; step++) {
      if (random() < 0.3) continue;
      const tone = [0, 2, 4, 7, 9][Math.floor(random() * 5)] ?? 0;
      addNote(melody, start + step * beat * 0.5, beat * 1.5, pitch(chord + tone, 2), 0.1, {
        attack: 0.005,
        decay: 4.5,
        overtone: 0.5,
      });
    }
    for (let step = 0; step < 8; step++) {
      const from = Math.floor((start + step * beat * 0.5) * RATE);
      const kick = step === 0 || step === 5;
      const snare = step === 2 || step === 6;
      for (let i = 0; i < RATE * 0.16; i++) {
        const t = i / RATE;
        let sample = (random() - 0.5) * 0.07 * Math.exp(-t * 90);
        if (kick) sample += 0.4 * Math.sin(TAU * (48 * t + 5 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 16);
        if (snare) sample += (random() - 0.5) * 0.28 * Math.exp(-t * 24);
        const at = (from + i) % length;
        drums[at] = (drums[at] ?? 0) + sample;
      }
    }
  }

  const total = Math.floor((durationMs / 1000) * RATE);
  const samples = new Int16Array(total);
  const peaks = new Array<number>(400).fill(0);
  const level = [0, 0, 0, 0];
  let part = 0;
  for (let i = 0; i < total; i++) {
    const progress = i / total;
    while (progress >= (arrangement[part]?.until ?? 2)) part++;
    const mix = arrangement[part]?.mix ?? [0, 0, 0, 0];
    // Glide between parts instead of switching.
    for (let k = 0; k < 4; k++) level[k] = (level[k] ?? 0) + ((mix[k] ?? 0) - (level[k] ?? 0)) * 0.0001;
    const at = i % length;
    const fade = Math.min(1, i / RATE, (total - i) / (4 * RATE));
    const value =
      Math.tanh(
        ((pad[at] ?? 0) * (level[0] ?? 0) +
          (bass[at] ?? 0) * (level[1] ?? 0) +
          (melody[at] ?? 0) * (level[2] ?? 0) +
          (drums[at] ?? 0) * (level[3] ?? 0)) *
          1.3,
      ) * fade;
    samples[i] = value * 32_000;
    const bucket = Math.floor(progress * 400);
    peaks[bucket] = Math.max(peaks[bucket] ?? 0, Math.abs(value));
  }
  const loudest = Math.max(...peaks, 0.01);

  const header = new DataView(new ArrayBuffer(44));
  const text = (offset: number, value: string) => {
    Array.from(value).forEach((letter, i) => {
      header.setUint8(offset + i, letter.charCodeAt(0));
    });
  };
  text(0, 'RIFF');
  header.setUint32(4, 36 + samples.byteLength, true);
  text(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, RATE, true);
  header.setUint32(28, RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  text(36, 'data');
  header.setUint32(40, samples.byteLength, true);

  return {
    url: URL.createObjectURL(new Blob([header, samples], { type: 'audio/wav' })),
    peaks: peaks.map((peak) => peak / loudest),
  };
}
