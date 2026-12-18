// 브라우저 오류·충돌 검증용. 고정된 로컬 demo Emulator에서만 동작합니다.
import { readFile } from 'node:fs/promises'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, collectionGroup, getDocs, writeBatch, serverTimestamp } from 'firebase/firestore'
import { requireEmulators, projectId } from './helpers.mjs'

requireEmulators()
const command = process.argv[2]
if (!['restore', 'deny-writes', 'remote-edit'].includes(command)) throw new Error('restore | deny-writes | remote-edit required')
const original = await readFile(new URL('../../../firebase/firestore.rules', import.meta.url), 'utf8')
let rules = original
if (command === 'deny-writes') {
  rules = rules.replace(/allow create: if owner\(uid\) && newCreateRequest\(uid, tripId, 'trip'\)[\s\S]*?;/, 'allow create: if false;')
    .replace('allow update: if owner(uid) && request.resource.data.createdAt == resource.data.createdAt && validTripMetadata(request.resource.data, uid, tripId);', 'allow update: if false;')
  if (rules === original) throw new Error('Trip rule replacement failed')
}
const env = await initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port: 8080, rules } })
try {
  if (command === 'remote-edit') {
    await env.withSecurityRulesDisabled(async context => {
      const items = await getDocs(collectionGroup(context.firestore(), 'trips'))
      const target = items.docs.find(item => item.data().title === '브라우저 권한 검증 여행')
      if (!target) throw new Error('Browser fixture trip not found')
      const batch = writeBatch(context.firestore())
      batch.update(target.ref, { title: '다른 화면에서 수정한 여행', updatedAt: serverTimestamp() })
      const days = await getDocs(collection(target.ref, 'days'))
      days.docs.forEach(day => batch.update(day.ref, { updatedAt: serverTimestamp() }))
      await batch.commit()
    })
  }
  console.log(`demo-trippups: ${command} completed`)
} finally {
  await env.cleanup()
}
