import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, setLogLevel, writeBatch } from 'firebase/firestore'
import { projectId, requireEmulators, profile, trip, place, choice, storedTime, putTrip, changeTrip, tripBatch } from './helpers.mjs'

requireEmulators()
setLogLevel('silent')
let env, alice, bob, guest
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port: 8080,
    rules: await readFile(new URL('../../../firebase/firestore.rules', import.meta.url), 'utf8') } })
  alice = env.authenticatedContext('alice').firestore()
  bob = env.authenticatedContext('bob').firestore()
  guest = env.unauthenticatedContext().firestore()
})
beforeEach(async () => env.clearFirestore())
after(async () => env?.cleanup())

test('Profile: owner creates/reads/updates; guest and another user cannot read, list or write it', async () => {
  await assertSucceeds(setDoc(doc(alice, 'users/alice'), profile()))
  await assertSucceeds(getDoc(doc(alice, 'users/alice')))
  await assertSucceeds(updateDoc(doc(alice, 'users/alice'), { bio: '본인 수정', updatedAt: serverTimestamp() }))
  for (const client of [bob, guest]) {
    await assertFails(getDoc(doc(client, 'users/alice')))
    await assertFails(getDocs(collection(client, 'users')))
    await assertFails(setDoc(doc(client, 'users/alice'), profile()))
    await assertFails(updateDoc(doc(client, 'users/alice'), { bio: '공격', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(client, 'users/alice')))
  }
  assert.equal((await getDoc(doc(alice, 'users/alice'))).data().bio, '본인 수정')
})

test('Profile: rejects forged UID, timestamps, unknown fields, duplicate categories and immutable changes', async () => {
  for (const invalid of [{ uid: 'bob' }, { admin: true }, { createdAt: storedTime() }, { updatedAt: storedTime() },
    { travelInterests: ['culture', 'culture'] }, { preferredLanguage: 'invalid' }, { photoURL: 'http://unsafe.test/p.jpg' }]) {
    await assertFails(setDoc(doc(alice, 'users/alice'), profile('alice', invalid)))
  }
  await setDoc(doc(alice, 'users/alice'), profile())
  await assertFails(updateDoc(doc(alice, 'users/alice'), { uid: 'bob', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(alice, 'users/alice'), { createdAt: storedTime(), updatedAt: serverTimestamp() }))
})

test('Trips: owner CRUD/list succeeds; guest and another account are denied without changing data', async () => {
  await assertSucceeds(putTrip(alice, 'users/alice/trips/one', trip()))
  await assertSucceeds(getDocs(collection(alice, 'users/alice/trips')))
  await assertSucceeds(changeTrip(alice, 'users/alice/trips/one', { title: '본인 수정', updatedAt: serverTimestamp() }))
  for (const client of [bob, guest]) {
    await assertFails(getDoc(doc(client, 'users/alice/trips/one')))
    await assertFails(getDocs(collection(client, 'users/alice/trips')))
    await assertFails(putTrip(client, 'users/alice/trips/other', trip()))
    await assertFails(updateDoc(doc(client, 'users/alice/trips/one'), { title: '공격', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(doc(client, 'users/alice/trips/one')))
  }
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/one'))).data().title, '본인 수정')
  await assertFails(deleteDoc(doc(alice, 'users/alice/trips/one')))
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/one/days/0'))).exists(), true)
  const deletion = writeBatch(alice)
  deletion.delete(doc(alice, 'users/alice/trips/one/days/0'))
  deletion.delete(doc(alice, 'users/alice/trips/one'))
  await assertSucceeds(deletion.commit())
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/one'))).exists(), false)
})

test('Trips: rejects invalid top-level data, spoofed timestamps and changing creation time', async () => {
  for (const invalid of [{ title: ' ' }, { title: 'a'.repeat(81) }, { region: '없는 지역' }, { budget: -1 }, { budget: 0.5 },
    { style: 'unsupported' }, { owner: 'bob' }, { updatedAt: storedTime() }, { days: [] }, { createdAt: storedTime() }]) {
    await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip(invalid)))
  }
  const missing = trip(); delete missing.budget
  await assertFails(putTrip(alice, 'users/alice/trips/invalid', missing))
  await putTrip(alice, 'users/alice/trips/one', trip())
  await assertFails(updateDoc(doc(alice, 'users/alice/trips/one'), { createdAt: storedTime(), updatedAt: serverTimestamp() }))
})

test('Trips: rejects impossible dates, reversed/long ranges and mismatched day counts', async () => {
  for (const invalid of [{ startDate: '2026-02-30', endDate: '2026-02-30' }, { startDate: '2026-13-01', endDate: '2026-13-01' },
    { startDate: '1999-12-13' }, { startDate: '2100-02-29', endDate: '2100-02-29' },
    { endDate: '2026-12-12' }, { endDate: '2026-12-20' }, { endDate: '2026-12-14' }]) {
    await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip(invalid)))
  }
  await assertSucceeds(putTrip(alice, 'users/alice/trips/leap', trip({ startDate: '2028-02-29', endDate: '2028-02-29' })))
  await assertSucceeds(putTrip(alice, 'users/alice/trips/boundary', trip({ startDate: '2099-12-31', endDate: '2100-01-01',
    days: [trip().days[0], { visits: [] }] })))
})

test('Trips: validates every nested visit instead of trusting browser validation', async () => {
  const invalidVisits = [
    { ...trip().days[0].visits[0], time: '29:99' }, { place: place(), reason: 42, time: '09:30' },
    ...[{ latitude: 91 }, { longitude: NaN }, { region: '부산' }, { category: 'admin' }, { id: 'not-an-id' },
      { name: '' }, { name: ['wrong type'] }, { injected: true }, { eventStart: '2026-12-13' }]
      .map(invalid => ({ place: place('1', invalid), reason: '검증', time: '09:30' })),
  ]
  for (const visit of invalidVisits) await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ days: [{ visits: [visit] }] })))
  const missing = place(); delete missing.address
  await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ days: [{ visits: [{ place: missing, reason: '', time: '09:30' }] }] })))
})

test('Trips: validates the last day and last visit, daily capacity and duplicate destinations', async () => {
  const days = Array.from({ length: 7 }, (_, d) => ({ visits: Array.from({ length: 4 }, (_, v) => ({
    place: place(String(1 + d * 4 + v)), reason: '검증', time: '09:30',
  })) }))
  await assertSucceeds(putTrip(alice, 'users/alice/trips/max', trip({ endDate: '2026-12-19', days })))
  const wrong = structuredClone(days); wrong[6].visits[3].time = '99:00'
  await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ endDate: '2026-12-19', days: wrong })))
  const full = structuredClone(days); full[6].visits.push({ ...full[6].visits[0] })
  await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ endDate: '2026-12-19', days: full })))
  const repeated = structuredClone(days); repeated[6].visits[3].place.id = '1'
  await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ endDate: '2026-12-19', days: repeated })))
})

test('Trips: festival visits must fall inside their valid official dates', async () => {
  const visit = (eventStart, eventEnd) => ({ place: place('8', { category: 'festival', eventStart, eventEnd }), reason: '축제', time: '09:30' })
  await assertSucceeds(putTrip(alice, 'users/alice/trips/festival', trip({ days: [{ visits: [visit('2026-12-13', '2026-12-14')] }] })))
  for (const [start, end] of [['2026-12-14', '2026-12-15'], ['2026-12-01', '2026-12-12'], ['2026-02-30', '2026-12-14'], [null, null]]) {
    await assertFails(putTrip(alice, 'users/alice/trips/invalid', trip({ days: [{ visits: [visit(start, end)] }] })))
  }
})

test('Choices: only owner reads/creates/removes interest; source data and removal history cannot be rewritten', async () => {
  await assertSucceeds(setDoc(doc(alice, 'users/alice/travelChoices/1'), choice()))
  for (const client of [bob, guest]) {
    await assertFails(getDoc(doc(client, 'users/alice/travelChoices/1')))
    await assertFails(setDoc(doc(client, 'users/alice/travelChoices/2'), choice('2')))
    await assertFails(updateDoc(doc(client, 'users/alice/travelChoices/1'), { decision: 'removed', updatedAt: serverTimestamp() }))
  }
  await assertFails(updateDoc(doc(alice, 'users/alice/travelChoices/1'), { description: '출처 덮어쓰기', updatedAt: serverTimestamp() }))
  await assertSucceeds(updateDoc(doc(alice, 'users/alice/travelChoices/1'), { decision: 'removed', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(alice, 'users/alice/travelChoices/1'), { decision: 'interested', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(doc(alice, 'users/alice/travelChoices/1')))
  assert.equal((await getDoc(doc(alice, 'users/alice/travelChoices/1'))).data().decision, 'removed')
})

test('Preferences: owner-only access and valid categories; unspecified collections stay denied', async () => {
  const value = { categories: ['culture'], updatedAt: serverTimestamp() }
  await assertSucceeds(setDoc(doc(alice, 'users/alice/travelPreferences/main'), value))
  for (const client of [bob, guest]) {
    await assertFails(getDoc(doc(client, 'users/alice/travelPreferences/main')))
    await assertFails(setDoc(doc(client, 'users/alice/travelPreferences/main'), value))
  }
  await assertFails(setDoc(doc(alice, 'users/alice/travelPreferences/main'), { ...value, categories: ['culture', 'culture'] }))
  await assertFails(setDoc(doc(alice, 'unknown/one'), { public: true }))
})

test('Denied batch is atomic and leaves the original owner data unchanged', async () => {
  await putTrip(alice, 'users/alice/trips/one', trip())
  const batch = tripBatch(bob, 'users/bob/trips/own', trip())
  batch.update(doc(bob, 'users/alice/trips/one'), { title: '공격', updatedAt: serverTimestamp() })
  await assertFails(batch.commit())
  assert.equal((await getDoc(doc(bob, 'users/bob/trips/own'))).exists(), false)
  assert.equal((await getDoc(doc(bob, 'users/bob/createRequests/own'))).exists(), false)
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/one'))).data().title, '권한 검증 여행')
})

test('Day documents are owner-only and cannot be changed independently of the matching trip transaction', async () => {
  await putTrip(alice, 'users/alice/trips/one', trip())
  for (const client of [bob, guest]) {
    await assertFails(getDoc(doc(client, 'users/alice/trips/one/days/0')))
    await assertFails(getDocs(collection(client, 'users/alice/trips/one/days')))
    await assertFails(updateDoc(doc(client, 'users/alice/trips/one/days/0'), { visits: [], updatedAt: serverTimestamp() }))
  }
  await assertFails(updateDoc(doc(alice, 'users/alice/trips/one/days/0'), { visits: [], updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(doc(alice, 'users/alice/trips/one/days/0')))
  const { days, ...metadata } = trip()
  await assertFails(setDoc(doc(alice, 'users/alice/trips/incomplete'), { ...metadata, schemaVersion: 2, dayPlaceIds: [{ ids: ['1'] }] }))
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/one/days/0'))).data().visits.length, 1)
})

test('The maximum seven-day trip with four festivals each day stays within Rules evaluation limits', async () => {
  const days = Array.from({ length: 7 }, (_, d) => ({ visits: Array.from({ length: 4 }, (_, v) => ({
    place: place(String(1 + d * 4 + v), { category: 'festival', eventStart: '2026-12-13', eventEnd: '2026-12-19' }),
    reason: '축제 검증', time: '09:30',
  })) }))
  for (let count = 1; count <= 4; count++) {
    await assertSucceeds(putTrip(alice, `users/alice/trips/festivals-${count}`, trip({ days: [{ visits: days[0].visits.slice(0, count) }] })))
  }
  await assertSucceeds(putTrip(alice, 'users/alice/trips/max-festivals', trip({ endDate: '2026-12-19', days })))
})

test('Create receipts are owner-only, immutable, paired with creation and prevent replay after deletion', async () => {
  const ref = doc(alice, 'users/alice/createRequests/request')
  const receipt = { kind: 'trip', fingerprint: '0'.repeat(64), createdAt: serverTimestamp() }
  await assertFails(setDoc(ref, receipt))
  await putTrip(alice, 'users/alice/trips/request', trip())
  await assertFails(getDoc(doc(bob, ref.path)))
  await assertFails(getDoc(doc(guest, ref.path)))
  await assertFails(updateDoc(ref, { fingerprint: '1'.repeat(64) }))
  await assertFails(deleteDoc(ref))
  const remove = writeBatch(alice)
  remove.delete(doc(alice, 'users/alice/trips/request'))
  remove.delete(doc(alice, 'users/alice/trips/request/days/0'))
  await assertSucceeds(remove.commit())
  await assertFails(putTrip(alice, 'users/alice/trips/request', trip()))
  assert.equal((await getDoc(doc(alice, 'users/alice/trips/request'))).exists(), false)
  assert.equal((await getDoc(ref)).exists(), true)
})
