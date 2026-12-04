import Link from "next/link";

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path
        d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label="EventHub home">
          <span className="brand-mark">
            <PinIcon />
          </span>
          <span>EventHub</span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link className="active" href="/#event" aria-current="page">
            Public events
          </Link>
          <Link href="/#ticket-note">How payments work</Link>
        </nav>
        <div className="header-actions">
          <span className="account-note">No account needed to buy tickets</span>
          <Link className="login-link" href="/#tickets">
            Log in
          </Link>
        </div>
      </div>
    </header>
  );
}
