"use client";

import { useRouter } from "next/navigation";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

export default function StaffNotificationsPage() {
  const router = useRouter();
  const { notifications, markNotificationRead, markAllNotificationsRead } = useStaffWorkspace();

  async function openNotification(id: string, target: string) {
    if(!await markNotificationRead(id))return;
    router.push(target);
  }

  return (
    <div className="staff-notifications-page">
      <header className="notifications-header">
        <h1>Notifications</h1>
        <button type="button" onClick={markAllNotificationsRead}>Mark all as read</button>
      </header>

      <section className="notifications-list-card" aria-label="Notifications">
        {notifications.map((notification) => (
          <article className={`notification-row${notification.read ? " read" : ""}`} key={notification.id}>
            <div className="notification-copy">
              <strong>{notification.title}</strong>
              <span>{notification.detail}</span>
            </div>
            <div className="notification-action">
              {notification.late ? (
                <span className="notification-late-badge">Late</span>
              ) : ["Open", "View", "Reply", "Send invitation"].includes(notification.action) ? (
                <button type="button" onClick={() => openNotification(notification.id, notification.target)}>
                  {notification.action}
                </button>
              ) : (
                <span>{notification.action}</span>
              )}
            </div>
          </article>
        ))}
        {notifications.length === 0 && <p className="notifications-empty-state">You are all caught up.</p>}
      </section>
    </div>
  );
}
