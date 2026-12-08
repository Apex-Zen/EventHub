type VendorActionsProps = {
  vendorName: string;
  variant: "war-room" | "completion";
  onMessage(): void;
};

export default function VendorActions({ vendorName, variant, onMessage }: VendorActionsProps) {
  return (
    <div className={`vendor-actions ${variant}`}>
      <button
        type="button"
        aria-label={`Call ${vendorName}; phone number unavailable`}
        title="Vendor phone number is not available"
        disabled
      >
        Call
      </button>
      <button type="button" aria-label={`Message ${vendorName}`} onClick={onMessage}>
        Message
      </button>
    </div>
  );
}
