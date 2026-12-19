import test from 'node:test';
import assert from 'node:assert/strict';
import { presentationPartner } from './presentationPartner.ts';

const partner = {
  label: 'Gold Partner',
  src: '/partners/jane-street.png',
  alt: 'Jane Street',
  width: 1200,
  height: 339,
};

test('an Ascent contest carries its partner, whatever the case', () => {
  for (const title of ['Ascent Finale', 'ASCENT 2026', 'Grand final: ascent'])
    assert.deepEqual(presentationPartner(title), partner, title);
});

test('any other contest carries no partner', () => {
  for (const title of ['Monthly Challenge', 'Derive', ''])
    assert.equal(presentationPartner(title), null, title);
});

test('a missing title carries no partner', () => {
  assert.equal(presentationPartner(null), null);
  assert.equal(presentationPartner(undefined), null);
});
