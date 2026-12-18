// Only the fixed local demo project is allowed. No production credentials are used.
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { deleteApp } from 'firebase/app'
import { doc, getDocFromServer, terminate } from 'firebase/firestore'
import { requireEmulators } from '../tests/firebase/helpers.mjs'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
process.env.GCLOUD_PROJECT ??= 'demo-trippups'
requireEmulators()

const { firebaseApp, firebaseAuth } = await import('../src/lib/firebase.ts')
const { travelDb } = await import('../src/features/travel/firebaseClient.ts')
const { initializeUserProfile, saveUserProfile } = await import('../src/features/profile/profileStore.ts')
const { saveMatePost, changeMateStatus } = await import('../src/features/mates/mateStore.ts')
const { saveTrip } = await import('../src/features/trips/tripStore.ts')
const password = 'TripPups-demo-1234!'

try {
  for (const letter of ['a', 'b']) {
    const email = `demo-${letter}@example.test`
    let user
    try { user = (await createUserWithEmailAndPassword(firebaseAuth, email, password)).user }
    catch (error) {
      if (error.code !== 'auth/email-already-in-use') throw error
      user = (await signInWithEmailAndPassword(firebaseAuth, email, password)).user
    }
    await initializeUserProfile(user)
    await saveUserProfile(user.uid, { displayName: `여행자 ${letter.toUpperCase()}`, travelInterests: ['culture', 'nature'] })
    const draft = { title: `${letter.toUpperCase()}의 서울 산책 메이트`, displayName: `여행자 ${letter.toUpperCase()}`, description: '경복궁과 북촌을 함께 둘러봐요. 로컬 시연용 모집글입니다.', region: '서울', startDate: '2099-12-01', endDate: '2099-12-03', style: 'balanced', interests: ['culture'] }
    const id = await saveMatePost(user.uid, draft, email, null, `demo-mate-${letter}`)
    if (letter === 'b') {
      const post = { ...(await getDocFromServer(doc(travelDb, 'matePosts', id))).data(), id }
      if (post.status === 'open') await changeMateStatus(user.uid, post)
    }
    await saveTrip(user.uid, { title: `${letter.toUpperCase()}의 서울 여행`, region: '서울', startDate: '2099-12-01', endDate: '2099-12-01', budget: 100000, style: 'balanced', days: [{ visits: [{ place: { id: '100', name: '경복궁', region: '서울', category: 'culture', address: '서울 종로구', latitude: 37.58, longitude: 126.98, eventStart: null, eventEnd: null }, time: '09:30', reason: '문화 여행' }] }] }, null, `demo-trip-${letter}`)
    await signOut(firebaseAuth)
  }
  console.log('로컬 demo-trippups에 A/B 계정, 모집 중·마감 글, 여행 일정을 준비했습니다. 계정 안내: docs/webservice-design.md')
} finally {
  await terminate(travelDb)
  await deleteApp(firebaseApp)
}
