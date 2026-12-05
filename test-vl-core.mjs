import assert from 'node:assert/strict';
global.matchMedia = () => ({ matches: false });
global.innerWidth = 1366; global.innerHeight = 768;
global.devicePixelRatio = 1;
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test-node', deviceMemory: 4, hardwareConcurrency: 4, connection: { effectiveType: '4g', saveData: false } }, configurable: true });

const m = await import('./scripts/vl-core.js');
const {
  clamp, fin, lerp, smoothstep, esc, mulberry32, sub, add, mul, dot, cross, norm, mPerspective, mLookAt, mMul, mPoint,
  hsl2rgb, REDUCED, MOBILE, seedOf, yearOf, safeFrame, frameDist, faceRotation, createWork, ordered,
  buildStations, cameraAt, chapterProgress, progressToChapter, detailPoint, STRIDE, TAU
} = m;

assert.equal(clamp(5, 0, 10), 5);
assert.equal(clamp(-1, 0, 10), 0);
assert.equal(lerp(0, 10, .5), 5);
assert.equal(smoothstep(0, 10, 0), 0);
assert.equal(smoothstep(0, 10, 10), 1);
assert.equal(esc('<script>'), '&lt;script&gt;');
assert.equal(fin('x', 7, 0, 10), 7);
assert.equal(fin('12', 7, 0, 10), 10);
assert.equal(mulberry32(7)(), mulberry32(7)());
assert.deepEqual(sub([1, 2, 3], [0, 1, 0]), [1, 1, 3]);
assert.deepEqual(add([1, 2, 3], [0, 1, 0]), [1, 3, 3]);
assert.deepEqual(mul([1, 2, 3], 2), [2, 4, 6]);
assert.equal(dot([1, 0, 0], [0, 1, 0]), 0);
assert.deepEqual(cross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
assert.deepEqual(norm([3, 4, 0]), [0.6, 0.8, 0]);
assert.equal(mPerspective(1, 1, .1, 100).length, 16);
assert.equal(mMul(mPerspective(1, 1, .1, 100), mLookAt([0, 0, 10], [0, 0, 0], [0, 1, 0])).length, 16);
assert.equal(mPoint(mLookAt([0, 0, 10], [0, 0, 0], [0, 1, 0]), [0, 0, 0]).length, 4);
assert.equal(hsl2rgb(210, .5, .5).length, 3);
assert.equal(seedOf('abc'), seedOf('abc'));
assert.equal(yearOf({ year: '1599–1600' }), 1599);
assert.equal(yearOf({}), 2000);
const sf = safeFrame(); assert.ok(sf.w > 0 && sf.h > 0);
assert.ok(frameDist({ aspect: 1.35, scale: 1.36 }) > 0);
assert.equal(faceRotation([0, 0, -1]).length, 2);
assert.deepEqual(detailPoint('regard'), [0.02, 0.16]);
assert.deepEqual(detailPoint('inconnu-total'), [0.03, 0.06]);
assert.equal(STRIDE, 13);
assert.ok(TAU > 6);
assert.equal(REDUCED, false);
assert.equal(MOBILE, false);

const works = [];
for (let i = 0; i < 12; i++) {
  works.push(createWork({ id: 'w' + i, title: 'Œuvre ' + i, artist: 'Artiste ' + (i % 3), height: 600, width: 400 + i * 40, act: 'a' + (i % 3), detailFocus: i % 2 ? 'regard' : 'mains', order: i }, null, null));
}
assert.equal(ordered(works).length, 12);
const stations = buildStations(works, 'emotion');
assert.equal(stations.length, 12, 'une station par œuvre');
assert.ok(stations.every(s => s.k === 'hold' && Number.isFinite(s.p[0]) && Number.isFinite(s.t[1])));
assert.ok(stations.every(s => s.fd > 0 && s.detailWorld && s.w));
const seen = new Set(stations.map(s => s.w.id)); assert.equal(seen.size, 12);
const cam0 = cameraAt(stations, 0, 0);
assert.ok(Math.hypot(cam0.p[0] - stations[0].p[0], cam0.p[1] - stations[0].p[1], cam0.p[2] - stations[0].p[2]) < 1e-6);
assert.equal(cam0.w.id, stations[0].w.id);
const camHalf = cameraAt(stations, 5.5 / 12, 0);
assert.ok(camHalf.w && Number.isFinite(camHalf.p[0]));
const camDetail = cameraAt(stations, 3 / 12, 1);
assert.ok(Number.isFinite(camDetail.t[0]));
assert.equal(chapterProgress(0, 12), 0);
assert.equal(chapterProgress(6, 12), .5);
assert.equal(chapterProgress(11, 12), 11 / 12);
assert.equal(chapterProgress(0, 0), 0);
assert.equal(progressToChapter(0, 12), 0);
assert.equal(progressToChapter(.5, 12), 6);
assert.equal(progressToChapter(1, 12), 11);
assert.equal(progressToChapter(-1, 12), 0);
assert.equal(progressToChapter(2, 0), 0);

console.log('TESTS vl-core OK · ' + stations.length + ' stations · chapitre 6/12 = ' + chapterProgress(6, 12));
