export type NavigationAccount = {
  name: string;
  image: string | null;
  business: string;
  unread: number;
} | null;

export async function logout() {
  try {
    const response = await fetch("/api/auth/logout", {
      method:"POST", headers:{"Content-Type":"application/json"}, body:"{}"
    });
    if (!response.ok) return false;
    window.location.replace("/login");
    return true;
  } catch { return false; }
}
