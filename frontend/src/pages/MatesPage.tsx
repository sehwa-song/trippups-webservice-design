import { useEffect, useRef, useState, type FormEvent } from 'react'
import { newCreateRequestId } from '../features/travel/createRequest'
import { Link } from 'react-router-dom'
import { useAuth } from '../features/auth/AuthProvider'
import { useProfile } from '../features/profile/ProfileProvider'
import { categoryOptions, travelCategories } from '../features/travel/destinations'
import { tripRegions, tripStyles, type TripStyle } from '../features/trips/plans'
import { emptyMateFilters, findMates, isRecruiting, todayInKorea, type MateDraft, type MatePost } from '../features/mates/mates'
import { changeMateStatus, readMateContact, saveMatePost, watchMatePosts } from '../features/mates/mateStore'
import './TravelPages.css'
import './MatesPage.css'
import TravelSelect from '../components/ui/TravelSelect'
import TravelCheckbox from '../components/ui/TravelCheckbox'

const newDraft = (): MateDraft => ({ title: '', displayName: '', description: '', region: '서울', startDate: todayInKorea(), endDate: todayInKorea(), style: 'balanced', interests: [] })

export default function MatesPage() {
  const { user } = useAuth()
  const { profile } = useProfile()
  const [posts, setPosts] = useState<MatePost[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [filters, setFilters] = useState(emptyMateFilters)
  const [mine, setMine] = useState(false)
  const [editor, setEditor] = useState<{ uid: string; previous: MatePost | null; draft: MateDraft; email: string; requestId?: string } | null>(null)
  const inFlight = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const [contacts, setContacts] = useState<Record<string, string>>({})

  useEffect(() => {
    setLoading(true); setLoadError(false)
    try {
      return watchMatePosts((values, invalid) => { setPosts(values); setUnreadable(invalid); setLoading(false) }, () => { setLoadError(true); setLoading(false) })
    } catch { setLoadError(true); setLoading(false) }
  }, [attempt])

  const activeEditor = editor?.uid === user?.uid ? editor : null
  const visible = findMates(posts, filters, profile?.travelInterests ?? [], undefined, mine && user ? user.uid : undefined)
  const invalidRange = Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate)
  const updateDraft = (value: Partial<MateDraft>) => setEditor(current => current ? { ...current, draft: { ...current.draft, ...value } } : null)

  async function perform(action: () => Promise<void>, success = '') {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true); setError(''); setMessage('')
    try { await action(); setMessage(success) }
    catch (value) { setError(value instanceof Error && !('code' in value) ? value.message : '요청을 완료하지 못했습니다. 연결과 로그인 상태를 확인하고 다시 시도해 주세요.') }
    finally { inFlight.current = false; setBusy(false) }
  }

  function openNew() {
    if (!user) return
    setError(''); setMessage('')
    setEditor({ uid: user.uid, previous: null, requestId: newCreateRequestId(), draft: { ...newDraft(), displayName: profile?.displayName || user.displayName || '', interests: profile?.travelInterests ?? [] }, email: '' })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!user || !activeEditor) return
    await perform(async () => {
      await saveMatePost(user.uid, activeEditor.draft, activeEditor.email, activeEditor.previous, activeEditor.requestId)
      setEditor(null)
    }, activeEditor.previous ? '모집글을 수정했습니다.' : '모집글을 등록했습니다.')
  }

  return <section className="travel-page mates-page" aria-labelledby="mates-title">
    <header className="travel-heading mates-heading">
      <div><p className="eyebrow">TOGETHER, A LITTLE FURTHER</p><h1 id="mates-title">같은 풍경, 새로운 인연.</h1><p>취향과 일정이 맞는 메이트와 다음 여행을 함께해요.</p></div>
      {user ? <button className="travel-button travel-button-primary" onClick={openNew} disabled={busy}>메이트 모집하기</button> : <Link className="travel-button travel-button-primary" to="/login" state={{ returnTo: '/mates' }}>로그인하고 모집하기</Link>}
    </header>
    <div className="mates-intro"><span className="mates-sun" aria-hidden="true">☀</span><p>나의 여행에, 함께할 한 사람.<small>관심 여행 취향이 비슷한 모집글부터 보여드려요. 최근 등록한 100개 글을 기준으로 검색합니다.</small></p><Link to="/account">내 여행 취향 설정 →</Link></div>

    {activeEditor && <form className="mate-editor travel-auth-form" onSubmit={submit} aria-labelledby="mate-editor-title">
      <div className="mates-row"><h2 id="mate-editor-title">{activeEditor.previous ? '모집글 수정' : '새로운 여행의 시작'}</h2><button className="travel-button" type="button" disabled={busy} onClick={() => setEditor(null)}>취소</button></div>
      <fieldset disabled={busy} className="mate-inputs">
      <div className="mates-form-grid">
        <label>모집 제목<input required maxLength={80} value={activeEditor.draft.title} onChange={e => updateDraft({ title: e.target.value })} placeholder="제주 바다를 함께 걸을 메이트를 찾아요" /></label>
        <label>공개 닉네임<input required maxLength={60} value={activeEditor.draft.displayName} onChange={e => updateDraft({ displayName: e.target.value })} /></label>
        <label>여행 지역<TravelSelect label="모집 여행 지역" value={activeEditor.draft.region} onChange={value => updateDraft({ region: value })} options={tripRegions.map(value=>({value,label:value}))} /></label>
        <label>여행 속도<TravelSelect label="모집 여행 속도" value={activeEditor.draft.style} onChange={value => updateDraft({ style: value as TripStyle })} options={Object.entries(tripStyles).map(([value,label])=>({value,label}))} /></label>
        <label>여행 시작일<input type="date" required min="2000-01-01" max="2100-12-31" value={activeEditor.draft.startDate} onChange={e => updateDraft({ startDate: e.target.value })} /></label>
        <label>여행 종료일<input type="date" required min={activeEditor.draft.startDate} max="2100-12-31" value={activeEditor.draft.endDate} onChange={e => updateDraft({ endDate: e.target.value })} /></label>
      </div>
      <fieldset className="mates-interests"><legend>함께 즐기고 싶은 것</legend><div className="travel-category-options">{categoryOptions.map(value => <TravelCheckbox key={value} checked={activeEditor.draft.interests.includes(value)} onChange={() => updateDraft({ interests: activeEditor.draft.interests.includes(value) ? activeEditor.draft.interests.filter(item => item !== value) : [...activeEditor.draft.interests, value] })}>{travelCategories[value]}</TravelCheckbox>)}</div></fieldset>
      <label>여행 소개<textarea required maxLength={1000} rows={4} value={activeEditor.draft.description} onChange={e => updateDraft({ description: e.target.value })} placeholder="어떤 여행을 함께하고 싶은지 알려주세요. 여행 기간은 최대 30일입니다." /></label>
      <label>연락받을 이메일<input type="email" required maxLength={254} value={activeEditor.email} onChange={e => setEditor(current => current ? { ...current, email: e.target.value } : null)} /></label>
      </fieldset>
      <p className="mate-privacy">모집 정보와 닉네임은 공개됩니다. 이메일은 모집 중인 글에서 로그인한 회원에게만 표시됩니다. 마감 후에는 작성자만 확인할 수 있습니다.</p>
      <button className="travel-button travel-button-primary" type="submit" disabled={busy}>{busy ? '저장하는 중…' : activeEditor.previous ? '수정 저장' : '모집글 등록'}</button>
    </form>}

    <div className="mates-toolbar">
      <div className="mates-tabs" aria-label="모집글 범위"><button className="travel-button" aria-pressed={!mine || !user} onClick={() => setMine(false)}>모집 중인 여행</button>{user && <button className="travel-button" aria-pressed={mine} onClick={() => setMine(true)}>내 모집글</button>}</div>
      <div className="mates-filters">
        <label className="mates-search">검색<input type="search" placeholder="여행지, 제목, 닉네임" value={filters.query} onChange={e => setFilters({ ...filters, query: e.target.value })} /></label>
        <label>지역<TravelSelect label="모집글 지역 필터" value={filters.region} onChange={value => setFilters({ ...filters, region: value })} options={[{value:'',label:'모든 지역'},...tripRegions.map(value=>({value,label:value}))]} /></label>
        <label>여행 속도<TravelSelect label="모집글 속도 필터" value={filters.style} onChange={value => setFilters({ ...filters, style: value })} options={[{value:'',label:'모든 속도'},...Object.entries(tripStyles).map(([value,label])=>({value,label}))]} /></label>
        <label>가능 시작일<input type="date" value={filters.startDate} onChange={e => setFilters({ ...filters, startDate: e.target.value })} /></label>
        <label>가능 종료일<input type="date" min={filters.startDate || undefined} value={filters.endDate} onChange={e => setFilters({ ...filters, endDate: e.target.value })} /></label>
        <button className="travel-button" onClick={() => setFilters(emptyMateFilters)}>초기화</button>
      </div>
    </div>
    {message && <p className="travel-state" role="status">{message}</p>}
    {error && <p className="travel-state" role="alert">{error}</p>}
    {invalidRange && <p role="alert">가능 종료일을 시작일 이후로 선택해 주세요.</p>}
    {loading ? <p className="travel-state" role="status">함께할 여행을 불러오고 있어요.</p> : loadError ? <div className="travel-state" role="alert"><p>모집글을 불러오지 못했습니다.</p><button className="travel-button" onClick={() => setAttempt(value => value + 1)}>다시 불러오기</button></div> : <>
      {unreadable && <p className="travel-state" role="status">일부 모집글을 표시하지 못했습니다.</p>}
      <p className="mates-count" aria-live="polite">{invalidRange ? 0 : visible.length}개의 여행이 기다리고 있어요</p>
      {!invalidRange && visible.length > 0 ? <div className="mates-grid">{visible.map(post => {
        const own = user?.uid === post.ownerId
        const open = isRecruiting(post)
        const key = `${user?.uid}:${post.id}:${post.updatedAt.seconds}:${post.updatedAt.nanoseconds}`
        const email = user && (open || own) ? contacts[key] : undefined
        return <article className="mate-card" key={post.id} aria-label={post.title}>
          <div className="mate-card-top"><span>{post.region} · {tripStyles[post.style]}</span><span className={`mate-status ${open ? 'is-open' : ''}`}>{open ? '모집 중' : post.status === 'closed' ? '모집 마감' : '기간 종료'}</span></div>
          <h2>{post.title}</h2><p className="mate-dates">{post.startDate} — {post.endDate}</p><p className="mate-description">{post.description}</p>
          <div className="mate-tags">{post.interests.map(value => <span key={value}>{travelCategories[value]}{profile?.travelInterests.includes(value) ? ' · 나와 같아요' : ''}</span>)}</div>
          <div className="mate-author"><span aria-hidden="true">{post.displayName.slice(0, 1)}</span><strong>{post.displayName}</strong></div>
          <div className="mate-actions">
            {email ? <a className="travel-button travel-button-primary" href={`mailto:${encodeURIComponent(email)}`}>{email}</a> : !user ? <Link className="travel-button" to="/login" state={{ returnTo: '/mates' }}>로그인 후 연락처 보기</Link> : (open || own) && <button className="travel-button" disabled={busy} onClick={() => void perform(async () => { const value = await readMateContact(post.id); setContacts(current => ({ ...current, [key]: value })) })}>연락처 보기</button>}
            {own && <><button className="travel-button" disabled={busy || !open} onClick={() => void perform(async () => { const email = await readMateContact(post.id); setEditor({ uid: user.uid, previous: post, draft: { ...post }, email }); window.scrollTo({ top: 0, behavior: 'smooth' }) })}>수정</button><button className="travel-button" disabled={busy || post.endDate < todayInKorea()} onClick={() => void perform(async () => { await changeMateStatus(user.uid, post) }, post.status === 'open' ? '모집을 마감했습니다.' : '모집을 다시 열었습니다.')}>{post.status === 'open' ? '마감' : '다시 모집'}</button><button className="travel-button" disabled={busy} onClick={() => setConfirmId(post.id)}>삭제</button></>}
          </div>
          {own && !open && <p className="mate-privacy">{post.endDate < todayInKorea() ? '여행 기간이 종료되어 변경할 수 없습니다. 새 모집글을 작성해 주세요.' : '마감한 글은 다시 모집한 뒤 수정할 수 있습니다.'}</p>}
          {own && confirmId === post.id && <div className="mate-confirm"><p>이 모집글과 연락처를 삭제할까요?</p><button className="travel-button" disabled={busy} onClick={() => void perform(async () => { await changeMateStatus(user.uid, post, true); setConfirmId('') }, '모집글을 삭제했습니다.')}>삭제 확인</button><button className="travel-button" onClick={() => setConfirmId('')}>취소</button></div>}
        </article>
      })}</div> : <div className="mates-empty"><span aria-hidden="true">↗</span><h2>{mine && user ? '아직 등록한 모집글이 없어요.' : '다음 여행의 첫 메이트가 되어주세요.'}</h2><p>검색 조건을 바꾸거나 새로운 여행을 제안해 보세요.</p></div>}
    </>}
  </section>
}
