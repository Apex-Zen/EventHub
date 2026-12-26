import type { VendorData } from "@/lib/server/dashboard-page";
import Link from "next/link";

export default function VendorReviewsCard({reviews, score}: {reviews:VendorData["reviews"]; score:string}) {
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-full">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xl font-bold text-gray-900 font-serif">Reviews</h3>
        <Link href="/vendor/reviews" className="text-xs text-teal-700 font-semibold hover:underline">
          All reviews
        </Link>
      </div>

      {/* Overall Score Header */}
      <div className="flex items-baseline gap-2 mb-4">
        <span className="text-3xl font-bold text-gray-900">{score}</span>
        <div className="flex flex-col">
          <div className="text-teal-700 text-xs tracking-tight font-bold">{"★".repeat(Math.round(Number(score)||0))}</div>
          <span className="text-[11px] text-gray-400">{reviews.length} recent {reviews.length===1?"review":"reviews"}</span>
        </div>
      </div>

      {/* Review List */}
      <div className="space-y-4">
        {reviews.slice(0,2).map((rev) => (
          <div key={rev.review_id} className="space-y-1">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="w-6 h-6 rounded-full bg-teal-50 text-teal-700 text-center">★</span>
              <span className="text-xs font-bold text-gray-800">{new Date(rev.created_at).toLocaleDateString("en-GB",{timeZone:"Asia/Colombo"})}</span>
              <span className="text-teal-700 text-[10px]">
                {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}
              </span>
            </div>
            <p className="text-xs text-gray-500 pl-8">{rev.comment}</p>
          </div>
        ))}
      </div>
    </div>
  );
}