// node --experimental-strip-types --test src/lib/searchOptions.test.mjs  (npm test)
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { filterOptions } from './searchOptions.ts'

const stages = [
  { value: '1', label: 'Untouched' },
  { value: '2', label: 'Interview', group: 'Admission' },
  { value: '3', label: 'Prescreening Slot Booked', group: 'Admission' },
  { value: '4', label: 'DAY 2 - 48 HOURS AFTER REGISTRATION', hint: 'real students walked in to GCC School' },
  { value: '5', label: 'Résumé review' },
]
const values = (list) => list.map((o) => o.value)

describe('filterOptions (the search box of SearchSelect)', () => {
  test('a blank search keeps every option, in order', () => {
    assert.deepEqual(filterOptions(stages, ''), stages)
    assert.deepEqual(filterOptions(stages, '   '), stages)
  })

  test('matches part of a label, whatever the case', () => {
    assert.deepEqual(values(filterOptions(stages, 'untou')), ['1'])
    assert.deepEqual(values(filterOptions(stages, 'INTERVIEW')), ['2'])
  })

  test('every word must match, in any order', () => {
    assert.deepEqual(values(filterOptions(stages, 'slot book')), ['3'])
    assert.deepEqual(values(filterOptions(stages, 'booked slot')), ['3'])
    assert.deepEqual(values(filterOptions(stages, 'slot interview')), [])
  })

  test('also matches the group and the hint line (a template found by its message text)', () => {
    assert.deepEqual(values(filterOptions(stages, 'admission')), ['2', '3'])
    assert.deepEqual(values(filterOptions(stages, 'gcc school')), ['4'])
  })

  test('ignores accents and extra spaces', () => {
    assert.deepEqual(values(filterOptions(stages, 'resume')), ['5'])
    assert.deepEqual(values(filterOptions(stages, '  48   hours ')), ['4'])
  })

  test('no match gives an empty list', () => {
    assert.deepEqual(filterOptions(stages, 'zzz'), [])
  })
})
