export const TASK_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "AWAITING_VERIFICATION",
  "COMPLETED",
  "CANCELLED",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const ACTIVE_TASK_STATUSES = ["PENDING", "IN_PROGRESS"] as const;

export const TASK_KINDS = ["task", "break"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const EVENT_STATUSES = ["CONFIRMED", "CANCELLED"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_RECURRENCES = ["DAILY", "WEEKLY", "MONTHLY"] as const;
export type TaskRecurrence = (typeof TASK_RECURRENCES)[number];

export const NOTIFICATION_TYPES = [
  "BEFORE_START",
  "TIME_REMAINING",
  "OVERDUE",
  "DEADLINE",
  "DAILY_BRIEFING",
  "EVENING_REVIEW",
  "OVERRUN",
  "IDLE_NUDGE",
  "VERIFY_NUDGE",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_STATUSES = ["SCHEDULED", "SENT", "CANCELLED", "FAILED"] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ["TELEGRAM", "WHATSAPP", "DASHBOARD"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const ACTIVITY_ACTIONS = [
  "TASK_CREATED",
  "TASK_SCHEDULED",
  "TASK_STARTED",
  "TASK_COMPLETED",
  "TASK_CANCELLED",
  "TASK_POSTPONED",
  "TASK_MOVED",
  "TASK_OVERDUE",
  "TASK_UPDATED",
  "TASK_DELETED",
  "EVENT_CREATED",
  "EVENT_CANCELLED",
  "EVENT_UPDATED",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export interface PendingProposal {
  taskId: string;
  taskTitle: string;
  startIso: string;
  reason:
    | "overdue_slot"
    | "manual"
    | "confirm_create"
    | "ask_duration"
    | "ask_conflict"
    | "overrun"
    | "extend_conflict";
  estimatedMinutes?: number | null;
  startNow?: boolean;
  conflictTaskId?: string | null;
  deltaMinutes?: number | null;
  kind?: TaskKind | null;
  recurrence?: TaskRecurrence | null;
  recurrenceDays?: number[] | null;
}

export interface UserSettings {
  userId: string;
  timezone: string;
  dailyBriefingEnabled: boolean;
  dailyBriefingTime: string;
  eveningReviewEnabled: boolean;
  eveningReviewTime: string;
  telegramChatId: string | null;
  lastTaskId: string | null;
  pendingProposal: PendingProposal | null;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  kind: TaskKind;
  estimatedMinutes: number | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  deadline: string | null;
  priority: TaskPriority;
  recurrence: TaskRecurrence | null;
  sourceTemplateId: string | null;
  createdAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
}

export interface TaskTemplate {
  id: string;
  userId: string;
  title: string;
  kind: TaskKind;
  estimatedMinutes: number;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  recurrenceDays: number[] | null;
  startTime: string;
  active: boolean;
}

export interface Event {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  startAt: string;
  endAt: string;
  location: string | null;
  status: EventStatus;
  reminderMinutes: number | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  taskId: string | null;
  eventId: string | null;
  type: NotificationType;
  scheduledAt: string;
  sentAt: string | null;
  status: NotificationStatus;
  channel: NotificationChannel;
}

export interface ActivityLogEntry {
  id: number;
  userId: string;
  taskId: string | null;
  eventId: string | null;
  action: ActivityAction;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}
