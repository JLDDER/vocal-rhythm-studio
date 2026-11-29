/**
 * Chord progressions for harmonic accompaniment instruments (Piano, Guitar).
 * Voicings are tuned above 110 Hz so bass notes remain clear on mobile speakers.
 */

export const CHORD_LIBRARY = {
  C: {
    name: 'C',
    piano: [130.81, 261.63, 329.63, 392.0],         // C3, C4, E4, G4
    guitar: [130.81, 196.0, 261.63, 329.63, 392.0], // C3, G3, C4, E4, G4
  },
  Fmaj7: {
    name: 'Fmaj7',
    piano: [174.61, 261.63, 329.63, 440.0],         // F3, C4, E4, A4
    guitar: [174.61, 220.0, 261.63, 329.63, 440.0], // F3, A3, C4, E4, A4
  },
  G: {
    name: 'G',
    piano: [196.0, 246.94, 293.66, 392.0],          // G3, B3, D4, G4
    guitar: [196.0, 246.94, 293.66, 392.0, 493.88], // G3, B3, D4, G4, B4
  },
  Am: {
    name: 'Am',
    piano: [220.0, 261.63, 329.63, 440.0],          // A3, C4, E4, A4
    guitar: [110.0, 220.0, 261.63, 329.63, 440.0],  // A2, A3, C4, E4, A4
  },
  F: {
    name: 'F',
    piano: [174.61, 220.0, 261.63, 349.23],         // F3, A3, C4, F4
    guitar: [174.61, 220.0, 261.63, 349.23, 440.0], // F3, A3, C4, F4, A4
  },
};

export const PROGRESSIONS = {
  twoBar: {
    id: 'twoBar',
    label: '2 小節循環',
    summary: 'C – Fmaj7',
    bars: 2,
    chords: ['C', 'Fmaj7'],
    /** Bar index (0-based) where the vocal entry occurs in normal drill mode. */
    entryBarIndex: 1,
  },
  fourBarPop: {
    id: 'fourBarPop',
    label: '4 小節流行進行',
    summary: 'C – G – Am – F',
    bars: 4,
    chords: ['C', 'G', 'Am', 'F'],
    /** Bar 0..1 prep, Bar 2 vocal entry (or every phrase), Bar 3 sustain. */
    entryBarIndex: 2,
  },
};

export function getProgression(id) {
  return PROGRESSIONS[id] || PROGRESSIONS.twoBar;
}

export function getChordForBar(progressionId, barIndex) {
  const prog = getProgression(progressionId);
  const key = prog.chords[barIndex % prog.chords.length];
  return CHORD_LIBRARY[key] || CHORD_LIBRARY.C;
}
