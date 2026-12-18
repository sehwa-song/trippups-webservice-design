import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findMates as filterMates, emptyMateFilters, isRecruiting, validateContact, validateMateDraft, validateMateAction } from '../src/features/mates/mates.ts'
const findMates = (posts, filters, ...args) => filterMates(posts, { ...emptyMateFilters, ...filters }, ...args)

const draft = { title: '제주 바다 산책', displayName: '노을', description: '함께 걸어요.', region: '제주', startDate: '2026-12-14', endDate: '2026-12-16', style: 'relaxed', interests: ['nature'] }
test('Mate workflow permits editing and closing open posts, reopening closed posts, and rejects expired changes', () => {
  const open = { status: 'open', endDate: '2026-12-18' }, closed = { ...open, status: 'closed' }
  validateMateAction(open, 'edit', '2026-12-18')
  validateMateAction(open, 'close', '2026-12-18')
  validateMateAction(closed, 'reopen', '2026-12-18')
  assert.throws(() => validateMateAction(closed, 'edit', '2026-12-18'), /다시 모집/)
  assert.throws(() => validateMateAction(open, 'reopen', '2026-12-18'), /모집 상태/)
  for (const status of ['open', 'closed']) for (const action of ['edit', 'close', 'reopen']) {
    assert.throws(() => validateMateAction({ ...open, status }, action, '2026-12-19'), /기간이 종료/)
  }
})
test('Mate validation rejects invalid dates, long trips, unsupported values and blank/oversized content', () => {
  validateMateDraft(draft)
  for (const change of [{ startDate: '2026-02-30' }, { endDate: '2026-12-13' }, { endDate: '2027-01-13' }, { title: ' ' }, { title: 'a'.repeat(81) }, { region: '해외' }, { style: 'unknown' }, { interests: ['nature', 'nature'] }, { interests: ['bad'] }]) assert.throws(() => validateMateDraft({ ...draft, ...change }))
  assert.equal(validateContact(' hello@example.test '), 'hello@example.test')
  for (const email of ['', 'a@b', 'a b@example.test', 'a@example.test\nInjected']) assert.throws(() => validateContact(email))
})
test('Mate filters apply date overlap, Korean end-date expiration, ownership and common-interest order', () => {
  const posts = [
    { ...draft, id: 'a', ownerId: 'alice', status: 'open', interests: ['food'] },
    { ...draft, id: 'b', ownerId: 'bob', status: 'open' },
    { ...draft, id: 'closed', ownerId: 'alice', status: 'closed' },
    { ...draft, id: 'expired', ownerId: 'alice', status: 'open', endDate: '2026-12-13' },
  ]
  assert.equal(isRecruiting(posts[0], '2026-12-16'), true)
  assert.equal(isRecruiting(posts[0], '2026-12-17'), false)
  assert.deepEqual(findMates(posts, {}, ['nature'], '2026-12-14').map(p => p.id), ['b', 'a'])
  assert.deepEqual(findMates(posts, { startDate: '2026-12-16', endDate: '2026-12-20', query: '바다', region: '제주', style: 'relaxed' }, [], '2026-12-14').map(p => p.id), ['a', 'b'])
  assert.equal(findMates(posts, { startDate: '2026-12-17' }, [], '2026-12-14').length, 0)
  assert.equal(findMates(posts, { region: '서울' }, [], '2026-12-14').length, 0)
  assert.deepEqual(findMates(posts, {}, [], '2026-12-14', 'alice').map(p => p.id), ['a', 'closed', 'expired'])
})
