/*
 * Copyright 2026 Thomas Steiner
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildQuery,
  groupVideos,
  isInCatalog,
  searchTerms,
  subtitlesFor,
  toVTT,
} from '../js/source.js';

test('search text cannot inject Lucene syntax', () => {
  assert.equal(searchTerms('a) OR (b:*'), '"a" AND "OR" AND "b"');
  assert.equal(searchTerms('  '), '');
});

test('unknown filter values are ignored', () => {
  const plain = buildQuery();
  assert.equal(
    buildQuery({ genre: 'x) OR (y', decade: '1; 2', language: 'toString' }),
    plain,
  );
});

test('the catalog has public domain, Creative Commons, and NASA items', () => {
  const mark = 'http://creativecommons.org/publicdomain/mark/1.0/';
  assert.equal(isInCatalog({ licenseurl: mark, year: '1940' }), true);
  assert.equal(isInCatalog({ licenseurl: mark, year: '1999' }), false);
  assert.equal(isInCatalog({ licenseurl: mark }), false);
  assert.equal(
    isInCatalog({ licenseurl: 'http://creativecommons.org/licenses/by/3.0/' }),
    true,
  );
  assert.equal(isInCatalog({ year: '1940' }), false);
  assert.equal(isInCatalog({ collection: ['nasa'] }), true);
});

test('encodings group by original, episodes sort naturally', () => {
  const files = [
    { name: 'ep10.mp4', source: 'original', height: '480' },
    { name: 'ep2.mpeg', source: 'original' },
    {
      name: 'ep2_512kb.mp4',
      source: 'derivative',
      original: 'ep2.mpeg',
      height: '240',
    },
    {
      name: 'ep2.mp4',
      source: 'derivative',
      original: 'ep2.mpeg',
      height: '480',
    },
    { name: 'ep2.asr.srt' },
    { name: 'ep10.es.srt' },
  ];
  const groups = groupVideos(files);
  assert.deepEqual(
    groups.map(({ variants }) => variants.map(({ name }) => name)),
    [['ep2.mp4', 'ep2_512kb.mp4'], ['ep10.mp4']],
  );
  assert.deepEqual(subtitlesFor(files, groups[0], 2), [
    { name: 'ep2.asr.srt', label: 'Automatic captions' },
  ]);
  assert.deepEqual(subtitlesFor(files, groups[1], 2), [
    { name: 'ep10.es.srt', label: 'ES' },
  ]);
});

test('SubRip becomes valid WebVTT', () => {
  assert.equal(
    toVTT('\uFEFF1\r\n00:01:01,95 --> 00:01:08,940\r\nHi, 1,95'),
    'WEBVTT\n\n1\n00:01:01.950 --> 00:01:08.940\nHi, 1,95',
  );
});
