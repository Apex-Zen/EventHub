export type TimelineTask = {
  id: string;
  time: string;
  task: string;
  who: string;
  status: "Done" | "Arrived" | "Late 2.5 h" | "Pending";
};

export type StaffGuest = {
  id: string;
  name: string;
  whatsapp: string;
  inviteSent: string;
  answer: "Yes" | "No" | "No reply";
};

export type StaffIncident = {
  id: number;
  title: string;
  detail: string;
  status: "Open" | "Resolved";
  attachment?: string;
};

export type StaffActivity = {
  id: number;
  occurredAt: number;
  message: string;
};

export type StaffNotification = {
  id: string;
  title: string;
  detail: string;
  action: string;
  target: string;
  read: boolean;
  late?: boolean;
};

export type VendorStatusItem = {
  category: string;
  name: string;
  status: "Late" | "Arrived" | "Pending";
  statusType: "late" | "arrived" | "pending";
  detail: string;
};

export const STAFF_EVENT_OPTIONS = [
  "Perera–Silva wedding",
  "Amaya & Kasun wedding",
  "Colombo Tech Summit 2026",
  "Coastal Food Festival",
] as const;

export const INITIAL_TIMELINE_TASKS: TimelineTask[] = [
  { id: "venue", time: "12.00 pm", task: "Venue walk-through with Waters Edge", who: "Dilini R.", status: "Done" },
  { id: "gate-link", time: "1.00 pm", task: "Share gate scan link with gate staff", who: "Dilini R.", status: "Done" },
  { id: "caterer", time: "3.30 pm", task: "Caterer arrives and checks in", who: "Ceylon Spice Caterers", status: "Done" },
  { id: "decor", time: "1.00 pm", task: "Decor arrives and checks in", who: "Petal & Frame Decor", status: "Late 2.5 h" },
  { id: "photo", time: "4.30 pm", task: "Photographer arrives", who: "Lens & Light Studio", status: "Arrived" },
  { id: "sound", time: "5.00 pm", task: "Sound check", who: "SoundWave LK", status: "Pending" },
  { id: "tasting", time: "6.00 pm", task: "Food tasting with the couple", who: "Ceylon Spice Caterers", status: "Pending" },
  { id: "gates", time: "6.30 pm", task: "Gates open, guests scan in", who: "Gate staff", status: "Pending" },
  { id: "handover", time: "11.30 pm", task: "Handover and mark completed", who: "Dilini R.", status: "Pending" },
];

export const INITIAL_GUESTS: StaffGuest[] = [
  { id: "chamari", name: "Chamari Senanayake", whatsapp: "+94 77 210 4432", inviteSent: "19 Oct", answer: "Yes" },
  { id: "lahiru", name: "Lahiru Bandara", whatsapp: "+94 71 880 1290", inviteSent: "19 Oct", answer: "Yes" },
  { id: "anoma", name: "Anoma Rajapaksha", whatsapp: "+94 76 455 9021", inviteSent: "19 Oct", answer: "No" },
  { id: "pradeep", name: "Pradeep Kumara", whatsapp: "+94 70 302 7781", inviteSent: "19 Oct", answer: "No reply" },
  { id: "sanduni", name: "Sanduni Herath", whatsapp: "077 649 1180", inviteSent: "Not sent", answer: "No reply" },
];

export const INITIAL_VENDORS: VendorStatusItem[] = [
  { category: "PHOTOGRAPHY", name: "Lens & Light Studio", status: "Arrived", statusType: "arrived", detail: "Checked in 4.32 pm · 40 m" },
  { category: "CATERING", name: "Ceylon Spice Caterers", status: "Arrived", statusType: "arrived", detail: "Checked in 3.18 pm · 15 m" },
  { category: "DECORATION", name: "Petal & Frame Decor", status: "Late", statusType: "late", detail: "Due 1.00 pm · 2.5 km away" },
  { category: "SOUND AND LIGHTS", name: "SoundWave LK", status: "Pending", statusType: "pending", detail: "Due 5.00 pm" },
];

export const INITIAL_INCIDENTS: StaffIncident[] = [
  { id: 1, title: "Petal & Frame Decor is 2.5 h late", detail: "Today 3.10 pm · Shehan is on it", status: "Open" },
  { id: 2, title: "Caterer short of plates", detail: "7 Nov · resolved by Shehan G.", status: "Resolved" },
  { id: 3, title: "Gate queue too long", detail: "24 Oct · resolved", status: "Resolved" },
];

export function createInitialActivities(): StaffActivity[] {
  const eventDay = new Date(2026, 11, 12);
  return [
    { id: 3, occurredAt: new Date(eventDay.getFullYear(), eventDay.getMonth(), eventDay.getDate(), 15, 50).getTime(), message: "Lens & Light Studio posted in the vendor channel" },
    { id: 2, occurredAt: new Date(eventDay.getFullYear(), eventDay.getMonth(), eventDay.getDate(), 15, 20).getTime(), message: "Shehan G. called Petal & Frame Decor" },
    { id: 1, occurredAt: new Date(eventDay.getFullYear(), eventDay.getMonth(), eventDay.getDate(), 15, 18).getTime(), message: "Ceylon Spice Caterers checked in by QR" },
  ];
}

export const INITIAL_NOTIFICATIONS: StaffNotification[] = [
  { id: "assigned", title: "You were assigned to an event", detail: "Perera–Silva wedding · Sat 12 Dec · by Shehan G.", action: "Open", target: "/staff/dashboard", read: false },
  { id: "checked-in", title: "Vendor checked in", detail: "Ceylon Spice Caterers · 3.18 pm", action: "3.18 pm", target: "/staff/war-room", read: false },
  { id: "late", title: "Vendor is late", detail: "Petal & Frame Decor was due at 1.00 pm", action: "Late", target: "/staff/war-room", read: false, late: true },
  { id: "incident", title: "Shehan replied to your incident", detail: "“Called the owner. Truck broke down.”", action: "View", target: "/staff/incidents", read: true },
  { id: "message", title: "New message from the client", detail: "Nadeesha Perera", action: "Reply", target: "/staff/chat", read: true },
  { id: "guests", title: "38 guests not yet invited", detail: "Perera–Silva wedding", action: "Send invitation", target: "/staff/invitations", read: false },
];
