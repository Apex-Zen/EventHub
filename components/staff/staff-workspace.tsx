"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import {
  INITIAL_GUESTS,
  INITIAL_INCIDENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_TIMELINE_TASKS,
  createInitialActivities,
  type StaffActivity,
  type StaffGuest,
  type StaffIncident,
  type StaffNotification,
  type TimelineTask,
} from "@/components/staff/staff-demo-data";

type StaffWorkspaceValue = {
  selectedEventName: string;
  setSelectedEventName(eventName: string): void;
  tasks: TimelineTask[];
  toggleTask(taskId: string): void;
  addTask(task: Omit<TimelineTask, "id" | "status">): void;
  guests: StaffGuest[];
  addGuests(guests: Array<Omit<StaffGuest, "id">>): void;
  incidents: StaffIncident[];
  addIncident(incident: Omit<StaffIncident, "id" | "status">): void;
  activities: StaffActivity[];
  addActivity(message: string): void;
  notifications: StaffNotification[];
  markNotificationRead(notificationId: string): void;
  markAllNotificationsRead(): void;
  eventCompleted: boolean;
  completeEvent(): void;
};

const StaffWorkspaceContext = createContext<StaffWorkspaceValue | null>(null);

export function StaffWorkspaceProvider({ children }: { children: ReactNode }) {
  const [selectedEventName, setSelectedEventName] = useState("Perera–Silva wedding");
  const [tasks, setTasks] = useState(INITIAL_TIMELINE_TASKS);
  const [guests, setGuests] = useState(INITIAL_GUESTS);
  const [incidents, setIncidents] = useState(INITIAL_INCIDENTS);
  const [activities, setActivities] = useState(createInitialActivities);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [eventCompleted, setEventCompleted] = useState(false);

  function toggleTask(taskId: string) {
    setTasks((current) =>
      current.map((task) => {
        if (task.id !== taskId) return task;
        const isDone = task.status === "Done";
        return { ...task, status: isDone ? "Pending" : "Done" };
      }),
    );
  }

  function addTask(task: Omit<TimelineTask, "id" | "status">) {
    setTasks((current) => [
      ...current,
      { ...task, id: `task-${Date.now()}`, status: "Pending" },
    ]);
  }

  function addGuests(newGuests: Array<Omit<StaffGuest, "id">>) {
    setGuests((current) => [
      ...current,
      ...newGuests.map((guest, index) => ({
        ...guest,
        id: `guest-${Date.now()}-${index}`,
      })),
    ]);
  }

  function addActivity(message: string) {
    const now = Date.now();
    setActivities((current) => [{ id: now, occurredAt: now, message }, ...current]);
  }

  function addIncident(incident: Omit<StaffIncident, "id" | "status">) {
    const id = Date.now();
    setIncidents((current) => [
      { ...incident, id, status: "Open" },
      ...current,
    ]);
    addActivity(`You raised an incident: ${incident.title}`);
    setNotifications((current) => [
      {
        id: `incident-${id}`,
        title: "Incident sent to the Event Manager",
        detail: incident.title,
        action: "View",
        target: "/staff/incidents",
        read: false,
      },
      ...current,
    ]);
  }

  function markNotificationRead(notificationId: string) {
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === notificationId
          ? { ...notification, read: true }
          : notification,
      ),
    );
  }

  function markAllNotificationsRead() {
    setNotifications((current) =>
      current.map((notification) => ({ ...notification, read: true })),
    );
  }

  function completeEvent() {
    setEventCompleted(true);
    addActivity("You marked the event completed and handed it over");
    setNotifications((current) => [
      {
        id: `completed-${Date.now()}`,
        title: "Event handover completed",
        detail: selectedEventName,
        action: "Open",
        target: "/staff/completion",
        read: false,
      },
      ...current,
    ]);
  }

  return (
    <StaffWorkspaceContext.Provider
      value={{
        selectedEventName,
        setSelectedEventName,
        tasks,
        toggleTask,
        addTask,
        guests,
        addGuests,
        incidents,
        addIncident,
        activities,
        addActivity,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        eventCompleted,
        completeEvent,
      }}
    >
      {children}
    </StaffWorkspaceContext.Provider>
  );
}

export function useStaffWorkspace() {
  const workspace = useContext(StaffWorkspaceContext);
  if (!workspace) {
    throw new Error("useStaffWorkspace must be used inside StaffWorkspaceProvider.");
  }
  return workspace;
}
