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
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      calendar_feeds: {
        Row: {
          created_at: string
          crew_id: string | null
          last_fetched_at: string | null
          token: string
          vessel_id: string
        }
        Insert: {
          created_at?: string
          crew_id?: string | null
          last_fetched_at?: string | null
          token: string
          vessel_id: string
        }
        Update: {
          created_at?: string
          crew_id?: string | null
          last_fetched_at?: string | null
          token?: string
          vessel_id?: string
        }
        Relationships: []
      }
      charter_periods: {
        Row: {
          created_at: string
          end_date: string
          id: string
          is_immediate: boolean
          label: string | null
          start_date: string
          status: Database["public"]["Enums"]["charter_status"]
          vessel_id: string
        }
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          is_immediate?: boolean
          label?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["charter_status"]
          vessel_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          is_immediate?: boolean
          label?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["charter_status"]
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "charter_periods_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          vessel_id: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          vessel_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_leave: {
        Row: {
          created_at: string
          crew_member_id: string
          end_date: string
          id: string
          label: string | null
          start_date: string
          status: Database["public"]["Enums"]["charter_status"]
          vessel_id: string
        }
        Insert: {
          created_at?: string
          crew_member_id: string
          end_date: string
          id?: string
          label?: string | null
          start_date: string
          status?: Database["public"]["Enums"]["charter_status"]
          vessel_id: string
        }
        Update: {
          created_at?: string
          crew_member_id?: string
          end_date?: string
          id?: string
          label?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["charter_status"]
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_leave_crew_member_id_fkey"
            columns: ["crew_member_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_leave_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_members: {
        Row: {
          signed_off_on?: string | null
          service_breaks?: Json
          available_from: string
          created_at: string
          department: Database["public"]["Enums"]["department"]
          eligible: boolean
          full_name: string
          id: string
          ineligible_note: string | null
          ineligible_reason:
            | Database["public"]["Enums"]["ineligibility_reason"]
            | null
          position: string
          updated_at: string
          vessel_id: string
        }
        Insert: {
          signed_off_on?: string | null
          service_breaks?: Json
          available_from?: string
          created_at?: string
          department: Database["public"]["Enums"]["department"]
          eligible?: boolean
          full_name: string
          id?: string
          ineligible_note?: string | null
          ineligible_reason?:
            | Database["public"]["Enums"]["ineligibility_reason"]
            | null
          position: string
          updated_at?: string
          vessel_id: string
        }
        Update: {
          signed_off_on?: string | null
          service_breaks?: Json
          available_from?: string
          created_at?: string
          department?: Database["public"]["Enums"]["department"]
          eligible?: boolean
          full_name?: string
          id?: string
          ineligible_note?: string | null
          ineligible_reason?:
            | Database["public"]["Enums"]["ineligibility_reason"]
            | null
          position?: string
          updated_at?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crew_members_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      fairness_events: {
        Row: {
          created_at: string
          crew_id: string | null
          detail: Json | null
          id: string
          lane_id: string
          reason_code: string
          schedule_id: string | null
          vessel_id: string
          watch_date: string | null
        }
        Insert: {
          created_at?: string
          crew_id?: string | null
          detail?: Json | null
          id?: string
          lane_id: string
          reason_code: string
          schedule_id?: string | null
          vessel_id: string
          watch_date?: string | null
        }
        Update: {
          created_at?: string
          crew_id?: string | null
          detail?: Json | null
          id?: string
          lane_id?: string
          reason_code?: string
          schedule_id?: string | null
          vessel_id?: string
          watch_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fairness_events_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fairness_events_lane_id_fkey"
            columns: ["lane_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fairness_events_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fairness_events_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      fairness_ledger: {
        Row: {
          consecutive_run: number
          crew_id: string
          fairness_score: number | null
          friday_opportunities: number
          friday_watches: number
          id: string
          lane_id: string
          last_watch_date: string | null
          last_weekend_date: string | null
          seed_consecutive_run: number
          seed_friday_opportunities: number
          seed_friday_watches: number
          seed_last_watch_date: string | null
          seed_last_weekend_date: string | null
          seed_total_watches: number
          seed_weekday_opportunities: number
          seed_weekday_watches: number
          seed_weekend_opportunities: number
          seed_weekend_watches: number
          total_watches: number
          updated_at: string
          vessel_id: string
          weekday_opportunities: number
          weekday_watches: number
          weekend_opportunities: number
          weekend_watches: number
        }
        Insert: {
          consecutive_run?: number
          crew_id: string
          fairness_score?: number | null
          friday_opportunities?: number
          friday_watches?: number
          id?: string
          lane_id: string
          last_watch_date?: string | null
          last_weekend_date?: string | null
          seed_consecutive_run?: number
          seed_friday_opportunities?: number
          seed_friday_watches?: number
          seed_last_watch_date?: string | null
          seed_last_weekend_date?: string | null
          seed_total_watches?: number
          seed_weekday_opportunities?: number
          seed_weekday_watches?: number
          seed_weekend_opportunities?: number
          seed_weekend_watches?: number
          total_watches?: number
          updated_at?: string
          vessel_id: string
          weekday_opportunities?: number
          weekday_watches?: number
          weekend_opportunities?: number
          weekend_watches?: number
        }
        Update: {
          consecutive_run?: number
          crew_id?: string
          fairness_score?: number | null
          friday_opportunities?: number
          friday_watches?: number
          id?: string
          lane_id?: string
          last_watch_date?: string | null
          last_weekend_date?: string | null
          seed_consecutive_run?: number
          seed_friday_opportunities?: number
          seed_friday_watches?: number
          seed_last_watch_date?: string | null
          seed_last_weekend_date?: string | null
          seed_total_watches?: number
          seed_weekday_opportunities?: number
          seed_weekday_watches?: number
          seed_weekend_opportunities?: number
          seed_weekend_watches?: number
          total_watches?: number
          updated_at?: string
          vessel_id?: string
          weekday_opportunities?: number
          weekday_watches?: number
          weekend_opportunities?: number
          weekend_watches?: number
        }
        Relationships: [
          {
            foreignKeyName: "fairness_ledger_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fairness_ledger_lane_id_fkey"
            columns: ["lane_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fairness_ledger_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      lane_departments: {
        Row: {
          created_at: string
          department: Database["public"]["Enums"]["department"]
          id: string
          lane_id: string
          vessel_id: string
        }
        Insert: {
          created_at?: string
          department: Database["public"]["Enums"]["department"]
          id?: string
          lane_id: string
          vessel_id: string
        }
        Update: {
          created_at?: string
          department?: Database["public"]["Enums"]["department"]
          id?: string
          lane_id?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lane_department_same_vessel"
            columns: ["lane_id", "vessel_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id", "vessel_id"]
          },
          {
            foreignKeyName: "lane_departments_lane_id_fkey"
            columns: ["lane_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lane_departments_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      app_feedback: {
        Row: {
          id: string
          user_id: string
          vessel_id: string | null
          usefulness: number
          recommend: number
          comment: string | null
          source: "widget" | "whats_new"
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      profiles: {
        Row: {
          details_completed_at: string | null
          phone: string | null
          referral_code: string | null
          referred_by: string | null
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          onboarding_complete: boolean
          onboarding_step: Database["public"]["Enums"]["onboarding_step"]
          payment_status: Database["public"]["Enums"]["payment_status"]
          product_tier: Database["public"]["Enums"]["product_tier"] | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          username: string | null
          vessel_id: string | null
        }
        Insert: {
          details_completed_at?: string | null
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          onboarding_complete?: boolean
          onboarding_step?: Database["public"]["Enums"]["onboarding_step"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          product_tier?: Database["public"]["Enums"]["product_tier"] | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          username?: string | null
          vessel_id?: string | null
        }
        Update: {
          details_completed_at?: string | null
          phone?: string | null
          referral_code?: string | null
          referred_by?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          onboarding_complete?: boolean
          onboarding_step?: Database["public"]["Enums"]["onboarding_step"]
          payment_status?: Database["public"]["Enums"]["payment_status"]
          product_tier?: Database["public"]["Enums"]["product_tier"] | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          username?: string | null
          vessel_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      rota_seed: {
        Row: {
          baseline: Json
          history_estimated: boolean
          records: Json
          updated_at: string
          vessel_id: string
        }
        Insert: {
          baseline?: Json
          history_estimated?: boolean
          records?: Json
          updated_at?: string
          vessel_id: string
        }
        Update: {
          baseline?: Json
          history_estimated?: boolean
          records?: Json
          updated_at?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rota_seed_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: true
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          created_at: string
          end_date: string
          engine_version: number
          generated_at: string
          horizon_weeks: number
          id: string
          is_current: boolean
          is_historical: boolean
          restored_from: string | null
          rota_snapshot: Json | null
          start_date: string
          vessel_id: string
        }
        Insert: {
          created_at?: string
          end_date: string
          engine_version?: number
          generated_at?: string
          horizon_weeks: number
          id?: string
          is_current?: boolean
          is_historical?: boolean
          restored_from?: string | null
          rota_snapshot?: Json | null
          start_date: string
          vessel_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          engine_version?: number
          generated_at?: string
          horizon_weeks?: number
          id?: string
          is_current?: boolean
          is_historical?: boolean
          restored_from?: string | null
          rota_snapshot?: Json | null
          start_date?: string
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      special_days: {
        Row: {
          created_at: string
          day: number
          id: string
          month: number
          name: string
          vessel_id: string
          weight: number
          year: number | null
        }
        Insert: {
          created_at?: string
          day: number
          id?: string
          month: number
          name: string
          vessel_id: string
          weight?: number
          year?: number | null
        }
        Update: {
          created_at?: string
          day?: number
          id?: string
          month?: number
          name?: string
          vessel_id?: string
          weight?: number
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "special_days_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_uploads: {
        Row: {
          bucket: string
          created_at: string
          id: string
          kind: string
          object_path: string
          parsed: boolean
          vessel_id: string
        }
        Insert: {
          bucket: string
          created_at?: string
          id?: string
          kind: string
          object_path: string
          parsed?: boolean
          vessel_id: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
          kind?: string
          object_path?: string
          parsed?: boolean
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "storage_uploads_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      vessel_fairness: {
        Row: {
          calculation_version?: number
          balance: string | null
          consecutive_run: number
          crew_id: string
          deviation: number | null
          fairness_score: number | null
          friday_opportunities: number
          friday_watches: number
          history_estimated: boolean
          last_watch_date: string | null
          last_weekend_date: string | null
          total_watches: number
          updated_at: string
          vessel_id: string
          weekday_opportunities: number
          weekday_watches: number
          weekend_opportunities: number
          weekend_watches: number
        }
        Insert: {
          calculation_version?: number
          balance?: string | null
          consecutive_run?: number
          crew_id: string
          deviation?: number | null
          fairness_score?: number | null
          friday_opportunities?: number
          friday_watches?: number
          history_estimated?: boolean
          last_watch_date?: string | null
          last_weekend_date?: string | null
          total_watches?: number
          updated_at?: string
          vessel_id: string
          weekday_opportunities?: number
          weekday_watches?: number
          weekend_opportunities?: number
          weekend_watches?: number
        }
        Update: {
          calculation_version?: number
          balance?: string | null
          consecutive_run?: number
          crew_id?: string
          deviation?: number | null
          fairness_score?: number | null
          friday_opportunities?: number
          friday_watches?: number
          history_estimated?: boolean
          last_watch_date?: string | null
          last_weekend_date?: string | null
          total_watches?: number
          updated_at?: string
          vessel_id?: string
          weekday_opportunities?: number
          weekday_watches?: number
          weekend_opportunities?: number
          weekend_watches?: number
        }
        Relationships: [
          {
            foreignKeyName: "vessel_fairness_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vessel_fairness_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      vessels: {
        Row: {
          leave_changed_at?: string | null
          leave_warning_dismissed_at?: string | null
          created_at: string
          crew_change_warning_dismissed_at: string | null
          calendar_cleared_at: string | null
          fairness_reset_at: string | null
          id: string
          length_m: number | null
          name: string
          owner_id: string
          rota_revision: number
          schedule_coverage_warning_dismissed_at: string | null
          settings_change_warning_dismissed_at: string | null
          updated_at: string
          watch_settings_reconciliation_dismissed_at: string | null
        }
        Insert: {
          leave_changed_at?: string | null
          leave_warning_dismissed_at?: string | null
          created_at?: string
          crew_change_warning_dismissed_at?: string | null
          calendar_cleared_at?: string | null
          fairness_reset_at?: string | null
          id?: string
          length_m?: number | null
          name?: string
          owner_id: string
          rota_revision?: number
          schedule_coverage_warning_dismissed_at?: string | null
          settings_change_warning_dismissed_at?: string | null
          updated_at?: string
          watch_settings_reconciliation_dismissed_at?: string | null
        }
        Update: {
          leave_changed_at?: string | null
          leave_warning_dismissed_at?: string | null
          created_at?: string
          crew_change_warning_dismissed_at?: string | null
          calendar_cleared_at?: string | null
          fairness_reset_at?: string | null
          id?: string
          length_m?: number | null
          name?: string
          owner_id?: string
          rota_revision?: number
          schedule_coverage_warning_dismissed_at?: string | null
          settings_change_warning_dismissed_at?: string | null
          updated_at?: string
          watch_settings_reconciliation_dismissed_at?: string | null
        }
        Relationships: []
      }
      watch_assignments: {
        Row: {
          created_at: string
          crew_id: string
          day_type: Database["public"]["Enums"]["day_type"]
          id: string
          is_friday: boolean
          is_manual: boolean
          lane_id: string
          schedule_id: string
          vessel_id: string
          watch_date: string
        }
        Insert: {
          created_at?: string
          crew_id: string
          day_type: Database["public"]["Enums"]["day_type"]
          id?: string
          is_friday?: boolean
          is_manual?: boolean
          lane_id: string
          schedule_id: string
          vessel_id: string
          watch_date: string
        }
        Update: {
          created_at?: string
          crew_id?: string
          day_type?: Database["public"]["Enums"]["day_type"]
          id?: string
          is_friday?: boolean
          is_manual?: boolean
          lane_id?: string
          schedule_id?: string
          vessel_id?: string
          watch_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_assignments_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_assignments_lane_id_fkey"
            columns: ["lane_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_assignments_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "watch_assignments_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_lanes: {
        Row: {
          active: boolean
          created_at: string
          department: Database["public"]["Enums"]["department"] | null
          id: string
          kind: Database["public"]["Enums"]["watch_lane_kind"]
          label: string
          position: number
          vessel_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          department?: Database["public"]["Enums"]["department"] | null
          id?: string
          kind: Database["public"]["Enums"]["watch_lane_kind"]
          label: string
          position?: number
          vessel_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          department?: Database["public"]["Enums"]["department"] | null
          id?: string
          kind?: Database["public"]["Enums"]["watch_lane_kind"]
          label?: string
          position?: number
          vessel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_lanes_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_pins: {
        Row: {
          acknowledged: string[]
          created_at: string
          crew_member_id: string
          id: string
          lane_id: string
          note: string | null
          vessel_id: string
          watch_date: string
        }
        Insert: {
          acknowledged?: string[]
          created_at?: string
          crew_member_id: string
          id?: string
          lane_id: string
          note?: string | null
          vessel_id: string
          watch_date: string
        }
        Update: {
          acknowledged?: string[]
          created_at?: string
          crew_member_id?: string
          id?: string
          lane_id?: string
          note?: string | null
          vessel_id?: string
          watch_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "watch_pins_crew_member_id_fkey"
            columns: ["crew_member_id", "vessel_id"]
            isOneToOne: false
            referencedRelation: "crew_members"
            referencedColumns: ["id", "vessel_id"]
          },
          {
            foreignKeyName: "watch_pins_lane_id_fkey"
            columns: ["lane_id", "vessel_id"]
            isOneToOne: false
            referencedRelation: "watch_lanes"
            referencedColumns: ["id", "vessel_id"]
          },
          {
            foreignKeyName: "watch_pins_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: false
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
      watch_settings: {
        Row: {
          min_rest_days?: number
          weekly_watch_cap?: number
          created_at: string
          generation_end_date: string | null
          generation_mode: Database["public"]["Enums"]["generation_mode"]
          generation_start_date: string | null
          horizon_weeks: number
          include_weekends: boolean
          schedule_start_date: string
          selected_departments: Database["public"]["Enums"]["department"][]
          tier: Database["public"]["Enums"]["product_tier"]
          updated_at: string
          vessel_id: string
          weekday_rotation_anchor: number | null
          weekend_rotation_anchor: number | null
          rota_priority: string[]
          weekend_structure: Database["public"]["Enums"]["weekend_structure"]
        }
        Insert: {
          min_rest_days?: number
          weekly_watch_cap?: number
          created_at?: string
          generation_end_date?: string | null
          generation_mode?: Database["public"]["Enums"]["generation_mode"]
          generation_start_date?: string | null
          horizon_weeks?: number
          include_weekends?: boolean
          schedule_start_date: string
          selected_departments?: Database["public"]["Enums"]["department"][]
          tier: Database["public"]["Enums"]["product_tier"]
          updated_at?: string
          vessel_id: string
          weekday_rotation_anchor?: number | null
          weekend_rotation_anchor?: number | null
          rota_priority?: string[]
          weekend_structure?: Database["public"]["Enums"]["weekend_structure"]
        }
        Update: {
          min_rest_days?: number
          weekly_watch_cap?: number
          created_at?: string
          generation_end_date?: string | null
          generation_mode?: Database["public"]["Enums"]["generation_mode"]
          generation_start_date?: string | null
          horizon_weeks?: number
          include_weekends?: boolean
          schedule_start_date?: string
          selected_departments?: Database["public"]["Enums"]["department"][]
          tier?: Database["public"]["Enums"]["product_tier"]
          updated_at?: string
          vessel_id?: string
          weekday_rotation_anchor?: number | null
          weekend_rotation_anchor?: number | null
          rota_priority?: string[]
          weekend_structure?: Database["public"]["Enums"]["weekend_structure"]
        }
        Relationships: [
          {
            foreignKeyName: "watch_settings_vessel_id_fkey"
            columns: ["vessel_id"]
            isOneToOne: true
            referencedRelation: "vessels"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_whats_new: {
        Args: { p_user_id: string; p_release: string }
        Returns: boolean
      }
      apply_manual_override: {
        Args: { p_plan: Json; p_revision: number; p_vessel: string }
        Returns: undefined
      }
      current_vessel_id: { Args: never; Returns: string }
      publish_rota: {
        Args: { p_plan: Json; p_revision: number; p_vessel: string }
        Returns: string
      }
      replace_rota_seed: {
        Args: { p_records: Json; p_revision: number; p_vessel: string }
        Returns: undefined
      }
      reset_fairness_history: { Args: never; Returns: undefined }
      set_generation_window: {
        Args: {
          p_mode: Database["public"]["Enums"]["generation_mode"]
          p_start: string | null
          p_end: string | null
          p_horizon_weeks: number
        }
        Returns: undefined
      }
      create_calendar_feed: {
        Args: { p_crew?: string | null }
        Returns: string
      }
      revoke_calendar_feed: {
        Args: { p_crew?: string | null }
        Returns: undefined
      }
      save_onboarding_details: {
        Args: { p_full_name: string; p_vessel_name: string; p_phone: string; p_referral_code?: string }
        Returns: undefined
      }
      submit_feedback: {
        Args: { p_usefulness: number; p_recommend: number; p_comment?: string; p_source?: string }
        Returns: undefined
      }
      set_watch_mode: {
        Args: { p_tier: Database["public"]["Enums"]["product_tier"] }
        Returns: undefined
      }
      set_rota_priority: {
        Args: { p_order: string[] }
        Returns: undefined
      }
      save_watch_configuration: {
        Args: { p_lanes: Json; p_settings: Json }
        Returns: undefined
      }
    }
    Enums: {
      charter_status: "booked" | "cancelled"
      day_type: "weekday" | "weekend"
      generation_mode: "weeks" | "month" | "range"
      department: "deck" | "interior" | "engineering" | "officer"
      ineligibility_reason:
        | "leave"
        | "sick"
        | "training"
        | "role_exempt"
        | "other"
      onboarding_step: "crew" | "settings" | "generate" | "complete"
      payment_status: "unpaid" | "active" | "past_due" | "canceled"
      product_tier: "solo" | "dual" | "triple"
      watch_lane_kind: "solo" | "dept"
      weekend_structure: "per_day" | "sat_sun_block" | "fri_sat_sun_block"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      charter_status: ["booked", "cancelled"],
      day_type: ["weekday", "weekend"],
      generation_mode: ["weeks", "month", "range"],
      department: ["deck", "interior", "engineering", "officer"],
      ineligibility_reason: [
        "leave",
        "sick",
        "training",
        "role_exempt",
        "other",
      ],
      onboarding_step: ["crew", "settings", "generate", "complete"],
      payment_status: ["unpaid", "active", "past_due", "canceled"],
      product_tier: ["solo", "dual", "triple"],
      watch_lane_kind: ["solo", "dept"],
      weekend_structure: ["per_day", "sat_sun_block", "fri_sat_sun_block"],
    },
  },
} as const
