export const roles = [
  {
    id: "Client",
    title: "Client",
    description: "Plan your next event",
    icon: "✦",
  },
  {
    id: "Vendor",
    title: "Vendor",
    description: "Grow your event business",
    icon: "◇",
  },
] as const;
export type Role = (typeof roles)[number]["id"];
export type Mode = "signup" | "login";
export type Step = "form" | "verify" | "forgot" | "reset";
export type ResetMethod = "email" | "sms";
export const vendorCategories = [
  "Photography",
  "Catering",
  "Decoration",
  "Sound and lighting",
  "Venue",
  "Cake",
  "Transport",
  "Other",
];
export function passwordsMatch(first: string, second: string) {
  return (
    first.length >= 8 &&
    first.length <= 256 &&
    /[A-Z]/.test(first) &&
    /[a-z]/.test(first) &&
    /\d/.test(first) &&
    first === second
  );
}
export function validateIdentityDocument(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (!["jpg", "jpeg", "png", "pdf"].includes(extension ?? ""))
    return "Upload your ID as a JPG, PNG, or PDF file.";
  if (file.size > 5 * 1024 * 1024)
    return "Your ID document must be 5 MB or smaller.";
  return null;
}
