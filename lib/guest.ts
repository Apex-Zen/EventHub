export type GuestDetails = {
  title: string;
  guest: string;
  venue: string;
  town: string;
  gate: string;
  startsAt: string;
  closesAt: string;
};

export type GuestState = {
  details: GuestDetails;
  answer: "yes" | "no" | null;
  pass: string | null;
  closed: boolean;
  used: boolean;
};

export function formatInvitation(details: GuestDetails) {
  const format = (options: Intl.DateTimeFormatOptions, date = Date.parse(details.startsAt)) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", ...options }).format(date);
  return {
    ...details,
    date: format({dateStyle: "full"}),
    shortDate: format({weekday: "short", day: "numeric", month: "short"}),
    time: format({hour: "numeric", minute: "2-digit", hour12: true}),
    deadline: format({dateStyle: "medium", timeStyle: "short"}, Date.parse(details.closesAt)),
  };
}
