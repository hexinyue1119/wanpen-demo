const fs = require('node:fs');
const assert = require('node:assert/strict');
const sources = require('../playback-sources.js');
const script = fs.readFileSync('archive.js','utf8');
const records = JSON.parse(script.match(/const wanpenMoments = ([\s\S]*?);\s*const recordMedia/)[1]);
const presentation = JSON.parse(script.match(/const recordPresentation = ([\s\S]*?);\s*const recordTitle/)[1]);
for (const row of records.filter(row => presentation[row[0]])) {
  const p = presentation[row[0]], result = sources.resolve(p, row[11]);
  assert(result.length > 0, row[0]);
  assert.equal(result[0].key, sources.parse(p.videoSource).key, 'Default playback must match the declared provenance');
  assert.equal(result[0].account, p.videoAccount);
  for (const source of result) assert(source.account && source.watchUrl && source.embedUrl);
}
assert.equal(sources.resolve(presentation['2024-05-03'],records.find(row=>row[0]==='2024-05-03')[11])[0].start,5098);
assert.equal(sources.resolve(presentation['2025-11-22'],records.find(row=>row[0]==='2025-11-22')[11])[0].start,157);
const rain = sources.resolve(presentation['2022-02-20']);
assert.equal(rain.length,2);
assert.equal(rain[0].id,'youtube');
assert.equal(rain[1].account,'B站 · TF家族');
assert.equal(sources.parse('https://youtu.be/8eAF9b-2VVs?t=1h24m58s').start,5098);
assert.equal(sources.parse('https://www.bilibili.com/video/BV1fm4y1d7Tg/?p=2').key,'bilibili:BV1fm4y1d7Tg:2');
assert.equal(sources.parse('https://youtube.com.example.org/watch?v=8eAF9b-2VVs'),null);
assert.equal(sources.resolve({...presentation['2024-05-03'],videoSource:null}).length,0,'Do not substitute a heat source for missing media');
console.log('PASS: 16 primary sources, explicit alternative provenance, performance start times, source isolation');
