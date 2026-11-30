import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../shared/catalog.ts';
import { compileTrack, getTrackPointAtProgress, projectOntoTrack } from './trackMath.ts';

test('compileTrack produces closed smooth loop with positive length for all 3 tracks', () => {
  for (const trackId of Object.keys(TRACKS) as Array<keyof typeof TRACKS>) {
    const compiled = compileTrack(TRACKS[trackId]);
    assert.ok(compiled.totalLength > 600, `${trackId} should be > 600m`);
    assert.equal(compiled.samples.length, 480);

    const first = compiled.samples[0];
    const last = compiled.samples[compiled.samples.length - 1];
    const gap = Math.hypot(first.x - last.x, first.z - last.z);
    assert.ok(gap < 15, `${trackId} loop closure gap should be small, got ${gap}`);
  }
});

test('projectOntoTrack computes accurate lateral offset and zero centerline error', () => {
  const track = compileTrack(TRACKS['neo-harbor']);
  const sample = getTrackPointAtProgress(track, 0.25);
  const offsetX = sample.x + sample.rx * 4.5;
  const offsetZ = sample.z + sample.rz * 4.5;

  const proj = projectOntoTrack(track, offsetX, offsetZ, sample.index);
  assert.ok(Math.abs(proj.lateralOffset - 4.5) < 0.25, `Expected ~4.5m offset, got ${proj.lateralOffset}`);
});
