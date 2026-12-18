import { collection, doc, getDocFromServer, runTransaction, serverTimestamp, type DocumentReference, type Transaction, type DocumentData } from 'firebase/firestore'
import { travelDb } from './firebaseClient'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export function newCreateRequestId() {
  // getRandomValues also works on JCloud's HTTP address.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
}

/** The receipt and resource commit together. Receipts survive resource deletion. */
export async function createOnce(uid: string, requestId: string | undefined, kind: 'trip' | 'mate',
  payload: string, write: (transaction: Transaction, reference: DocumentReference) => void) {
  if (!travelDb) throw new Error('저장소에 연결하지 못했습니다.')
  if (!requestId || !/^[A-Za-z0-9_-]{1,80}$/.test(requestId)) throw new Error('등록 요청을 확인할 수 없습니다. 새 작성 화면을 열어 주세요.')
  const receipt = doc(travelDb, 'users', uid, 'createRequests', requestId)
  const fingerprint = bytesToHex(sha256(new TextEncoder().encode(payload)))
  const reference = kind === 'trip' ? doc(collection(travelDb, 'users', uid, 'trips'), requestId)
    : doc(collection(travelDb, 'matePosts'), requestId)
  function replay(saved: DocumentData, exists: boolean) {
    if (saved.kind !== kind || saved.fingerprint !== fingerprint) {
      throw new Error('이 등록 요청은 이미 처리됐습니다. 저장 목록을 확인한 뒤 새로 작성해 주세요.')
    }
    if (!exists) throw new Error('이미 등록 후 삭제된 항목입니다. 새 작성 화면을 열어 주세요.')
  }
  try {
    await runTransaction(travelDb, async transaction => {
      const saved = await transaction.get(receipt)
      const current = await transaction.get(reference)
      if (saved.exists()) {
        replay(saved.data(), current.exists())
        return
      }
      if (current.exists()) throw new Error('이미 사용된 등록 요청입니다. 새 작성 화면을 열어 주세요.')
      transaction.set(receipt, { kind, fingerprint, createdAt: serverTimestamp() })
      write(transaction, reference)
    })
  } catch (failure) {
    // Concurrent requests can lose the create precondition before transaction retry.
    // Confirm the immutable receipt on the server before acknowledging that request.
    let saved
    try { saved = await getDocFromServer(receipt) } catch { throw failure }
    if (!saved.exists()) throw failure
    const current = await getDocFromServer(reference)
    replay(saved.data(), current.exists())
  }
  return reference.id
}
