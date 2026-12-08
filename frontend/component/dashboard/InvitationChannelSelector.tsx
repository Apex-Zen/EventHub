type InvitationChannel = "whatsapp" | "sms";

type InvitationChannelSelectorProps = {
  value: InvitationChannel;
  onChange(channel: InvitationChannel): void;
};

const channels: Array<{ value: InvitationChannel; label: string }> = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS fallback" },
];

export default function InvitationChannelSelector({ value, onChange }: InvitationChannelSelectorProps) {
  return (
    <div className="invitation-channel-pills" aria-label="Invitation delivery channel">
      {channels.map((channel) => (
        <button
          key={channel.value}
          type="button"
          className={value === channel.value ? "is-active" : ""}
          aria-pressed={value === channel.value}
          onClick={() => onChange(channel.value)}
        >
          {channel.label}
        </button>
      ))}
    </div>
  );
}
