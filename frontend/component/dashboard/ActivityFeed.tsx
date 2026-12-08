type Activity = {
  id: number;
  occurredAt: number;
  message: string;
};

type ActivityFeedProps = {
  activities: Activity[];
  emptyMessage: string;
  variant: "war-room" | "completion";
};

export default function ActivityFeed({ activities, emptyMessage, variant }: ActivityFeedProps) {
  if (activities.length === 0) {
    return (
      <p className={variant === "war-room" ? "war-room-empty-activity" : "completion-activity-empty"}>
        {emptyMessage}
      </p>
    );
  }

  const Timestamp = variant === "war-room" ? "strong" : "b";

  return activities.map((activity) => (
    <article key={activity.id}>
      <Timestamp>{new Date(activity.occurredAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Timestamp>
      <span>{activity.message}</span>
    </article>
  ));
}
