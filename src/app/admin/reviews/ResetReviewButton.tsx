'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { resetSubmittedReview } from './actions'

export default function ResetReviewButton({ reviewId, type }: { reviewId: string; type: 'referee' | 'manager' }) {
  const [open, setOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const router = useRouter()

  async function handleReset() {
    setResetting(true)
    const result = await resetSubmittedReview(reviewId, type)
    if (result?.error) {
      setResetting(false)
      alert(result.error)
      return
    }
    setOpen(false)
    router.refresh()
  }

  const label = type === 'referee' ? 'referee feedback' : 'manager feedback'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Remove submitted review"
        className="w-7 h-7 flex items-center justify-center rounded-md transition flex-shrink-0 text-gray-400 hover:text-red-600 hover:bg-red-50"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={e => { if (e.target === e.currentTarget) setOpen(false) }}
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-red-700" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900">Remove {label}?</h2>
                <p className="text-sm text-gray-500 mt-1 leading-relaxed">
                  This will permanently delete the submitted {label}, including all ratings and comments. The review link will return to the <strong>Incomplete</strong> tab so it can be resent and filled in again.
                </p>
                <p className="text-sm font-semibold text-red-700 mt-2">This cannot be undone.</p>
              </div>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={resetting}
                className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={resetting}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-sm font-semibold transition disabled:opacity-60"
              >
                {resetting ? 'Removing…' : 'Remove review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
