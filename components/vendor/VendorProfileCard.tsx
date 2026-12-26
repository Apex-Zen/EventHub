import type { VendorData } from "@/lib/server/dashboard-page";
import Link from "next/link";

export default function VendorProfileCard({profile, photoUrl, score}: {profile:VendorData["profile"]; photoUrl:string|null; score:string}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden my-6">
      {/* Studio Image Banner */}
      <div className="h-28 bg-gray-200 overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=600&q=80"
          alt=""
          className="w-full h-full object-cover"
        />
      </div>

      {/* Profile Details */}
      <div className="p-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-teal-700 text-white font-semibold flex items-center justify-center text-xs flex-shrink-0 shadow-sm">
            {photoUrl ? <img src={photoUrl} alt="" className="size-full rounded-full object-cover" /> : profile.business_name.slice(0,1)}
          </div>
          <div>
            <h3 className="font-bold text-gray-900 font-serif text-base leading-tight">
              {profile.business_name}
            </h3>
            <p className="text-xs text-gray-500">{[profile.category,profile.district,profile.verification_status.replaceAll("_"," ")].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        {/* Footer Score & Link */}
        <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1">
            <span className="text-teal-700 font-bold text-sm">{score}</span>
            <span className="text-gray-500">recent score</span>
          </div>
          <Link href="/vendor/profile" className="text-teal-700 font-medium hover:underline">
            View profile
          </Link>
        </div>
      </div>
    </div>
  );
}