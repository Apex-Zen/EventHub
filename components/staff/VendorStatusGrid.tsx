import VendorActions from "@/components/staff/VendorActions";

type VendorStatus = {
  id:string; key:string; phone:string;
  category: string;
  name: string;
  status: "Late" | "Arrived" | "Pending";
  statusType: "late" | "arrived" | "pending";
  detail: string;
};

type VendorStatusGridProps = {
  vendors: VendorStatus[];
  variant: "war-room" | "completion";
  onMessage(vendorName: string): void;
};

function getArrivalStage(statusType: VendorStatus["statusType"]) {
  if (statusType === "arrived") return "Arrival recorded in timeline";
  if (statusType === "late") return "Arrival is marked late in timeline";
  return "Awaiting arrival update in timeline";
}

export default function VendorStatusGrid({ vendors, variant, onMessage }: VendorStatusGridProps) {
  if (variant === "war-room") {
    return (
      <section className="war-room-vendor-grid" aria-label="Vendor arrival status">
        {vendors.map((vendor) => (
          <article className="war-room-vendor-card" key={vendor.key}>
            <p className="war-room-vendor-category">{vendor.category}</p>
            <h2>{vendor.name}</h2>
            <span className={`war-room-status ${vendor.statusType}`}>{vendor.status}</span>
            <p className="war-room-vendor-detail">{vendor.detail}</p>
            <VendorActions
              variant="war-room"
              vendorName={vendor.name} phoneNumber={vendor.phone}
              onMessage={() => onMessage(vendor.id)}
            />
          </article>
        ))}
      </section>
    );
  }

  return (
    <section className="completion-vendor-grid" aria-label="Vendor completion details">
      {vendors.map((vendor) => (
        <article className={`completion-vendor-card ${vendor.statusType}`} key={vendor.key}>
          <p>{vendor.category}</p>
          <div className="completion-vendor-title">
            <span aria-hidden="true">{vendor.name.split(" ").map((word) => word[0]).slice(0, 2).join("")}</span>
            <h2>{vendor.name}</h2>
          </div>
          <b>{vendor.status}</b>
          <p className="completion-vendor-detail">{vendor.detail}</p>
          <p className="completion-vendor-stage">{getArrivalStage(vendor.statusType)}</p>
          <VendorActions
            variant="completion"
            vendorName={vendor.name} phoneNumber={vendor.phone}
            onMessage={() => onMessage(vendor.id)}
          />
        </article>
      ))}
    </section>
  );
}
