/** Table cell contents shared by the admin dish list and the student dish catalog. */

/** Bar for a 1-5 score. The API sends "-" or nothing when a dish has no score. */
export function ScoreBar({ label, score }: { label: string; score?: number | '-' | null }) {
  if (score == null || score === '-') return <span className="text-muted">—</span>

  return (
    <div className="flex items-center justify-center gap-2" title={`${label}: ${score}/5`}>
      <div className="w-12 h-1.5 bg-hairline rounded-full overflow-hidden">
        <div className="h-full bg-ink" style={{ width: `${(score / 5) * 100}%` }} />
      </div>
    </div>
  )
}

export function StarRating({ rating }: { rating?: string | null }) {
  if (!rating) return <span className="text-muted">No ratings</span>

  return (
    <div className="flex items-center justify-center gap-1">
      <span>★</span>
      <span>{rating}</span>
    </div>
  )
}

export function ItemClassBadge({ itemClass }: { itemClass?: string }) {
  const colors = itemClass === 'FIXED' ? 'bg-ink border-ink text-canvas' : 'bg-transparent border-hairline text-muted'
  return (
    <span className={`inline-flex px-2 py-1 rounded text-caption uppercase tracking-wider border ${colors}`}>
      {itemClass || 'ROTATING'}
    </span>
  )
}

export function VoteCount({ votes = 0, voters }: { votes?: number; voters: number }) {
  return (
    <>
      <span className={votes > 0 ? 'text-ink' : 'text-muted'}>{votes}</span>
      <span className="text-muted text-body-sm"> / {voters}</span>
    </>
  )
}
