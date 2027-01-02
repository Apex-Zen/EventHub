import type { VendorData } from "@/lib/server/dashboard-page";


export default function VendorStatCards({data,month}: {data:VendorData;month:Date}) {
  const money = (n:number) => "LKR " + n.toLocaleString("en-LK");
  const stats = [
    {title:"Paid this month", value:money(data.paidThisMonth),subtext:month.toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"})},
    {title:"Pending payouts",value:money(data.pendingPayouts),subtext:"Pending and processing"},
    {title:"Held in escrow",value:money(data.heldInEscrow),subtext:"Held payment milestones"},
    {title:"Requests waiting",value:String(data.pendingRequests),subtext:"Requests awaiting review"},
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 my-6">
      {stats.map((stat, index) => (
        <div
          key={index}
          className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-between"
        >
          <span className="text-xs text-gray-500 font-medium">{stat.title}</span>
          <div className="my-2">
            <span className="text-2xl font-bold text-gray-900">{stat.value}</span>
          </div>
          <span className="text-xs text-gray-400">{stat.subtext}</span>
        </div>
      ))}
    </div>
  );
}