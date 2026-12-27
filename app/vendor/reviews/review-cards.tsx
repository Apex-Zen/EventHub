import type { VendorReviewData } from '@/app/api/vendor/reviews/validation';

export default function ReviewCards({ data }: { data: VendorReviewData }) {
  const { summary } = data;
  const total = summary.total_reviews;
  return (
    <>
      {/* Top Stat Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">

        {/* Card 1: Public Score */}
        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-600 mb-1">Public score</p>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-bold font-serif text-ink-900">{summary.average_rating ?? '—'}</span>
            <span className="text-xs text-ink-500">out of 5</span>
          </div>
        </div>

        {/* Card 2: Reviews */}
        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-600 mb-1">Reviews</p>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-bold font-serif text-ink-900">{total}</span>
            <span className="text-xs text-ink-500">from completed events</span>
          </div>
        </div>

        {/* Card 3: 5-star share */}
        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-600 mb-1">5-star share</p>
          <div className="flex items-baseline space-x-2">
            <span className="text-3xl font-bold font-serif text-ink-900">{summary.five_star_percentage}%</span>
            <span className="text-xs text-ink-500">{summary.five_star_count} of {total}</span>
          </div>
        </div>

      </div>

      {/* Main Content Layout (Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

        {/* Left Column: Rating Breakdown (4 columns) */}
        <div className="lg:col-span-4 bg-white p-6 rounded-sm shadow-sm border border-line space-y-6">
          <h2 className="font-serif font-bold text-xl text-ink-900">Rating breakdown</h2>

          <div className="space-y-3 text-xs">

            {[5, 4, 3, 2, 1].map(stars => {
              const count = summary.rating_counts[stars];
              const width = total ? (count / total) * 100 : 0;
              return (
                <div key={stars} className="flex items-center space-x-3">
                  <span className="w-6 text-ink-600 font-medium">{stars} ★</span>
                  <div className="flex-1 bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div className={stars >= 4 ? 'bg-green-700 h-full rounded-full' : 'bg-green-700 h-full'} style={{ width: width + '%' }} />
                  </div>
                  <span className="w-6 text-right text-ink-500">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Latest Comments (8 columns) */}
        <div className="lg:col-span-8 bg-white p-6 rounded-sm shadow-sm border border-line space-y-4">

          <div className="flex justify-between items-center pb-2 border-b border-line">
            <h2 className="font-serif font-bold text-xl text-ink-900">Latest comments</h2>
            <span className="text-xs font-medium text-green-600 hover:underline">Newest first</span>
          </div>

          <div className="divide-y divide-line">

            {!total && <p role="status" className="text-xs text-ink-600">No reviews yet.</p>}
            {data.recent_reviews.map(review => (
              <div key={review.review_id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="flex items-center space-x-2 mb-1">
                    <span className="text-xs font-bold text-ink-900">{review.client_name}</span>
                    <span className="text-amber-500 text-xs" aria-label={review.rating + ' out of 5'}>
                      {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-600">
                    {review.event_name?.trim() && review.event_name + ' · '}
                    {review.comment?.trim() ? '“' + review.comment + '”' : 'No comment provided.'}
                  </p>
                </div>
              </div>
            ))}
          </div>

        </div>

      </div>
    </>
  );
}
