import assert from 'node:assert/strict'
import { collection, doc, getDoc, getDocs, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore'

export const projectId = 'demo-trippups'
export function requireEmulators() {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):8080$/, 'Run through npm run test:firebase; production access is forbidden')
  assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^(127\.0\.0\.1|localhost):9099$/)
  assert.equal(process.env.GCLOUD_PROJECT, projectId)
}
export const storedTime = () => Timestamp.fromMillis(1700000000000)
export const writeTimes = () => ({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
export function place(id = '1', overrides = {}) {
  return { id, name: `테스트 장소 ${id}`, region: '서울', category: 'culture', address: '서울 종로구',
    latitude: 37.58, longitude: 126.98, eventStart: null, eventEnd: null, ...overrides }
}
export function trip(overrides = {}) {
  return { title: '권한 검증 여행', region: '서울', startDate: '2026-12-13', endDate: '2026-12-13', budget: 100000,
    style: 'balanced', days: [{ visits: [{ place: place(), reason: '문화 취향', time: '09:30' }] }], ...writeTimes(), ...overrides }
}
export function profile(uid = 'alice', overrides = {}) {
  return { uid, displayName: '테스트 사용자', photoURL: '', bio: '', preferredLanguage: 'ko', travelInterests: ['culture'], ...writeTimes(), ...overrides }
}
export function choice(id = '1', overrides = {}) {
  const { eventStart, eventEnd, ...destination } = place(id)
  return { destination: { ...destination, imageUrl: '', imageLicense: '', tags: ['서울', '역사·문화'] },
    description: '검증용 장소', decision: 'interested', ...writeTimes(), ...overrides }
}

// 테스트는 화면 검사를 우회해 원시 저장 요청을 보내 Rules 자체를 검증합니다.
export function putTrip(client, path, value) {
  return getDoc(doc(client, path)).then(existing => tripBatch(client, path, value, !existing.exists()).commit())
}

export function tripBatch(client, path, value, create = true) {
  const { days, ...metadata } = value
  const batch = writeBatch(client)
  const ref = doc(client, path)
  if (create) batch.set(doc(client, `users/${path.split('/')[1]}/createRequests/${ref.id}`), {
    kind: 'trip', fingerprint: '0'.repeat(64), createdAt: serverTimestamp(),
  })
  batch.set(ref, { ...metadata, schemaVersion: 2, dayPlaceIds: days.map(day => ({ ids: day.visits.map(visit => visit.place.id) })) })
  days.forEach((day, index) => batch.set(doc(ref, 'days', String(index)), {
    index, visits: day.visits.map(visit => ({ ...visit, place: { ...visit.place,
      eventStart: eventTimestamp(visit.place.eventStart), eventEnd: eventTimestamp(visit.place.eventEnd),
    } })), placeIds: day.visits.map(visit => visit.place.id), updatedAt: serverTimestamp(),
  }))
  return batch
}

function eventTimestamp(value) {
  if (value === null || value instanceof Timestamp) return value
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? Timestamp.fromDate(date) : value
}

export async function changeTrip(client, path, changes) {
  const ref = doc(client, path)
  const metadata = (await getDoc(ref)).data()
  const documents = await getDocs(collection(ref, 'days'))
  const days = documents.docs.sort((a, b) => Number(a.id) - Number(b.id)).map(item => ({ visits: item.data().visits }))
  const { schemaVersion, dayPlaceIds, ...settings } = metadata
  return putTrip(client, path, { ...settings, days, ...changes })
}
