type VendorActionsProps = {
  vendorName: string;
  phoneNumber?: string;
  variant: "war-room" | "completion";
  onMessage(): void;
};

export default function VendorActions({ vendorName, phoneNumber, variant, onMessage }: VendorActionsProps) {
  function callVendor() {
    const number = phoneNumber?.replace(/[^\d+]/g, "");
    if (!number || number === "+") return;

    window.location.assign(`tel:${number}`);
  }

  return (
    <div className={`vendor-actions ${variant}`}>
      <button
        type="button"
        aria-label={`Call ${vendorName}`}
        title={phoneNumber ? `Call ${vendorName}` : "Add a phone number to enable calling"}
        onClick={callVendor}
      >
        Call
      </button>
      <button type="button" aria-label={`Message ${vendorName}`} onClick={onMessage}>
        Message
      </button>
    </div>
  );
}
