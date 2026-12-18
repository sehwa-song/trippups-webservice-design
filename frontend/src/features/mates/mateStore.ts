import { collection, doc, getDocFromServer, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore'
import { travelDb } from '../travel/firebaseClient'
import { createOnce } from '../travel/createRequest'
import { validateContact, validateMateDraft, validateMateAction, type MateDraft, type MatePost } from './mates'

function postsCollection() {
  if (!travelDb) throw new Error('모집글 저장소에 연결하지 못했습니다.')
  return collection(travelDb, 'matePosts')
}

export function watchMatePosts(onPosts: (posts: MatePost[], unreadable: boolean) => void, onError: () => void) {
  return onSnapshot(query(postsCollection(), orderBy('createdAt', 'desc'), limit(100)), { includeMetadataChanges: true }, snapshot => {
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
    const posts = snapshot.docs.flatMap(item => {
      try {
        const post = { ...item.data(), id: item.id } as MatePost
        validateMateDraft(post)
        if (typeof post.ownerId !== 'string' || !['open', 'closed'].includes(post.status)
          || !(post.createdAt instanceof Timestamp) || !(post.updatedAt instanceof Timestamp)) return []
        return [post]
      } catch { return [] }
    })
    onPosts(posts, posts.length !== snapshot.size)
  }, onError)
}

function fields(draft: MateDraft) {
  validateMateDraft(draft)
  return { title: draft.title.trim(), displayName: draft.displayName.trim(), description: draft.description.trim(),
    region: draft.region, startDate: draft.startDate, endDate: draft.endDate, style: draft.style, interests: [...draft.interests] }
}

export async function saveMatePost(uid: string, draft: MateDraft, contact: string, previous: MatePost | null, requestId?: string) {
  const data = fields(draft), email = validateContact(contact)
  const collection = postsCollection()
  if (!previous) {
    return createOnce(uid, requestId, 'mate', JSON.stringify({ ...data, email }), (transaction, ref) => {
      validateMateAction({ status: 'open', endDate: data.endDate }, 'edit')
      transaction.set(ref, { ...data, ownerId: uid, status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      transaction.set(doc(ref, 'private', 'contact'), { email, updatedAt: serverTimestamp() })
    })
  }
  const ref = doc(collection, previous.id)
  await runTransaction(travelDb!, async transaction => {
    const current = await transaction.get(ref)
    checkVersion(current.data(), uid, previous)
    validateMateAction(current.data() as MatePost, 'edit')
    transaction.update(ref, { ...data, updatedAt: serverTimestamp() })
    transaction.set(doc(ref, 'private', 'contact'), { email, updatedAt: serverTimestamp() })
  })
  return previous.id
}

function checkVersion(value: Record<string, unknown> | undefined, uid: string, previous: MatePost) {
  if (value?.ownerId !== uid) throw new Error('본인이 작성한 모집글만 변경할 수 있습니다.')
  if (!(value.updatedAt instanceof Timestamp) || !value.updatedAt.isEqual(previous.updatedAt)) throw new Error('모집글이 다른 화면에서 변경됐습니다. 새로 불러온 뒤 다시 시도해 주세요.')
}

export async function changeMateStatus(uid: string, previous: MatePost, remove = false) {
  const ref = doc(postsCollection(), previous.id)
  await runTransaction(travelDb!, async transaction => {
    const current = await transaction.get(ref)
    checkVersion(current.data(), uid, previous)
    if (remove) {
      transaction.delete(doc(ref, 'private', 'contact'))
      transaction.delete(ref)
    } else {
      validateMateAction(current.data() as MatePost, previous.status === 'open' ? 'close' : 'reopen')
      transaction.update(ref, { status: previous.status === 'open' ? 'closed' : 'open', updatedAt: serverTimestamp() })
    }
  })
}

export async function readMateContact(id: string) {
  const result = await getDocFromServer(doc(postsCollection(), id, 'private', 'contact'))
  if (!result.exists()) throw new Error('연락처를 찾지 못했습니다.')
  return validateContact(result.data().email)
}
