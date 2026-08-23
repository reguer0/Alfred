import type {
  ActivityAction,
  EventStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  TaskKind,
  TaskPriority,
  TaskStatus,
} from "@/lib/types";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      user_settings: {
        Row: {
          user_id: string;
          timezone: string;
          daily_briefing_enabled: boolean;
          daily_briefing_time: string;
          evening_review_enabled: boolean;
          evening_review_time: string;
          telegram_chat_id: string | null;
          telegram_link_code: string | null;
          telegram_link_expires_at: string | null;
          last_task_id: string | null;
          pending_proposal: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          timezone?: string;
          daily_briefing_enabled?: boolean;
          daily_briefing_time?: string;
          evening_review_enabled?: boolean;
          evening_review_time?: string;
          telegram_chat_id?: string | null;
          telegram_link_code?: string | null;
          telegram_link_expires_at?: string | null;
          last_task_id?: string | null;
          pending_proposal?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["user_settings"]["Insert"]>;
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string | null;
          status: TaskStatus;
          kind: TaskKind;
          estimated_minutes: number | null;
          scheduled_start: string | null;
          scheduled_end: string | null;
          deadline: string | null;
          priority: TaskPriority;
          recurrence: string | null;
          source_template_id: string | null;
          created_at: string;
          completed_at: string | null;
          cancelled_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          description?: string | null;
          status?: TaskStatus;
          kind?: TaskKind;
          estimated_minutes?: number | null;
          scheduled_start?: string | null;
          scheduled_end?: string | null;
          deadline?: string | null;
          priority?: TaskPriority;
          recurrence?: string | null;
          source_template_id?: string | null;
          created_at?: string;
          completed_at?: string | null;
          cancelled_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["tasks"]["Insert"]>;
        Relationships: [];
      };
      task_templates: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          kind: TaskKind;
          estimated_minutes: number;
          priority: TaskPriority;
          recurrence: "DAILY" | "WEEKLY" | "MONTHLY";
          recurrence_days: number[] | null;
          start_time: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          kind?: TaskKind;
          estimated_minutes: number;
          priority?: TaskPriority;
          recurrence: "DAILY" | "WEEKLY" | "MONTHLY";
          recurrence_days?: number[] | null;
          start_time: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["task_templates"]["Insert"]>;
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          description: string | null;
          start_at: string;
          end_at: string;
          location: string | null;
          status: EventStatus;
          reminder_minutes: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          description?: string | null;
          start_at: string;
          end_at: string;
          location?: string | null;
          status?: EventStatus;
          reminder_minutes?: number | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["events"]["Insert"]>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          task_id: string | null;
          event_id: string | null;
          type: NotificationType;
          scheduled_at: string;
          sent_at: string | null;
          status: NotificationStatus;
          channel: NotificationChannel;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          task_id?: string | null;
          event_id?: string | null;
          type: NotificationType;
          scheduled_at: string;
          sent_at?: string | null;
          status?: NotificationStatus;
          channel?: NotificationChannel;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["notifications"]["Insert"]>;
        Relationships: [];
      };
      activity_log: {
        Row: {
          id: number;
          user_id: string;
          task_id: string | null;
          event_id: string | null;
          action: ActivityAction;
          metadata: Json | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          user_id: string;
          task_id?: string | null;
          event_id?: string | null;
          action: ActivityAction;
          metadata?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["activity_log"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type TaskRow = Database["public"]["Tables"]["tasks"]["Row"];
export type EventRow = Database["public"]["Tables"]["events"]["Row"];
export type UserSettingsRow = Database["public"]["Tables"]["user_settings"]["Row"];
export type NotificationRow = Database["public"]["Tables"]["notifications"]["Row"];
export type ActivityLogRow = Database["public"]["Tables"]["activity_log"]["Row"];
