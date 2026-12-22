import LocationIcon from "@/components/auth-landing/icon/LocationIcon";
import LandingContent from "@/components/auth-landing/landing/LandingContent";
import Link from "next/link";

const events = [
  {
    date: ["14", "NOV"],
    title: "Galle Face Jazz Night",
    location: "Galle Face Green, Colombo 03",
    time: "7.00 pm",
    price: "LKR 1,500",
    image: "landing-event-jazz",
  },
  {
    date: ["22", "NOV"],
    title: "Kandy Food Street Fair",
    location: "Dalada Veediya, Kandy",
    time: "10.00 am",
    price: "LKR 800",
    image: "landing-event-food",
  },
  {
    date: ["05", "DEC"],
    title: "Negombo Beach Run 5K",
    location: "Negombo beach",
    time: "6.00 am",
    price: "LKR 1,500",
    image: "landing-event-run",
  },
] as const;

type Event = (typeof events)[number];

function EventCard({ event }: { event: Event }) {
  return (
    <article className="landing-event-card">
      <div className={`landing-event-image ${event.image}`} role="img" aria-label={event.title}>
        <span className="landing-event-date"><strong>{event.date[0]}</strong><span>{event.date[1]}</span></span>
      </div>
      <div className="landing-event-details">
        <h3>{event.title}</h3>
        <p className="landing-event-location"><LocationIcon className="landing-small-pin" />{event.location}<span>·</span>{event.time}</p>
        <div className="landing-event-bottom">
          <span>From {event.price}</span>
          <Link className="landing-ticket-label" href="/public-events">Get tickets</Link>
        </div>
      </div>
    </article>
  );
}

export default function EventsSection() {
  return (
    <section className="landing-events" id="public-events">
      <LandingContent>
        <div className="landing-section-heading">
          <div>
            <h2>Public events on sale</h2>
            <p>Buy without an account. Every ticket comes with its own QR code.</p>
          </div>
          <Link className="landing-secondary-button" href="/public-events">See all events</Link>
        </div>
        <div className="landing-event-grid">
          {events.map((event) => <EventCard key={event.title} event={event} />)}
        </div>
      </LandingContent>
    </section>
  );
}
