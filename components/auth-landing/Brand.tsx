import Link from "next/link";
import type { MouseEventHandler } from "react";
import LocationIcon from "@/components/auth-landing/icon/LocationIcon";
export default function Brand({ variant = "auth", onClick }: { variant?: "auth" | "landing"; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
 const landing = variant === "landing";
 return <Link className={landing ? "landing-brand" : "brand"} href={landing && !onClick ? "#home" : "/"} aria-label="EventHub home" onClick={onClick}><LocationIcon className={landing ? "landing-brand-icon" : "brand-location-icon"} /><span>EventHub</span></Link>;
}
