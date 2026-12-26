import type { VendorData } from "@/lib/server/dashboard-page";
import Link from "next/link";

export default function VendorServicesCard({ services }: Pick<VendorData, "services">) {
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-full">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-900 font-serif">Services</h3>
        <Link href="/vendor/services" className="text-xs text-teal-700 font-semibold hover:underline">
          All services
        </Link>
      </div>

      <div className="divide-y divide-gray-100">
        {!services.length && <p className="text-sm text-gray-500">No services yet.</p>}
        {services.map((service) => (
          <div key={service.service_id} className="py-3 flex items-center justify-between text-sm">
            <span className="font-medium text-gray-800">{service.service_name}</span>
            <div className="flex items-center gap-6">
              <span className="text-xs text-gray-400">{service.is_active ? "Active" : "Inactive"}</span>
              <span className="font-bold text-gray-900 min-w-16 text-right">{"LKR " + service.base_price.toLocaleString("en-LK")}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}