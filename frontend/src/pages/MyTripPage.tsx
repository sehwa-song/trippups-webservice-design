import { FirebaseError } from 'firebase/app'
import type { User } from 'firebase/auth'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../features/auth/AuthProvider'
import { useProfile } from '../features/profile/ProfileProvider'
import { useTravelChoices } from '../features/travel/choices'
import { travelCategories } from '../features/travel/destinations'
import { tripRegions, tripStyles, type Recommendation, type TripDraft, type TripSettings, type TripStyle } from '../features/trips/plans'
import { travelPlanning } from '../features/trips/travelPlanningFacade'
import { validateTripSettings } from '../features/trips/tripDraftBuilder'
import { deleteTrip, saveTrip, watchTrips, type SavedTrip } from '../features/trips/tripStore'
import { newCreateRequestId } from '../features/travel/createRequest'
import TripSchedule from './TripSchedule'
import './TravelPages.css'
import './MyTripPage.css'
import TravelSelect from '../components/ui/TravelSelect'

function emptySettings(): TripSettings {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())
  return { region: '서울', startDate: today, endDate: today, budget: 0, style: 'balanced' }
}

function settingsOf({ region, startDate, endDate, budget, style }: TripSettings): TripSettings {
  return { region, startDate, endDate, budget, style }
}

function draftOf({ title, days, ...trip }: SavedTrip): TripDraft {
  return { ...settingsOf(trip), title, days }
}

function saveMessage(error: unknown, fallback: string) {
  if (error instanceof FirebaseError && error.code === 'permission-denied') {
    return '일정 저장 권한을 확인할 수 없습니다. 로그인 또는 Firestore 규칙 설정을 확인해 주세요.'
  }
  return error instanceof Error && !(error instanceof FirebaseError) ? error.message : fallback
}

function TripWorkspace({ user }: { user: User }) {
  const { profile, loading: profileLoading, error: profileError } = useProfile()
  const { choices, loading: choicesLoading, error: choicesError } = useTravelChoices(user.uid)
  const [trips, setTrips] = useState<SavedTrip[]>()
  const [listError, setListError] = useState(false)
  const [selectedId, setSelectedId] = useState<string>()
  const [edit, setEdit] = useState<{ draft: TripDraft; base: SavedTrip | null }>()
  const [settings, setSettings] = useState(emptySettings)
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  const createRequest = useRef<string | undefined>(undefined)
  const saving = useRef(false)
  const selected = trips?.find(({ id }) => id === selectedId) ?? null
  const draft = edit?.draft ?? (selected && draftOf(selected))
  const personalizedLoading = profileLoading || choicesLoading

  useEffect(() => {
    const reportError = () => { setTrips(undefined); setListError(true) }
    try {
      return watchTrips(user.uid, (items, unreadable) => { setTrips(items); setListError(unreadable) }, reportError)
    } catch {
      reportError()
    }
  }, [user.uid])

  useEffect(() => () => request.current?.abort(), [])

  function openTrip(trip: SavedTrip | null) {
    if (edit && !window.confirm('저장하지 않은 일정 변경을 지울까요?')) return
    setSelectedId(trip?.id)
    createRequest.current = undefined
    setSettings(trip ? settingsOf(trip) : emptySettings())
    setEdit(undefined)
    setRecommendations([])
    setConfirmDelete(false)
    setMessage('')
    setError('')
  }

  async function plan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft && !window.confirm('현재 일정의 장소와 순서를 새 추천으로 바꿀까요?')) return
    await fetchRecommendations(settings, true)
  }

  async function fetchRecommendations(values: TripSettings, replaceSchedule: boolean) {
    if (busy || personalizedLoading) return
    try {
      validateTripSettings(values)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '여행 조건을 확인해 주세요.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await travelPlanning.prepare(user, values, profile?.travelInterests ?? [], choices, controller.signal, draft?.title)
      if (controller.signal.aborted) return
      setRecommendations(result.recommendations)
      if (replaceSchedule && result.draft) {
        setEdit({
          base: edit?.base ?? selected,
          draft: result.draft,
        })
      }
      setMessage(result.recommendations.length
        ? replaceSchedule ? '추천 일정을 만들었습니다. 원하는 장소와 순서를 조정할 수 있습니다.' : '이 일정에 추가할 여행지를 불러왔습니다.'
        : '이 지역과 날짜에 좌표가 확인된 여행지를 찾지 못했습니다.')
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '여행지 후보를 불러오지 못했습니다.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }

  async function persist() {
    if (!edit || busy || saving.current) return
    const title = edit.draft.title.trim()
    if (!title || !edit.draft.days.some(({ visits }) => visits.length)) {
      setError('여행 이름과 방문 장소를 한 곳 이상 입력해 주세요.')
      return
    }
    saving.current = true
    setBusy(true)
    setMessage('')
    setError('')
    try {
      if (!edit.base) createRequest.current ??= newCreateRequestId()
      const id = await saveTrip(user.uid, { ...edit.draft, title }, edit.base, createRequest.current)
      setSelectedId(id)
      setEdit(undefined)
      createRequest.current = undefined
      setMessage('여행 일정을 저장했습니다.')
    } catch (failure) {
      setError(saveMessage(failure, '여행 일정을 저장하지 못했습니다. 다시 시도해 주세요.'))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  async function remove() {
    const target = edit?.base ?? selected
    if (!target || busy || saving.current) return
    saving.current = true
    setBusy(true)
    setMessage('')
    setError('')
    try {
      await deleteTrip(user.uid, target)
      createRequest.current = undefined
      setSelectedId(undefined)
      setEdit(undefined)
      setSettings(emptySettings())
      setRecommendations([])
      setConfirmDelete(false)
      setMessage('여행 일정을 삭제했습니다.')
    } catch (failure) {
      setError(saveMessage(failure, '여행 일정을 삭제하지 못했습니다. 다시 시도해 주세요.'))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return (
    <section className="travel-page" aria-labelledby="trip-title">
      <div className="travel-shell trip-shell">
        <header className="travel-heading">
          <div><span className="page-eyebrow">A JOURNEY OF YOUR OWN</span><h1 id="trip-title">내 여행</h1><p>여행 취향과 관심 여행지로 나만의 일정을 만들어 보세요.</p></div>
          <button className="travel-button" type="button" disabled={busy} onClick={() => openTrip(null)}>새 여행</button>
        </header>
        <div className="trip-layout">
          <aside className="trip-panel trip-library" aria-labelledby="trip-library-title">
            <h2 id="trip-library-title">저장한 여행</h2>
            {listError && <p role="alert">{trips ? '형식이 올바르지 않은 일정을 표시할 수 없습니다.' : '저장한 여행을 불러오지 못했습니다.'}</p>}
            {!listError && !trips && <p role="status">저장한 여행을 불러오는 중입니다.</p>}
            {!listError && trips?.length === 0 && <p>아직 저장한 여행이 없습니다.</p>}
            <ul>
              {trips?.map((trip) => (
                <li key={trip.id}><button className="trip-library-item" type="button" disabled={busy}
                  aria-pressed={trip.id === selectedId} onClick={() => openTrip(trip)}>
                  <strong>{trip.title}</strong><span>{trip.region} · {trip.startDate} ~ {trip.endDate}</span>
                </button></li>
              ))}
            </ul>
          </aside>
          <div className="trip-main">
            <form className="trip-panel trip-form" onSubmit={(event) => void plan(event)}>
              <h2>맞춤 일정 만들기</h2>
              <fieldset disabled={busy}>
                <label><span>여행 지역</span><TravelSelect label="일정 여행 지역" value={settings.region} onChange={value => setSettings({ ...settings, region: value })} options={tripRegions.map(value=>({value,label:value}))} /></label>
                <label><span>여행 스타일</span><TravelSelect label="일정 여행 스타일" value={settings.style} onChange={value => setSettings({ ...settings, style: value as TripStyle })} options={Object.entries(tripStyles).map(([value,label])=>({value,label}))} /></label>
                <label><span>시작일</span><input required type="date" min="2000-01-01" max="2100-12-31" value={settings.startDate}
                  onChange={(event) => setSettings({ ...settings, startDate: event.target.value, endDate: event.target.value > settings.endDate ? event.target.value : settings.endDate })} /></label>
                <label><span>종료일</span><input required type="date" min={settings.startDate} max="2100-12-31" value={settings.endDate}
                  onChange={(event) => setSettings({ ...settings, endDate: event.target.value })} /></label>
                <label><span>총예산 (원)</span><input type="number" min={0} max={100000000} step={1} value={settings.budget || ''}
                  placeholder="선택 입력" onChange={(event) => setSettings({ ...settings, budget: Number(event.target.value) })} /></label>
              </fieldset>
              {personalizedLoading && <p role="status">여행 취향과 관심 여행지를 불러오는 중입니다.</p>}
              {(profileError || choicesError) && <p role="status">일부 저장된 취향을 불러오지 못했습니다. 현재 입력한 조건으로 추천할 수 있습니다.</p>}
              <button className="travel-button travel-button-primary" type="submit" disabled={busy || personalizedLoading}>
                {draft ? '일정 다시 생성' : '맞춤 일정 생성'}
              </button>
            </form>
            {(message || error || busy) && <div className="travel-state">
              {busy && <p role="status">여행 정보를 처리하는 중입니다.</p>}
              {message && <p role="status">{message}</p>}
              {error && <p role="alert">{error}</p>}
            </div>}
            {draft && <section className="trip-panel" aria-labelledby="trip-schedule-title">
              <div className="trip-schedule-heading">
                <div><h2 id="trip-schedule-title">여행 일정</h2>
                  <p>{draft.region} · {draft.startDate} ~ {draft.endDate} · {tripStyles[draft.style]}</p>
                </div>
                <button className="travel-button" type="button" disabled={busy || personalizedLoading}
                  onClick={() => void fetchRecommendations(settingsOf(draft), false)}>추가 후보 불러오기</button>
              </div>
              <p>방문 시각은 제안입니다. 일정은 좌표 간 직선 거리와 취향을 기준으로 구성되며, 영업시간과 교통편은 방문 전에 확인해 주세요.</p>
              <TripSchedule draft={draft} recommendations={recommendations} disabled={busy}
                onChange={(next) => { setEdit({ draft: next, base: edit?.base ?? selected }); setMessage(''); setError('') }} />
              <div className="trip-actions">
                <button className="travel-button travel-button-primary" type="button" disabled={busy || !edit} onClick={() => void persist()}>일정 저장</button>
                {(edit?.base || selected) && <button className="travel-button" type="button" disabled={busy}
                  onClick={() => setConfirmDelete(true)}>일정 삭제</button>}
              </div>
              {confirmDelete && <div className="trip-actions">
                <p>저장한 여행을 삭제할까요?</p>
                <button className="travel-button" type="button" disabled={busy} onClick={() => void remove()}>삭제 확인</button>
                <button className="travel-button" type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>취소</button>
              </div>}
            </section>}
            {recommendations.length > 0 && <section className="trip-panel" aria-labelledby="trip-recommendations-title">
              <h2 id="trip-recommendations-title">추천 여행지</h2>
              <ul className="trip-recommendations">
                {recommendations.map(({ place, reason }) => <li key={place.id}>
                  <p className="trip-category">{travelCategories[place.category]}</p><strong>{place.name}</strong><p>{reason}</p>
                </li>)}
              </ul>
            </section>}
          </div>
        </div>
      </div>
    </section>
  )
}

export default function MyTripPage() {
  const { user } = useAuth()
  return user ? <TripWorkspace key={user.uid} user={user} /> : null
}
