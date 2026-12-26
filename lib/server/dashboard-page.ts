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
  availability: { available_date:string; availability_status:string }[] | null;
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

type VendorRequestPreview = {
  request_id: string;
  package_name: string;
  event_name: string;
  event_date: string;
  client_name: string | null;
  response_deadline: string | null;
  items: { service_name: string; quantity: number }[];
  vendor_total: number;
};

export async function vendorDashboard() {
  const {user,data,db} = await load("vendor");
  const reviews: VendorData["reviews"] = data.reviews;
  const score = reviews.length ? (reviews.reduce((total,r)=>total+r.rating,0)/reviews.length).toFixed(1) : "—";
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Colombo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const month = new Date(today.slice(0,7)+"-01T00:00:00Z");
  const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));

  // The account snapshot starts at today. Read the full calendar month, including past days.
  // Filter the RPC's display status before limiting so expired rows cannot hide pending ones.
  const [diary, pending] = await Promise.allSettled([
    db.from("vendor_availability").select("available_date,availability_status")
      .eq("vendor_id", user.vendor_id)
      .gte("available_date", month.toISOString().slice(0, 10))
      .lt("available_date", nextMonth.toISOString().slice(0, 10)),
    db.rpc("vendor_package_requests", { p_request_id: null }, { count: "exact" })
      .eq("request_status", "pending")
      .order("response_deadline", { nullsFirst: false }).order("request_id").limit(1),
  ]);
  const preview = pending.status === "fulfilled" && !pending.value.error && Array.isArray(pending.value.data)
    ? pending.value : null;
  const dashboard: VendorData = {
    ...data,
    availability: diary.status === "fulfilled" && !diary.value.error ? diary.value.data : null,
    pendingRequests: preview?.count ?? data.pendingRequests,
  };
  const row: VendorRequestPreview | undefined = preview?.data?.[0];
  const request = row ? {
    id: row.request_id,
    event: row.event_name,
    date: new Date(row.event_date + "T00:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC" }),
    client: row.client_name,
    packageName: row.package_name,
    deadline: row.response_deadline ? new Date(row.response_deadline).toLocaleString("en-GB",{timeZone:"Asia/Colombo"}) : "No deadline",
    service: row.items.map(item => item.service_name + " × " + item.quantity).join(", ") || "—",
    price: "LKR " + row.vendor_total.toLocaleString("en-LK", { maximumFractionDigits: 2 }),
  } : preview ? null : undefined;
  return {dashboard,score,month,request,today,photo:user.profile_image};
}
