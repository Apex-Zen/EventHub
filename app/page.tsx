"use client";

import { useRouter } from "next/navigation";
import LandingPage from "@/components/auth-landing/LandingPage";
import type { LandingAuthAction } from "@/components/auth-landing/landing/types";

export default function Home() {
  const router = useRouter();
  const openAuth: LandingAuthAction = (mode, role) => {
    if (mode === "login") {
      router.push("/login");
      return;
    }

    router.push(role ? `/signup?role=${role}` : "/signup");
  };

  return <LandingPage onAuth={openAuth} />;
}
