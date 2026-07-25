export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_checks: {
        Row: {
          answer: string | null
          check_type: string
          coach_id: string | null
          coach_name: string | null
          created_at: string
          error: string | null
          generated_reply: string | null
          id: string
          prompt: string
          screenshot_path: string | null
          status: string
          trainee_id: string
        }
        Insert: {
          answer?: string | null
          check_type?: string
          coach_id?: string | null
          coach_name?: string | null
          created_at?: string
          error?: string | null
          generated_reply?: string | null
          id?: string
          prompt: string
          screenshot_path?: string | null
          status: string
          trainee_id: string
        }
        Update: {
          answer?: string | null
          check_type?: string
          coach_id?: string | null
          coach_name?: string | null
          created_at?: string
          error?: string | null
          generated_reply?: string | null
          id?: string
          prompt?: string
          screenshot_path?: string | null
          status?: string
          trainee_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_checks_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_evaluations: {
        Row: {
          checked_at: string
          corrections: Json
          day_number: number
          finalized_at: string | null
          id: string
          locked_at: string | null
          mistake_images: Json
          trainee_id: string
          verified_tasks: Json
          workspace_id: string
        }
        Insert: {
          checked_at?: string
          corrections?: Json
          day_number: number
          finalized_at?: string | null
          id?: string
          locked_at?: string | null
          mistake_images?: Json
          trainee_id: string
          verified_tasks?: Json
          workspace_id?: string
        }
        Update: {
          checked_at?: string
          corrections?: Json
          day_number?: number
          finalized_at?: string | null
          id?: string
          locked_at?: string | null
          mistake_images?: Json
          trainee_id?: string
          verified_tasks?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_evaluations_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_evaluations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
          workspace_id: string
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
          workspace_id?: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          auto_absent_reason: string | null
          checked_in_at: string | null
          coach_override: boolean
          created_at: string
          date: string
          day_number: number | null
          id: string
          login_screenshot_approval: string | null
          login_screenshot_attempts: Json
          login_screenshot_decline_note: string | null
          login_screenshot_detected_email: string | null
          login_screenshot_pending_approval: boolean
          login_screenshot_url: string | null
          meeting_link_used: string | null
          original_reason: string | null
          original_status: string | null
          reason: string | null
          repeated_mistakes_explanation: string | null
          snapshot_country: string | null
          snapshot_email: string | null
          snapshot_full_name: string | null
          status: string
          trainee_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          auto_absent_reason?: string | null
          checked_in_at?: string | null
          coach_override?: boolean
          created_at?: string
          date: string
          day_number?: number | null
          id?: string
          login_screenshot_approval?: string | null
          login_screenshot_attempts?: Json
          login_screenshot_decline_note?: string | null
          login_screenshot_detected_email?: string | null
          login_screenshot_pending_approval?: boolean
          login_screenshot_url?: string | null
          meeting_link_used?: string | null
          original_reason?: string | null
          original_status?: string | null
          reason?: string | null
          repeated_mistakes_explanation?: string | null
          snapshot_country?: string | null
          snapshot_email?: string | null
          snapshot_full_name?: string | null
          status: string
          trainee_id: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          auto_absent_reason?: string | null
          checked_in_at?: string | null
          coach_override?: boolean
          created_at?: string
          date?: string
          day_number?: number | null
          id?: string
          login_screenshot_approval?: string | null
          login_screenshot_attempts?: Json
          login_screenshot_decline_note?: string | null
          login_screenshot_detected_email?: string | null
          login_screenshot_pending_approval?: boolean
          login_screenshot_url?: string | null
          meeting_link_used?: string | null
          original_reason?: string | null
          original_status?: string | null
          reason?: string | null
          repeated_mistakes_explanation?: string | null
          snapshot_country?: string | null
          snapshot_email?: string | null
          snapshot_full_name?: string | null
          status?: string
          trainee_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: []
      }
      attendance_logs: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          actor_type: string | null
          attempted_at: string
          date: string
          day_number: number | null
          details: Json | null
          event_type: string | null
          id: string
          meeting_link_used: string | null
          reason: string | null
          snapshot_country: string | null
          snapshot_email: string | null
          snapshot_full_name: string | null
          status: string
          trainee_id: string | null
          workspace_id: string
        }
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          actor_type?: string | null
          attempted_at?: string
          date: string
          day_number?: number | null
          details?: Json | null
          event_type?: string | null
          id?: string
          meeting_link_used?: string | null
          reason?: string | null
          snapshot_country?: string | null
          snapshot_email?: string | null
          snapshot_full_name?: string | null
          status: string
          trainee_id?: string | null
          workspace_id: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          actor_type?: string | null
          attempted_at?: string
          date?: string
          day_number?: number | null
          details?: Json | null
          event_type?: string | null
          id?: string
          meeting_link_used?: string | null
          reason?: string | null
          snapshot_country?: string | null
          snapshot_email?: string | null
          snapshot_full_name?: string | null
          status?: string
          trainee_id?: string | null
          workspace_id?: string
        }
        Relationships: []
      }
      attendance_report_snapshots: {
        Row: {
          created_at: string
          day_date: string | null
          day_number: number
          finalized_at: string
          finalized_by: string | null
          id: string
          payload: Json
          updated_at: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          day_date?: string | null
          day_number: number
          finalized_at?: string
          finalized_by?: string | null
          id?: string
          payload: Json
          updated_at?: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          day_date?: string | null
          day_number?: number
          finalized_at?: string
          finalized_by?: string | null
          id?: string
          payload?: Json
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_report_snapshots_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_archives: {
        Row: {
          archived_at: string
          created_at: string
          id: string
          name: string
          seq: number
          snapshot: Json
          submission_count: number
          trainee_count: number
          workspace_id: string
        }
        Insert: {
          archived_at?: string
          created_at?: string
          id?: string
          name: string
          seq?: number
          snapshot?: Json
          submission_count?: number
          trainee_count?: number
          workspace_id: string
        }
        Update: {
          archived_at?: string
          created_at?: string
          id?: string
          name?: string
          seq?: number
          snapshot?: Json
          submission_count?: number
          trainee_count?: number
          workspace_id?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          image_url: string | null
          sender_name: string
          sender_type: string
          trainee_id: string | null
          workspace_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          image_url?: string | null
          sender_name: string
          sender_type: string
          trainee_id?: string | null
          workspace_id?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          image_url?: string | null
          sender_name?: string
          sender_type?: string
          trainee_id?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_mutes: {
        Row: {
          muted_until: string
          trainee_id: string
          updated_at: string
          workspace_id: string
        }
        Insert: {
          muted_until: string
          trainee_id: string
          updated_at?: string
          workspace_id?: string
        }
        Update: {
          muted_until?: string
          trainee_id?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_mutes_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_mutes_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_reads: {
        Row: {
          message_id: string
          read_at: string
          reader_name: string
          trainee_id: string
          workspace_id: string
        }
        Insert: {
          message_id: string
          read_at?: string
          reader_name: string
          trainee_id: string
          workspace_id?: string
        }
        Update: {
          message_id?: string
          read_at?: string
          reader_name?: string
          trainee_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_reads_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_reads_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_reads_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_chat_messages: {
        Row: {
          body: string
          created_at: string
          edit_count: number
          edited_at: string | null
          id: string
          image_url: string | null
          is_root: boolean
          reply_sender: string | null
          reply_snippet: string | null
          reply_to_id: string | null
          sender_key: string
          sender_name: string
        }
        Insert: {
          body?: string
          created_at?: string
          edit_count?: number
          edited_at?: string | null
          id?: string
          image_url?: string | null
          is_root?: boolean
          reply_sender?: string | null
          reply_snippet?: string | null
          reply_to_id?: string | null
          sender_key: string
          sender_name: string
        }
        Update: {
          body?: string
          created_at?: string
          edit_count?: number
          edited_at?: string | null
          id?: string
          image_url?: string | null
          is_root?: boolean
          reply_sender?: string | null
          reply_snippet?: string | null
          reply_to_id?: string | null
          sender_key?: string
          sender_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "coach_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      coach_chat_mutes: {
        Row: {
          muted_until: string
          sender_key: string
          updated_at: string
        }
        Insert: {
          muted_until: string
          sender_key: string
          updated_at?: string
        }
        Update: {
          muted_until?: string
          sender_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      coach_profiles: {
        Row: {
          created_at: string
          display_name: string
          is_root_admin: boolean
          user_id: string
          username: string | null
          workspace_id: string
        }
        Insert: {
          created_at?: string
          display_name: string
          is_root_admin?: boolean
          user_id: string
          username?: string | null
          workspace_id: string
        }
        Update: {
          created_at?: string
          display_name?: string
          is_root_admin?: boolean
          user_id?: string
          username?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coach_profiles_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      invite_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          expires_at: string
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      task_submissions: {
        Row: {
          day_number: number
          done_checked: boolean
          id: string
          login_checked: boolean
          logout_checked: boolean
          screenshot_urls: string[]
          submitted_at: string
          task_index: number
          trainee_id: string
          tu1_checked: boolean
          tu2_checked: boolean
          workspace_id: string
        }
        Insert: {
          day_number: number
          done_checked?: boolean
          id?: string
          login_checked?: boolean
          logout_checked?: boolean
          screenshot_urls?: string[]
          submitted_at?: string
          task_index: number
          trainee_id: string
          tu1_checked?: boolean
          tu2_checked?: boolean
          workspace_id?: string
        }
        Update: {
          day_number?: number
          done_checked?: boolean
          id?: string
          login_checked?: boolean
          logout_checked?: boolean
          screenshot_urls?: string[]
          submitted_at?: string
          task_index?: number
          trainee_id?: string
          tu1_checked?: boolean
          tu2_checked?: boolean
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_submissions_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_submissions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      trainee_credentials: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          login_email: string
          password_ciphertext: string
          password_iv: string
          password_tag: string
          site: string
          trainee_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          login_email: string
          password_ciphertext: string
          password_iv: string
          password_tag: string
          site?: string
          trainee_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          login_email?: string
          password_ciphertext?: string
          password_iv?: string
          password_tag?: string
          site?: string
          trainee_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainee_credentials_trainee_id_fkey"
            columns: ["trainee_id"]
            isOneToOne: false
            referencedRelation: "trainees"
            referencedColumns: ["id"]
          },
        ]
      }
      trainees: {
        Row: {
          claiming_email: string
          country: string | null
          created_at: string
          full_name: string
          id: string
          removal_reason: string | null
          removed_at: string | null
          sort_order: number
          source_id: string
          tu1_email: string | null
          tu1_password: string | null
          tu2_email: string | null
          tu2_password: string | null
          workspace_id: string
        }
        Insert: {
          claiming_email: string
          country?: string | null
          created_at?: string
          full_name: string
          id?: string
          removal_reason?: string | null
          removed_at?: string | null
          sort_order?: number
          source_id: string
          tu1_email?: string | null
          tu1_password?: string | null
          tu2_email?: string | null
          tu2_password?: string | null
          workspace_id?: string
        }
        Update: {
          claiming_email?: string
          country?: string | null
          created_at?: string
          full_name?: string
          id?: string
          removal_reason?: string | null
          removed_at?: string | null
          sort_order?: number
          source_id?: string
          tu1_email?: string | null
          tu1_password?: string | null
          tu2_email?: string | null
          tu2_password?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainees_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      training_schedule: {
        Row: {
          created_at: string
          id: string
          start_date: string
          workspace_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          start_date: string
          workspace_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          start_date?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_schedule_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      video_comments: {
        Row: {
          author_name: string
          author_role: string
          body: string
          created_at: string
          day: number
          id: string
          workspace_id: string
        }
        Insert: {
          author_name: string
          author_role?: string
          body: string
          created_at?: string
          day: number
          id?: string
          workspace_id: string
        }
        Update: {
          author_name?: string
          author_role?: string
          body?: string
          created_at?: string
          day?: number
          id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      video_sessions: {
        Row: {
          anchor_position: number
          anchor_time: string
          created_at: string
          day: number
          ended: boolean
          id: string
          is_playing: boolean
          updated_at: string
          video_url: string
          workspace_id: string
        }
        Insert: {
          anchor_position?: number
          anchor_time?: string
          created_at?: string
          day: number
          ended?: boolean
          id?: string
          is_playing?: boolean
          updated_at?: string
          video_url: string
          workspace_id: string
        }
        Update: {
          anchor_position?: number
          anchor_time?: string
          created_at?: string
          day?: number
          ended?: boolean
          id?: string
          is_playing?: boolean
          updated_at?: string
          video_url?: string
          workspace_id?: string
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          created_at: string
          disabled: boolean
          id: string
          is_root: boolean
          name: string
          owner_user_id: string | null
          slug: string
        }
        Insert: {
          created_at?: string
          disabled?: boolean
          id?: string
          is_root?: boolean
          name: string
          owner_user_id?: string | null
          slug: string
        }
        Update: {
          created_at?: string
          disabled?: boolean
          id?: string
          is_root?: boolean
          name?: string
          owner_user_id?: string | null
          slug?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
