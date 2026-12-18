import { collection, doc, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp,
  type DocumentData, type DocumentReference } from 'firebase/firestore'
import { travelDb } from '../travel/firebaseClient'
import type { TripDraft } from './plans'
import { validateTripDraft } from './tripDraftBuilder'
import { createOnce } from '../travel/createRequest'

export type SavedTrip = TripDraft & { id: string; createdAt: Timestamp; updatedAt: Timestamp }

function tripsCollection(uid: string) {
  if (!travelDb) throw new Error('Firestore에 연결하지 못했습니다.')
  return collection(travelDb, 'users', uid, 'trips')
}

function validTrip(trip: SavedTrip) {
  try {
    validateTripDraft(trip)
    return trip.createdAt instanceof Timestamp && trip.updatedAt instanceof Timestamp
  } catch {
    return false
  }
}

export function watchTrips(uid: string, onTrips: (trips: SavedTrip[], unreadable: boolean) => void, onError: () => void) {
  let active = true
  let generation = 0
  const stop = onSnapshot(query(tripsCollection(uid), orderBy('updatedAt', 'desc')), { includeMetadataChanges: true }, async (result) => {
    const current = ++generation
    if (!result.metadata.fromCache && !result.metadata.hasPendingWrites) {
      try {
        const loaded = await Promise.all(result.docs.map(async item => {
          const data = item.data()
          if (data.schemaVersion !== 2) {
            const legacy = { ...data, id: item.id } as SavedTrip
            return validTrip(legacy) ? legacy : null
          }
          const snapshots = await getDocsFromServer(collection(item.ref, 'days'))
          const days = snapshots.docs.sort((a, b) => Number(a.id) - Number(b.id))
          if (!Array.isArray(data.dayPlaceIds) || days.length !== data.dayPlaceIds.length
            || days.some((day, index) => day.id !== String(index) || day.data().index !== index
              || !(day.data().updatedAt instanceof Timestamp) || !day.data().updatedAt.isEqual(data.updatedAt)
              || JSON.stringify(day.data().placeIds) !== JSON.stringify(data.dayPlaceIds[index]?.ids))) return null
          const { schemaVersion, dayPlaceIds, ...settings } = data
          const trip = { ...settings, id: item.id, days: days.map(day => ({ visits: day.data().visits.map((visit: TripDraft['days'][number]['visits'][number]) => ({
            ...visit, place: { ...visit.place, eventStart: readEventDate(visit.place.eventStart), eventEnd: readEventDate(visit.place.eventEnd) },
          })) })) } as SavedTrip
          return validTrip(trip) ? trip : null
        }))
        if (active && current === generation) {
          const trips = loaded.filter((trip): trip is SavedTrip => trip !== null)
          onTrips(trips, trips.length !== result.size)
        }
      } catch {
        if (active && current === generation) onError()
      }
    }
  }, onError)
  return () => { active = false; generation++; stop() }
}

type TripWriter = { set(reference: DocumentReference, data: DocumentData): unknown; delete(reference: DocumentReference): unknown }

function readEventDate(value: unknown): string | null {
  if (value === null) return null
  return value instanceof Timestamp ? value.toDate().toISOString().slice(0, 10) : String(value)
}

function writeTrip(writer: TripWriter, reference: DocumentReference, draft: TripDraft, createdAt: unknown) {
  const { title, region, startDate, endDate, budget, style, days } = draft
  writer.set(reference, { schemaVersion: 2, title, region, startDate, endDate, budget, style,
    dayPlaceIds: days.map(day => ({ ids: day.visits.map(visit => visit.place.id) })), createdAt, updatedAt: serverTimestamp() })
  days.forEach((day, index) => writer.set(doc(reference, 'days', String(index)), {
    index, visits: day.visits.map(visit => ({ ...visit, place: { ...visit.place,
      eventStart: visit.place.eventStart === null ? null : Timestamp.fromDate(new Date(`${visit.place.eventStart}T00:00:00Z`)),
      eventEnd: visit.place.eventEnd === null ? null : Timestamp.fromDate(new Date(`${visit.place.eventEnd}T00:00:00Z`)),
    } })), placeIds: day.visits.map(visit => visit.place.id), updatedAt: serverTimestamp(),
  }))
  for (let index = days.length; index < 7; index++) writer.delete(doc(reference, 'days', String(index)))
}

export async function saveTrip(uid: string, draft: TripDraft, previous: SavedTrip | null, requestId?: string) {
  validateTripDraft(draft)
  if (!draft.days.some(({ visits }) => visits.length)) throw new Error('방문 장소를 한 곳 이상 입력해 주세요.')
  if (!previous) {
    const { title, region, startDate, endDate, budget, style, days } = draft
    return createOnce(uid, requestId, 'trip', JSON.stringify({ title, region, startDate, endDate, budget, style, days }),
      (transaction, reference) => writeTrip(transaction, reference, draft, serverTimestamp()))
  }
  await editSavedTrip(uid, previous, draft)
  return previous.id
}

export async function deleteTrip(uid: string, previous: SavedTrip) {
  await editSavedTrip(uid, previous, null)
}

async function editSavedTrip(uid: string, previous: SavedTrip, draft: TripDraft | null) {
  if (!travelDb) throw new Error('Firestore에 연결하지 못했습니다.')
  const reference = doc(tripsCollection(uid), previous.id)
  await runTransaction(travelDb, async (transaction) => {
    const current = await transaction.get(reference)
    const updatedAt = current.data()?.updatedAt as Timestamp | undefined
    if (!updatedAt?.isEqual(previous.updatedAt)) {
      throw new Error('다른 화면에서 일정이 변경됐습니다. 저장 목록에서 일정을 다시 열어 주세요.')
    }
    if (draft) writeTrip(transaction, reference, draft, previous.createdAt)
    else {
      transaction.delete(reference)
      for (let index = 0; index < 7; index++) transaction.delete(doc(reference, 'days', String(index)))
    }
  })
}
