import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, writeBatch, setLogLevel } from 'firebase/firestore'
import { requireEmulators, projectId } from './helpers.mjs'

requireEmulators(); setLogLevel('silent')
let env, alice, bob, guest
const future = { title: '노을 여행', displayName: '여행자', description: '같이 걸어요.', region: '제주', startDate: '2099-12-01', endDate: '2099-12-03', style: 'relaxed', interests: ['nature'] }
function put(client, id = 'one', extra = {}, email = 'hello@example.test') {
  const batch = writeBatch(client)
  batch.set(doc(client, `users/alice/createRequests/${id}`), { kind: 'mate', fingerprint: '0'.repeat(64), createdAt: serverTimestamp() })
  batch.set(doc(client, `matePosts/${id}`), { ...future, ownerId: 'alice', status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra })
  batch.set(doc(client, `matePosts/${id}/private/contact`), { email, updatedAt: serverTimestamp() })
  return batch.commit()
}
before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host: '127.0.0.1', port: 8080, rules: await readFile(new URL('../../../firebase/firestore.rules', import.meta.url), 'utf8') } })
  alice = env.authenticatedContext('alice').firestore(); bob = env.authenticatedContext('bob').firestore(); guest = env.unauthenticatedContext().firestore()
})
beforeEach(async () => env.clearFirestore())
after(async () => env?.cleanup())

test('Mates: public board excludes email; only signed-in members can read an open contact, never list private data', async () => {
  await assertSucceeds(put(alice))
  const result = await assertSucceeds(getDocs(collection(guest, 'matePosts')))
  assert.equal(result.size, 1); assert.equal('email' in result.docs[0].data(), false)
  await assertFails(getDoc(doc(guest, 'matePosts/one/private/contact')))
  await assertSucceeds(getDoc(doc(bob, 'matePosts/one/private/contact')))
  await assertFails(getDocs(collection(bob, 'matePosts/one/private')))
  await updateDoc(doc(alice, 'matePosts/one'), { status: 'closed', updatedAt: serverTimestamp() })
  await assertFails(getDoc(doc(bob, 'matePosts/one/private/contact')))
  await assertSucceeds(getDoc(doc(alice, 'matePosts/one/private/contact')))
  await assertSucceeds(put(alice, 'expired'))
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'matePosts/expired'), { startDate: '2000-01-01', endDate: '2000-01-01' }))
  await assertFails(getDoc(doc(bob, 'matePosts/expired/private/contact')))
})
test('Mates: blocks foreign writes, spoofed owners, invalid data and orphan contacts', async () => {
  await assertFails(put(guest)); await assertFails(put(bob))
  for (const change of [{ title: ' ' }, { title: 'x'.repeat(81) }, { ownerId: 'bob' }, { startDate: '2099-02-30' }, { endDate: '2100-01-01' }, { interests: ['nature', 'nature'] }, { email: 'leaked@example.test' }, { style: 'bad' }]) await assertFails(put(alice, 'bad', change))
  for (const email of ['bad', 'hello world@example.test']) await assertFails(put(alice, 'bad', {}, email))
  await assertFails(setDoc(doc(alice, 'matePosts/orphan/private/contact'), { email: 'a@example.test', updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(alice, 'matePosts/no-contact'), { ...future, ownerId: 'alice', status: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))
  await put(alice)
  await assertFails(updateDoc(doc(bob, 'matePosts/one'), { title: 'foreign', updatedAt: serverTimestamp() }))
  await assertFails(updateDoc(doc(alice, 'matePosts/one'), { ownerId: 'bob', updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(bob, 'matePosts/one/private/contact'), { email: 'b@example.test', updatedAt: serverTimestamp() }))
  await assertFails(setDoc(doc(alice, 'matePosts/one/private/contact'), { email: 'a@example.test', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(doc(bob, 'matePosts/one')))
})
test('Mates: deletion must remove both post and private contact atomically', async () => {
  await put(alice)
  await assertFails(deleteDoc(doc(alice, 'matePosts/one')))
  await assertFails(deleteDoc(doc(alice, 'matePosts/one/private/contact')))
  const batch = writeBatch(alice); batch.delete(doc(alice, 'matePosts/one/private/contact')); batch.delete(doc(alice, 'matePosts/one'))
  await assertSucceeds(batch.commit())
  assert.equal((await getDoc(doc(guest, 'matePosts/one'))).exists(), false)
})

test('Mates: server rejects closed edits, bundled reopen-and-edit, expired transitions and expired creation', async () => {
  await put(alice)
  const ref = doc(alice, 'matePosts/one')
  await updateDoc(ref, { status: 'closed', updatedAt: serverTimestamp() })
  await assertFails(updateDoc(ref, { title: '마감 후 변경', updatedAt: serverTimestamp() }))
  const edit = writeBatch(alice)
  edit.update(ref, { status: 'open', title: '재모집과 내용 변경 동시 요청', updatedAt: serverTimestamp() })
  edit.set(doc(alice, 'matePosts/one/private/contact'), { email: 'new@example.test', updatedAt: serverTimestamp() })
  await assertFails(edit.commit())
  assert.equal((await getDoc(ref)).data().status, 'closed')
  assert.equal((await getDoc(doc(alice, 'matePosts/one/private/contact'))).data().email, 'hello@example.test')
  await assertSucceeds(updateDoc(ref, { status: 'open', updatedAt: serverTimestamp() }))
  await env.withSecurityRulesDisabled(context => updateDoc(doc(context.firestore(), 'matePosts/one'), { endDate: '2000-01-01', startDate: '2000-01-01', status: 'closed' }))
  await assertFails(updateDoc(ref, { status: 'open', updatedAt: serverTimestamp() }))
  await assertFails(put(alice, 'past', { startDate: '2000-01-01', endDate: '2000-01-01' }))
  assert.equal((await getDoc(doc(alice, 'users/alice/createRequests/past'))).exists(), false)
})

test('Mates: a failed contact write rolls back the post and receipt; an unchanged request can then succeed', async () => {
  await assertFails(put(alice, 'retry', {}, 'invalid'))
  assert.equal((await getDoc(doc(alice, 'matePosts/retry'))).exists(), false)
  assert.equal((await getDoc(doc(alice, 'users/alice/createRequests/retry'))).exists(), false)
  await assertSucceeds(put(alice, 'retry'))
  assert.equal((await getDoc(doc(alice, 'matePosts/retry'))).exists(), true)
})
