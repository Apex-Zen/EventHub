const STAFF_DEMO_SESSION_KEY = "eventhub.staff.demo-session";
const STAFF_DEMO_SESSION_VALUE = "staff-v1";

export function hasStaffDemoSession() {
  return window.sessionStorage.getItem(STAFF_DEMO_SESSION_KEY) === STAFF_DEMO_SESSION_VALUE;
}

export function startStaffDemoSession() {
  window.sessionStorage.setItem(STAFF_DEMO_SESSION_KEY, STAFF_DEMO_SESSION_VALUE);
}

export function endStaffDemoSession() {
  window.sessionStorage.removeItem(STAFF_DEMO_SESSION_KEY);
}

export function isStaffDemoAccessRequested(search: string) {
  return (
    process.env.NODE_ENV !== "production" &&
    new URLSearchParams(search).get("staff-demo") === "1"
  );
}
