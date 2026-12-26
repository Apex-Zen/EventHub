import { cache } from "react";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSessionUser } from "./auth";
import { readDashboard } from "./dashboard";
import type { EventItemData } from "@/components/client/dashboard/types";

// React cache is scoped to one server render, never shared between users.
const session = cache(getSessionUser);

export async function navigationAccount(role: "client" | "vendor") {
  const user = await session();
  if (user?.account_status !== "active" || !user.roles.includes(role)) return null;
  const db = await createServerSupabaseClient();
  const identity = { name: user.full_name, image: user.profile_image };
  if (role === "vendor") {
    const {data} = await db.from("vendors").select("business_name").eq("user_id", user.user_id).maybeSingle();
    return {...identity, business: data?.business_name ?? "", unread: 0};
  }
  const {count} = await db.from("notifications").select("notification_id",{count:"exact",head:true})
    .eq("user_id",user.user_id).eq("is_read",false);
  return {...identity, business:"", unread: count ?? 0};
}

export type VendorData = {
  userName: string;
  profile: { vendor_id:string; business_name:string; category:string; district:string|null; verification_status:string };
  services: { service_id:string; duration?:string|null; service_name:string; base_price:number; is_active:boolean }[];
  portfolio: { portfolio_id:string; image_url:string; description:string|null }[];
  reviews: { review_id:string; rating:number; comment:string|null; created_at:string }[];
  availability: { available_date:string; availability_status:string }[];
  assignments: { date:string; status:string; eventName:string }[];
  paidThisMonth:number; pendingPayouts:number; heldInEscrow:number; pendingRequests:number;
};

async function load(role: "client" | "vendor") {
  const user = await session();
  if (!user) redirect("/login");
  if (user.account_status !== "active") redirect("/login?error=account");
  const client = user.roles.includes("client") && user.client_id;
  const vendor = user.roles.includes("vendor") && user.vendor_id;
  if (!(role === "client" ? client : vendor)) {
    if (client) redirect("/client/dashboard");
    if (vendor) redirect("/vendor/dashboard");
    redirect("/login?error=account");
  }
  const db = await createServerSupabaseClient();
  const data = await readDashboard(db,user,role);
  return {user,db,data};
}

export async function clientDashboard() {
  const {user,data} = await load("client");
  const events: EventItemData[] = data.events.map((event: EventItemData) => ({
    ...event, imageSrc:"/images/private-event.jpg",
    statusText:event.statusText.replaceAll("_"," ").replace(/^./, c=>c.toUpperCase()),
    statusVariant: event.tabCategory==="cancelled" ? "red" : event.isDraft ? "gray" : "teal",
  }));
  return {name:user.full_name,events};
}

export async function vendorDashboard() {
  const {user,data,db} = await load("vendor");
  const dashboard: VendorData = data;
  const reviews = dashboard.reviews;
  const score = reviews.length ? (reviews.reduce((total,r)=>total+r.rating,0)/reviews.length).toFixed(1) : "—";
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const month = new Date(today.slice(0,7)+"-01T00:00:00Z");
  let request = null;
  if (dashboard.pendingRequests) {
    const {data:row} = await db.from("package_requests").select("request_id,package_id,response_deadline")
      .eq("vendor_id",user.vendor_id).eq("request_status","pending")
      .or("response_deadline.is.null,response_deadline.gt."+new Date().toISOString())
      .order("response_deadline",{nullsFirst:false}).limit(1).maybeSingle();
    if (row) {
      const {data:items} = await db.from("package_items").select("service_id,quantity,agreed_price")
        .eq("vendor_id",user.vendor_id).eq("package_id",row.package_id);
      request = {
        id: String(row.request_id), packageId: String(row.package_id),
        deadline: row.response_deadline ? new Date(row.response_deadline).toLocaleString("en-GB",{timeZone:"Asia/Colombo"}) : "No deadline",
        service: items?.map(i=>dashboard.services.find(s=>s.service_id===i.service_id)?.service_name).filter(Boolean).join(", ") || "—",
        price: items?.length ? "LKR "+items.reduce((sum,i)=>sum+Number(i.agreed_price)*i.quantity,0).toLocaleString("en-LK") : "—"
      };
    }
  }
  return {dashboard,score,month,request,today,photo:user.profile_image};
}
