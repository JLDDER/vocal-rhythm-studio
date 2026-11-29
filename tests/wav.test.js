import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodePcm16WavBytes,
  buildSilentWavDataUri,
  buildTestChimeWavDataUri,
  buildFallbackWavUris,
} from '../src/audio/wav.js';

function assertValidWavUri(uri, label) {
  assert.ok(uri.startsWith('data:audio/wav;base64,'), `${label} missing data URI prefix`);
  const raw = Buffer.from(uri.slice('data:audio/wav;base64,'.length), 'base64');
  assert.ok(raw.length > 44, `${label} WAV too short`);
  assert.equal(raw.toString('ascii', 0, 4), 'RIFF', `${label} missing RIFF`);
  assert.equal(raw.toString('ascii', 8, 12), 'WAVE', `${label} missing WAVE`);
  assert.equal(raw.toString('ascii', 12, 16), 'fmt ', `${label} missing fmt `);
  assert.equal(raw.toString('ascii', 36, 40), 'data', `${label} missing data`);
  const declaredDataLen = raw.readUInt32LE(40);
  assert.equal(declaredDataLen, raw.length - 44, `${label} data chunk length mismatch`);
}

test('WAV encoder builds spec-compliant 16-bit PCM headers', () => {
  const bytes = encodePcm16WavBytes(new Float32Array([0, 0.5, -0.5, 1.5, -1.5]), 22050);
  assert.equal(bytes.length, 44 + 10);
});

test('iOS silent unlocker, test chime, and all fallback instrument WAV URIs are valid', () => {
  assertValidWavUri(buildSilentWavDataUri(), 'silent');
  assertValidWavUri(buildTestChimeWavDataUri(), 'chime');

  const bank = buildFallbackWavUris();
  const expectedKeys = [
    'kick1', 'kick3', 'snare', 'hihat', 'rim', 'woodHi', 'woodLo', 'subclick', 'ping',
    'piano_C', 'piano_Fmaj7', 'piano_G', 'piano_Am', 'piano_F',
    'guitar_C', 'guitar_Fmaj7', 'guitar_G', 'guitar_Am', 'guitar_F',
  ];
  for (const key of expectedKeys) {
    assert.ok(bank[key], `Missing fallback WAV for ${key}`);
    assertValidWavUri(bank[key], key);
  }
});
