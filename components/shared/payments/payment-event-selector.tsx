export type PaymentEventOption = {
  value: string;
  label: string;
};

export function PaymentEventSelector({
  events,
  value,
  onChange,
}: {
  events: PaymentEventOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="payment-event-selector">
      <span>Event:</span>
      <select
        aria-label="Select event"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {events.map((event) => (
          <option value={event.value} key={event.value}>
            {event.label}
          </option>
        ))}
      </select>
    </label>
  );
}
