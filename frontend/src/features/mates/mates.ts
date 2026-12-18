import type { Timestamp } from 'firebase/firestore'
import { isTripDate } from '../trips/tripDraftBuilder'
import { tripRegions, tripStyles, type TripStyle } from '../trips/plans'
import { categoryOptions, type TravelCategory } from '../travel/destinations'

export type MateDraft = { title: string; displayName: string; description: string; region: string;
  startDate: string; endDate: string; style: TripStyle; interests: TravelCategory[] }
export type MatePost = MateDraft & { id: string; ownerId: string; status: 'open' | 'closed'; createdAt: Timestamp; updatedAt: Timestamp }
export type MateFilters = { query: string; region: string; startDate: string; endDate: string; style: string }
export const emptyMateFilters: MateFilters = { query: '', region: '', startDate: '', endDate: '', style: '' }
export const todayInKorea = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date())

export function validateMateDraft(draft: MateDraft) {
  for (const [field, label, max] of [['title', '모집 제목', 80], ['displayName', '닉네임', 60], ['description', '여행 소개', 1000]] as const) {
    if (typeof draft[field] !== 'string' || !draft[field].trim() || draft[field].length > max) throw new Error(`${label}을(를) 1~${max}자로 입력해 주세요.`)
  }
  if (!tripRegions.includes(draft.region) || !Object.hasOwn(tripStyles, draft.style)) throw new Error('여행 지역과 스타일을 선택해 주세요.')
  const duration = (Date.parse(draft.endDate) - Date.parse(draft.startDate)) / 86400000
  if (!isTripDate(draft.startDate) || !isTripDate(draft.endDate) || duration < 0 || duration > 29) throw new Error('여행 기간은 시작일부터 최대 30일까지 선택할 수 있습니다.')
  if (!Array.isArray(draft.interests) || draft.interests.length > 6 || new Set(draft.interests).size !== draft.interests.length
    || draft.interests.some(value => !categoryOptions.includes(value))) throw new Error('여행 취향을 다시 선택해 주세요.')
}

export function validateContact(email: string) {
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('연락받을 이메일 주소를 확인해 주세요.')
  return email.trim()
}

export function isRecruiting(post: Pick<MatePost, 'status' | 'endDate'>, today = todayInKorea()) {
  return post.status === 'open' && post.endDate >= today
}

export function validateMateAction(post: Pick<MatePost, 'status' | 'endDate'>, action: 'edit' | 'close' | 'reopen', today = todayInKorea()) {
  if (post.endDate < today) throw new Error('여행 기간이 종료된 모집글은 변경할 수 없습니다. 새 모집글을 작성해 주세요.')
  if (action === 'reopen' ? post.status !== 'closed' : post.status !== 'open') {
    throw new Error(action === 'edit' ? '마감한 모집글은 다시 모집한 뒤 수정해 주세요.' : '모집 상태가 변경됐습니다. 목록을 새로 확인해 주세요.')
  }
}

export function findMates(posts: MatePost[], filters: MateFilters, interests: TravelCategory[], today = todayInKorea(), ownerId?: string) {
  const query = filters.query.trim().toLocaleLowerCase()
  const score = (post: MatePost) => post.interests.filter(value => interests.includes(value)).length
  return posts.filter(post => (ownerId ? post.ownerId === ownerId : isRecruiting(post, today))
    && (!filters.region || post.region === filters.region)
    && (!filters.style || post.style === filters.style)
    && (!filters.startDate || post.endDate >= filters.startDate)
    && (!filters.endDate || post.startDate <= filters.endDate)
    && (!query || `${post.title} ${post.description} ${post.displayName} ${post.region}`.toLocaleLowerCase().includes(query)))
    .sort((a, b) => score(b) - score(a))
}
