import type { VendorData } from "@/lib/server/dashboard-page";
import Link from "next/link";

export default function VendorDiaryCard({month, data}: {month: Date; data: VendorData}) {
  const calendarWeekdays = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const leadingCells = (month.getUTCDay()+6)%7;
  const days = Array.from({length:new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate()},(_,i)=>i+1);
  const label = month.toLocaleString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"});
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-full flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-gray-900 font-serif">Diary, {label}</h3>
          <Link href="/vendor/diary" className="text-xs text-teal-700 font-semibold hover:underline">
            Open diary
          </Link>
        </div>

        {/* Days Header */}
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {calendarWeekdays.map((day, idx) => (
            <div key={idx} className="text-xs font-medium text-gray-400">
              {day[0]}
            </div>
          ))}
        </div>

        {/* Calendar Days Grid */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {Array.from({ length: leadingCells }, (_, index) => <div className="h-7" key={`empty-${index}`} />)}
          
          {days.map((day) => {
            const date = month.toISOString().slice(0,8)+String(day).padStart(2,"0");
            const availability = data.availability.find(a=>a.available_date===date)?.availability_status;
            const jobs = data.assignments.filter(job=>job.date===date);
            const isBooked = availability==="booked" || jobs.some(j=>j.status!=="pending");
            const isHeld = availability==="reserved" || jobs.some(j=>j.status==="pending");
            const isBlocked = availability==="unavailable";
            const status = [isBooked && 'Booked', isHeld && 'Held', isBlocked && 'Blocked'].filter(Boolean).join(', ') || 'Free';

            return (
              <div
                key={day}
                title={`${day} ${label} · ${status} ${jobs.map(j=>j.eventName).join(", ")}`}
                className={`h-7 flex items-center justify-center rounded-md font-medium ${
                  isBooked
                    ? 'bg-teal-700 text-white font-bold'
                    : isHeld
                    ? 'bg-amber-100 text-amber-800'
                    : isBlocked ? 'bg-gray-200 text-gray-900' : 'text-gray-700'
                }`}
              >
                {day}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend Footer */}
      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-teal-700 block"></span>
          <span>Booked</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300 block"></span>
          <span>Held</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-gray-200 block"></span>
          <span>Blocked</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm border border-gray-300 block"></span>
          <span>Free</span>
        </div>
      </div>
    </div>
  );
}