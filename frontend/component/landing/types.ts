export type AuthMode = "signup" | "login";
export type AccountRole = "Client" | "Vendor";
export type LandingAuthAction = (mode: AuthMode, role?: AccountRole) => void;
