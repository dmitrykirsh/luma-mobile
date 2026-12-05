'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');

const parser = readFileSync(path.join(__dirname, '../app/src/main/assets/parse.js'), 'utf8');

test('native playback finds seasons in both compact and formatted player pages', () => {
  const context = createContext();
  runInContext(parser, context);
  const url = 'https://example.invalid/episode.m3u8';
  const seasons = JSON.stringify([{ season: 2, episodes: [{ episode: 3, hls: url }] }]);

  for (const separator of [':', ': ', ' :\n  ']) {
    context.html = `<script>makePlayer({ seasons${separator}${seasons} });</script>`;
    const selected = runInContext('npSource(npParse(html), 2, 3)', context);
    assert.equal(selected?.hls, url);
  }
});
