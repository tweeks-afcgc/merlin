'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { deleteReview } from './actions'

export default function DeleteReviewButton({ reviewId, type }: { reviewId: string; type: 'referee' | 'manager' }) {
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const router = useRouter()

  async function handleDelete() {
    setDeleting(true)
    const result = await deleteReview(reviewId, type)
    if (result?.error) {
      setDeleting(false)
      setConfirming(false)
      alert(result.error)
      return
    }
    router.refresh()
  }

  if (confirming) {
    return (
      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          title="Confirm delete"
          className="w-7 h-7 flex items-center justify-center rounded-md bg-red-100 text-red-700 hover:bg-red-200 transition disabled:opacity-50"
        >
          {deleting ? (
            <span className="text-xs">…</span>
          ) : (
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          title="Cancel"
          className="w-7 h-7 flex items-center justify-center rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      title="Delete link"
      className="w-7 h-7 flex items-center justify-center rounded-md transition flex-shrink-0 text-gray-400 hover:text-red-600 hover:bg-red-50"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
      </svg>
    </button>
  )
}
