/**
 * Client for the document RAG backend (server/rag.py, document_store.py).
 * Upload is multipart; everything else is JSON. No local fallback — there's
 * no sensible offline stand-in for "search the documents you uploaded," so
 * callers should show a clear error state if these reject.
 */

export async function uploadDocuments(sessionId, files) {
  const formData = new FormData()
  if (sessionId) formData.append('sessionId', sessionId)
  for (const file of files) formData.append('files', file)

  const res = await fetch('/api/documents/upload', { method: 'POST', body: formData })
  if (!res.ok) throw new Error(`documents/upload responded ${res.status}`)
  return res.json()
}

export async function deleteDocument(sessionId, documentId) {
  const res = await fetch(`/api/documents/${sessionId}/${documentId}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`documents delete responded ${res.status}`)
  return res.json()
}

export async function askDocuments({ sessionId, question, planContext }) {
  const res = await fetch('/api/documents/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, question, planContext }),
  })
  if (!res.ok) throw new Error(`documents/ask responded ${res.status}`)
  return res.json()
}
