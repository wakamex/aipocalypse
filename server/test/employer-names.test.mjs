import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAG_VOCABULARY } from '../../protocol/tag-vocabulary.mjs';
import { employerNames, loadEmployerNames } from '../employer-names.mjs';
import { enrollmentAttributes } from '../credential-eligibility.mjs';
import vocabulary from '../../protocol/tag-vocabulary-v2.public.json' with { type: 'json' };

const invented = () => ({ version: vocabulary.version, tags: TAG_VOCABULARY.map(tag => tag.kind === 'employer' ? { id: tag.id, label: 'Lab ' + tag.id, kind: tag.kind, key: 'lab-' + tag.id, parent: tag.parent, domains: [...tag.domains] } : { ...tag }) });

test('a private vocabulary must hash to the release schema', () => {
  assert.throws(() => employerNames(invented()), /release schema/);
});

test('curated string keys need the private employer names', () => {
  assert.throws(() => enrollmentAttributes('curated', { '1': 'lab-2' }, '1', null), /Unknown employer key/);
  const names = { ids: new Map([['lab-2', 2]]), labels: new Map([[2, 'Lab 2']]) };
  assert.deepEqual(enrollmentAttributes('curated', { '1': 'lab-2' }, '1', names), [1, 2, 4, 8, 0]);
  assert.deepEqual(enrollmentAttributes('curated', { '1': 2 }, '1', null), [1, 2, 4, 8, 0]);
});

// The operator's private vocabulary, when present, must load and name every employer.
test('the operator vocabulary matches the public release', { skip: !process.env.TAG_VOCABULARY_FILE }, () => {
  const names = loadEmployerNames(process.env.TAG_VOCABULARY_FILE);
  assert.equal(names.labels.size, TAG_VOCABULARY.filter(tag => tag.kind === 'employer').length);
});
