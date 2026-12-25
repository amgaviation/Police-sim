export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      accounts: {
        Row: {
          adult_attested_at: string | null;
          closing_at: string | null;
          created_at: string;
          status: string;
          terms_accepted_at: string | null;
          terms_version: string | null;
          user_id: string;
          work_terms_accepted_at: string | null;
          work_terms_version: string | null;
        };
        ComputedFields: never;
        Insert: {
          adult_attested_at?: string | null;
          closing_at?: string | null;
          created_at?: string;
          status?: string;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          user_id: string;
          work_terms_accepted_at?: string | null;
          work_terms_version?: string | null;
        };
        Update: {
          adult_attested_at?: string | null;
          closing_at?: string | null;
          created_at?: string;
          status?: string;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          user_id?: string;
          work_terms_accepted_at?: string | null;
          work_terms_version?: string | null;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          city: string;
          facts: NonNullable<Json>;
          id: string;
          label: string;
          line1: string;
          line2: string | null;
          location: unknown;
          state: string;
          user_id: string;
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          city: string;
          facts?: NonNullable<Json>;
          id?: string;
          label: string;
          line1: string;
          line2?: string | null;
          location?: unknown;
          state: string;
          user_id?: string;
          zip: string;
        };
        Update: {
          city?: string;
          facts?: NonNullable<Json>;
          id?: string;
          label?: string;
          line1?: string;
          line2?: string | null;
          location?: unknown;
          state?: string;
          user_id?: string;
          zip?: string;
        };
        Relationships: [];
      };
      blocks: {
        Row: {
          at: string;
          blocked_id: string;
          blocker_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          blocked_id: string;
          blocker_id?: string;
        };
        Update: {
          at?: string;
          blocked_id?: string;
          blocker_id?: string;
        };
        Relationships: [];
      };
      cards: {
        Row: {
          added_at: string;
          brand: string;
          chosen: boolean;
          exp_month: number;
          exp_year: number;
          fingerprint: string;
          id: string;
          last4: string;
          method_ref: string;
          removed_at: string | null;
          user_id: string;
          wallet: string | null;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          brand: string;
          chosen?: boolean;
          exp_month: number;
          exp_year: number;
          fingerprint: string;
          id?: string;
          last4: string;
          method_ref: string;
          removed_at?: string | null;
          user_id: string;
          wallet?: string | null;
        };
        Update: {
          added_at?: string;
          brand?: string;
          chosen?: boolean;
          exp_month?: number;
          exp_year?: number;
          fingerprint?: string;
          id?: string;
          last4?: string;
          method_ref?: string;
          removed_at?: string | null;
          user_id?: string;
          wallet?: string | null;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          enabled: boolean;
          id: string;
          name: string;
          position: number;
          weather: string[];
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          id: string;
          name: string;
          position: number;
          weather?: string[];
        };
        Update: {
          enabled?: boolean;
          id?: string;
          name?: string;
          position?: number;
          weather?: string[];
        };
        Relationships: [];
      };
      change_orders: {
        Row: {
          answered_at: string | null;
          asked_at: string;
          cents: number;
          id: string;
          job_id: string;
          payment_id: string | null;
          reason: string;
          state: string;
          title: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          asked_at?: string;
          cents: number;
          id: string;
          job_id: string;
          payment_id?: string | null;
          reason?: string;
          state?: string;
          title: string;
          worker_id: string;
        };
        Update: {
          answered_at?: string | null;
          asked_at?: string;
          cents?: number;
          id?: string;
          job_id?: string;
          payment_id?: string | null;
          reason?: string;
          state?: string;
          title?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'change_orders_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'change_orders_payment_id_fkey';
            columns: ['payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['id'];
          },
        ];
      };
      earnings: {
        Row: {
          available_at: string;
          commission_cents: number;
          earned_at: string;
          gross_cents: number;
          id: string;
          job_id: string;
          kind: string;
          net_cents: number;
          offset_cents: number;
          payment_id: string;
          refunded_cents: number;
          reversed_cents: number;
          sent_at: string | null;
          sent_cents: number;
          state: string;
          title: string;
          transfer_ref: string | null;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          available_at: string;
          commission_cents: number;
          earned_at?: string;
          gross_cents: number;
          id?: string;
          job_id: string;
          kind: string;
          net_cents: number;
          offset_cents?: number;
          payment_id: string;
          refunded_cents?: number;
          reversed_cents?: number;
          sent_at?: string | null;
          sent_cents?: number;
          state?: string;
          title: string;
          transfer_ref?: string | null;
          worker_id: string;
        };
        Update: {
          available_at?: string;
          commission_cents?: number;
          earned_at?: string;
          gross_cents?: number;
          id?: string;
          job_id?: string;
          kind?: string;
          net_cents?: number;
          offset_cents?: number;
          payment_id?: string;
          refunded_cents?: number;
          reversed_cents?: number;
          sent_at?: string | null;
          sent_cents?: number;
          state?: string;
          title?: string;
          transfer_ref?: string | null;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'earnings_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'earnings_payment_id_fkey';
            columns: ['payment_id'];
            isOneToOne: true;
            referencedRelation: 'payments';
            referencedColumns: ['id'];
          },
        ];
      };
      expenses: {
        Row: {
          cents: number | null;
          created_at: string;
          id: string;
          kind: string;
          miles: number | null;
          note: string;
          on_day: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cents?: number | null;
          created_at?: string;
          id?: string;
          kind: string;
          miles?: number | null;
          note?: string;
          on_day: string;
          user_id?: string;
        };
        Update: {
          cents?: number | null;
          created_at?: string;
          id?: string;
          kind?: string;
          miles?: number | null;
          note?: string;
          on_day?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      favorites: {
        Row: {
          at: string;
          user_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          user_id?: string;
          worker_id: string;
        };
        Update: {
          at?: string;
          user_id?: string;
          worker_id?: string;
        };
        Relationships: [];
      };
      feature_flags: {
        Row: {
          enabled: boolean;
          id: number;
          key: string;
          state: string | null;
          zip: string | null;
        };
        ComputedFields: never;
        Insert: {
          enabled: boolean;
          id?: never;
          key: string;
          state?: string | null;
          zip?: string | null;
        };
        Update: {
          enabled?: boolean;
          id?: never;
          key?: string;
          state?: string | null;
          zip?: string | null;
        };
        Relationships: [];
      };
      job_addresses: {
        Row: {
          access_notes: string | null;
          door: unknown;
          door_tries: number;
          job_id: string;
          line1: string;
          line2: string | null;
        };
        ComputedFields: never;
        Insert: {
          access_notes?: string | null;
          door?: unknown;
          door_tries?: number;
          job_id: string;
          line1: string;
          line2?: string | null;
        };
        Update: {
          access_notes?: string | null;
          door?: unknown;
          door_tries?: number;
          job_id?: string;
          line1?: string;
          line2?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'job_addresses_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: true;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      job_events: {
        Row: {
          action: string;
          actor: string;
          actor_id: string | null;
          at: string;
          id: number;
          job_id: string;
          note: string | null;
          reason: string | null;
          worker_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor: string;
          actor_id?: string | null;
          at?: string;
          id?: never;
          job_id: string;
          note?: string | null;
          reason?: string | null;
          worker_id?: string | null;
        };
        Update: {
          action?: string;
          actor?: string;
          actor_id?: string | null;
          at?: string;
          id?: never;
          job_id?: string;
          note?: string | null;
          reason?: string | null;
          worker_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'job_events_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      job_invites: {
        Row: {
          at: string;
          job_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          job_id: string;
          worker_id: string;
        };
        Update: {
          at?: string;
          job_id?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_invites_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      job_parts: {
        Row: {
          approved_at: string | null;
          cents: number;
          created_at: string;
          id: string;
          job_id: string;
          kind: string;
          starts_at: string;
          state: string;
          submitted_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          cents: number;
          created_at?: string;
          id?: string;
          job_id: string;
          kind: string;
          starts_at: string;
          state?: string;
          submitted_at?: string | null;
          title: string;
        };
        Update: {
          approved_at?: string | null;
          cents?: number;
          created_at?: string;
          id?: string;
          job_id?: string;
          kind?: string;
          starts_at?: string;
          state?: string;
          submitted_at?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'job_parts_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      job_photos: {
        Row: {
          added_at: string;
          added_by: string;
          claim: string | null;
          claimed_at: string | null;
          held: boolean;
          id: string;
          job_id: string;
          kind: string;
          ready: boolean;
          video: boolean;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by: string;
          claim?: string | null;
          claimed_at?: string | null;
          held?: boolean;
          id: string;
          job_id: string;
          kind: string;
          ready?: boolean;
          video?: boolean;
        };
        Update: {
          added_at?: string;
          added_by?: string;
          claim?: string | null;
          claimed_at?: string | null;
          held?: boolean;
          id?: string;
          job_id?: string;
          kind?: string;
          ready?: boolean;
          video?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'job_photos_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      jobs: {
        Row: {
          answers: NonNullable<Json>;
          asap: boolean;
          asked_cents: number | null;
          asked_hours: number | null;
          booked_at: string | null;
          booked_by: string | null;
          city: string;
          commission_bps: number | null;
          completed_at: string | null;
          created_at: string;
          customer_id: string;
          details: string;
          earliest: string;
          ends_at: string | null;
          fee_cents: number;
          first_come: boolean;
          fixing: boolean;
          held_for: string | null;
          hours: number | null;
          id: string;
          in_state: string;
          latest: string;
          plan_id: string | null;
          point: unknown;
          price_cents: number | null;
          pricing: string;
          sent_hash: string;
          service_id: string | null;
          starts_at: string | null;
          state: string;
          state_since: string;
          submitted_at: string | null;
          tier: number | null;
          time_zone: string;
          title: string;
          trade: string | null;
          worker_id: string | null;
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          answers?: NonNullable<Json>;
          asap?: boolean;
          asked_cents?: number | null;
          asked_hours?: number | null;
          booked_at?: string | null;
          booked_by?: string | null;
          city: string;
          commission_bps?: number | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id: string;
          details?: string;
          earliest: string;
          ends_at?: string | null;
          fee_cents?: number;
          first_come?: boolean;
          fixing?: boolean;
          held_for?: string | null;
          hours?: number | null;
          id: string;
          in_state: string;
          latest: string;
          plan_id?: string | null;
          point: unknown;
          price_cents?: number | null;
          pricing: string;
          sent_hash: string;
          service_id?: string | null;
          starts_at?: string | null;
          state?: string;
          state_since?: string;
          submitted_at?: string | null;
          tier?: number | null;
          time_zone: string;
          title: string;
          trade?: string | null;
          worker_id?: string | null;
          zip: string;
        };
        Update: {
          answers?: NonNullable<Json>;
          asap?: boolean;
          asked_cents?: number | null;
          asked_hours?: number | null;
          booked_at?: string | null;
          booked_by?: string | null;
          city?: string;
          commission_bps?: number | null;
          completed_at?: string | null;
          created_at?: string;
          customer_id?: string;
          details?: string;
          earliest?: string;
          ends_at?: string | null;
          fee_cents?: number;
          first_come?: boolean;
          fixing?: boolean;
          held_for?: string | null;
          hours?: number | null;
          id?: string;
          in_state?: string;
          latest?: string;
          plan_id?: string | null;
          point?: unknown;
          price_cents?: number | null;
          pricing?: string;
          sent_hash?: string;
          service_id?: string | null;
          starts_at?: string | null;
          state?: string;
          state_since?: string;
          submitted_at?: string | null;
          tier?: number | null;
          time_zone?: string;
          title?: string;
          trade?: string | null;
          worker_id?: string | null;
          zip?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'jobs_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'jobs_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['id'];
          },
        ];
      };
      license_rules: {
        Row: {
          id: number;
          license_name: string | null;
          license_required: boolean;
          reviewed_at: string | null;
          reviewed_by: string | null;
          service_id: string | null;
          source_url: string;
          state: string;
          status: string;
          trade: string;
        };
        ComputedFields: never;
        Insert: {
          id?: never;
          license_name?: string | null;
          license_required: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          service_id?: string | null;
          source_url: string;
          state: string;
          status?: string;
          trade: string;
        };
        Update: {
          id?: never;
          license_name?: string | null;
          license_required?: boolean;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          service_id?: string | null;
          source_url?: string;
          state?: string;
          status?: string;
          trade?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'license_rules_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['id'];
          },
        ];
      };
      memberships: {
        Row: {
          checked_at: string;
          renews: boolean;
          store: string;
          until: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          checked_at?: string;
          renews: boolean;
          store: string;
          until: string;
          user_id: string;
        };
        Update: {
          checked_at?: string;
          renews?: boolean;
          store?: string;
          until?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          body: string;
          flag: string | null;
          id: string;
          job_id: string;
          sender_id: string;
          sent_at: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          flag?: string | null;
          id: string;
          job_id: string;
          sender_id: string;
          sent_at?: string;
          worker_id: string;
        };
        Update: {
          body?: string;
          flag?: string | null;
          id?: string;
          job_id?: string;
          sender_id?: string;
          sent_at?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_job_id_worker_id_fkey';
            columns: ['job_id', 'worker_id'];
            isOneToOne: false;
            referencedRelation: 'threads';
            referencedColumns: ['job_id', 'worker_id'];
          },
        ];
      };
      notice_prefs: {
        Row: {
          jobs: boolean;
          messages: boolean;
          nearby: boolean;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          jobs?: boolean;
          messages?: boolean;
          nearby?: boolean;
          user_id?: string;
        };
        Update: {
          jobs?: boolean;
          messages?: boolean;
          nearby?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      notices: {
        Row: {
          about: string | null;
          at: string;
          body: string;
          id: number;
          link: string;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          about?: string | null;
          at?: string;
          body: string;
          id?: never;
          link: string;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          about?: string | null;
          at?: string;
          body?: string;
          id?: never;
          link?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      offer_templates: {
        Row: {
          created_at: string;
          id: string;
          message: string;
          name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          message: string;
          name: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      offers: {
        Row: {
          hours: number | null;
          id: string;
          job_id: string;
          message: string;
          minutes: number;
          price_cents: number;
          sent_at: string;
          stages: Json | null;
          starts_at: string;
          state: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          hours?: number | null;
          id: string;
          job_id: string;
          message?: string;
          minutes: number;
          price_cents: number;
          sent_at?: string;
          stages?: Json | null;
          starts_at: string;
          state?: string;
          worker_id: string;
        };
        Update: {
          hours?: number | null;
          id?: string;
          job_id?: string;
          message?: string;
          minutes?: number;
          price_cents?: number;
          sent_at?: string;
          stages?: Json | null;
          starts_at?: string;
          state?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'offers_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          authorize_at: string;
          bank_dispute: string | null;
          capture_before: string | null;
          card_id: string | null;
          cents: number;
          charge_ref: string | null;
          commission_bps: number;
          created_at: string;
          customer_id: string;
          fee_cents: number;
          goal: string;
          held_cents: number | null;
          id: string;
          intent_ref: string | null;
          job_id: string;
          kind: string;
          paid_at: string | null;
          part_id: string | null;
          problem: string | null;
          refunded_cents: number;
          rewarded_cents: number;
          state: string;
          tried_at: string | null;
          tries: number;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          authorize_at: string;
          bank_dispute?: string | null;
          capture_before?: string | null;
          card_id?: string | null;
          cents: number;
          charge_ref?: string | null;
          commission_bps: number;
          created_at?: string;
          customer_id: string;
          fee_cents?: number;
          goal?: string;
          held_cents?: number | null;
          id?: string;
          intent_ref?: string | null;
          job_id: string;
          kind: string;
          paid_at?: string | null;
          part_id?: string | null;
          problem?: string | null;
          refunded_cents?: number;
          rewarded_cents?: number;
          state?: string;
          tried_at?: string | null;
          tries?: number;
          worker_id: string;
        };
        Update: {
          authorize_at?: string;
          bank_dispute?: string | null;
          capture_before?: string | null;
          card_id?: string | null;
          cents?: number;
          charge_ref?: string | null;
          commission_bps?: number;
          created_at?: string;
          customer_id?: string;
          fee_cents?: number;
          goal?: string;
          held_cents?: number | null;
          id?: string;
          intent_ref?: string | null;
          job_id?: string;
          kind?: string;
          paid_at?: string | null;
          part_id?: string | null;
          problem?: string | null;
          refunded_cents?: number;
          rewarded_cents?: number;
          state?: string;
          tried_at?: string | null;
          tries?: number;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_card_id_fkey';
            columns: ['card_id'];
            isOneToOne: false;
            referencedRelation: 'cards';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'payments_part_id_fkey';
            columns: ['part_id'];
            isOneToOne: false;
            referencedRelation: 'job_parts';
            referencedColumns: ['id'];
          },
        ];
      };
      payouts: {
        Row: {
          arrives_on: string | null;
          at: string;
          cents: number;
          id: string;
          payout_ref: string;
          state: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          arrives_on?: string | null;
          at?: string;
          cents: number;
          id?: string;
          payout_ref: string;
          state: string;
          worker_id: string;
        };
        Update: {
          arrives_on?: string | null;
          at?: string;
          cents?: number;
          id?: string;
          payout_ref?: string;
          state?: string;
          worker_id?: string;
        };
        Relationships: [];
      };
      plan_visits: {
        Row: {
          at: string;
          day: string | null;
          estimate: number | null;
          id: number;
          job_id: string | null;
          plan_id: string;
          state: string;
          storm: unknown;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          day?: string | null;
          estimate?: number | null;
          id?: never;
          job_id?: string | null;
          plan_id: string;
          state: string;
          storm?: unknown;
        };
        Update: {
          at?: string;
          day?: string | null;
          estimate?: number | null;
          id?: never;
          job_id?: string | null;
          plan_id?: string;
          state?: string;
          storm?: unknown;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_visits_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plan_visits_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          access_notes: string | null;
          address_id: string;
          amount: number | null;
          answers: NonNullable<Json>;
          asked_id: string | null;
          backup: boolean;
          created_at: string;
          customer_id: string;
          details: string;
          every_weeks: number | null;
          fee_cents: number;
          finish_hours: number | null;
          first_come: boolean;
          first_day: string | null;
          from_time: string | null;
          hours: number | null;
          id: string;
          kind: string;
          last_day: string | null;
          minutes: number;
          monthly_limit: number | null;
          paused_for: string | null;
          price_cents: number;
          pricing: string;
          ran_at: string | null;
          sent_hash: string;
          service_id: string;
          state: string;
          state_since: string;
          time_zone: string;
          title: string;
          to_time: string | null;
          weather: string | null;
          weekdays: number[] | null;
          worker_id: string | null;
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          access_notes?: string | null;
          address_id: string;
          amount?: number | null;
          answers?: NonNullable<Json>;
          asked_id?: string | null;
          backup?: boolean;
          created_at?: string;
          customer_id: string;
          details?: string;
          every_weeks?: number | null;
          fee_cents: number;
          finish_hours?: number | null;
          first_come?: boolean;
          first_day?: string | null;
          from_time?: string | null;
          hours?: number | null;
          id: string;
          kind: string;
          last_day?: string | null;
          minutes: number;
          monthly_limit?: number | null;
          paused_for?: string | null;
          price_cents: number;
          pricing: string;
          ran_at?: string | null;
          sent_hash: string;
          service_id: string;
          state: string;
          state_since?: string;
          time_zone: string;
          title: string;
          to_time?: string | null;
          weather?: string | null;
          weekdays?: number[] | null;
          worker_id?: string | null;
          zip: string;
        };
        Update: {
          access_notes?: string | null;
          address_id?: string;
          amount?: number | null;
          answers?: NonNullable<Json>;
          asked_id?: string | null;
          backup?: boolean;
          created_at?: string;
          customer_id?: string;
          details?: string;
          every_weeks?: number | null;
          fee_cents?: number;
          finish_hours?: number | null;
          first_come?: boolean;
          first_day?: string | null;
          from_time?: string | null;
          hours?: number | null;
          id?: string;
          kind?: string;
          last_day?: string | null;
          minutes?: number;
          monthly_limit?: number | null;
          paused_for?: string | null;
          price_cents?: number;
          pricing?: string;
          ran_at?: string | null;
          sent_hash?: string;
          service_id?: string;
          state?: string;
          state_since?: string;
          time_zone?: string;
          title?: string;
          to_time?: string | null;
          weather?: string | null;
          weekdays?: number[] | null;
          worker_id?: string | null;
          zip?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plans_address_id_fkey';
            columns: ['address_id'];
            isOneToOne: false;
            referencedRelation: 'addresses';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plans_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          display_name: string | null;
          joined_on: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          display_name?: string | null;
          joined_on?: string;
          user_id: string;
        };
        Update: {
          display_name?: string | null;
          joined_on?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      refunds: {
        Row: {
          at: string;
          by_staff: string | null;
          cents: number;
          customer_id: string;
          id: string;
          payment_id: string;
          refund_ref: string | null;
          reward: boolean;
          state: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          by_staff?: string | null;
          cents: number;
          customer_id: string;
          id?: string;
          payment_id: string;
          refund_ref?: string | null;
          reward?: boolean;
          state?: string;
        };
        Update: {
          at?: string;
          by_staff?: string | null;
          cents?: number;
          customer_id?: string;
          id?: string;
          payment_id?: string;
          refund_ref?: string | null;
          reward?: boolean;
          state?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'refunds_payment_id_fkey';
            columns: ['payment_id'];
            isOneToOne: false;
            referencedRelation: 'payments';
            referencedColumns: ['id'];
          },
        ];
      };
      reports: {
        Row: {
          about: string;
          at: string;
          closed_at: string | null;
          id: string;
          item: string | null;
          job_id: string | null;
          kind: string;
          member_id: string;
          note: string;
          reporter_id: string;
          said: string | null;
        };
        ComputedFields: never;
        Insert: {
          about: string;
          at?: string;
          closed_at?: string | null;
          id: string;
          item?: string | null;
          job_id?: string | null;
          kind: string;
          member_id: string;
          note?: string;
          reporter_id: string;
          said?: string | null;
        };
        Update: {
          about?: string;
          at?: string;
          closed_at?: string | null;
          id?: string;
          item?: string | null;
          job_id?: string | null;
          kind?: string;
          member_id?: string;
          note?: string;
          reporter_id?: string;
          said?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'reports_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      reviews: {
        Row: {
          author_id: string;
          body: string;
          id: string;
          job_id: string;
          of_worker: boolean;
          shown_at: string | null;
          stars: number;
          subject_id: string;
          written_at: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          body?: string;
          id?: string;
          job_id: string;
          of_worker: boolean;
          shown_at?: string | null;
          stars: number;
          subject_id: string;
          written_at?: string;
        };
        Update: {
          author_id?: string;
          body?: string;
          id?: string;
          job_id?: string;
          of_worker?: boolean;
          shown_at?: string | null;
          stars?: number;
          subject_id?: string;
          written_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reviews_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      rewards: {
        Row: {
          cents: number;
          earned_at: string;
          friend_id: string;
          id: string;
          member_id: string;
          refund_id: string | null;
          sent_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          cents: number;
          earned_at?: string;
          friend_id: string;
          id?: string;
          member_id: string;
          refund_id?: string | null;
          sent_at?: string | null;
        };
        Update: {
          cents?: number;
          earned_at?: string;
          friend_id?: string;
          id?: string;
          member_id?: string;
          refund_id?: string | null;
          sent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'rewards_refund_id_fkey';
            columns: ['refund_id'];
            isOneToOne: false;
            referencedRelation: 'refunds';
            referencedColumns: ['id'];
          },
        ];
      };
      saved_things: {
        Row: {
          added_at: string;
          facts: NonNullable<Json>;
          id: string;
          kind: string;
          name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          facts?: NonNullable<Json>;
          id?: string;
          kind: string;
          name: string;
          user_id?: string;
        };
        Update: {
          added_at?: string;
          facts?: NonNullable<Json>;
          id?: string;
          kind?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      services: {
        Row: {
          category_id: string;
          enabled: boolean;
          gate: string | null;
          id: string;
          name: string;
          photos: string[];
          pricing: string[];
          questions: NonNullable<Json>;
          synonyms: string[];
          tier: number;
          trade: string | null;
          words: unknown;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          enabled?: boolean;
          gate?: string | null;
          id: string;
          name: string;
          photos?: string[];
          pricing: string[];
          questions: NonNullable<Json>;
          synonyms?: string[];
          tier: number;
          trade?: string | null;
          words?: never;
        };
        Update: {
          category_id?: string;
          enabled?: boolean;
          gate?: string | null;
          id?: string;
          name?: string;
          photos?: string[];
          pricing?: string[];
          questions?: NonNullable<Json>;
          synonyms?: string[];
          tier?: number;
          trade?: string | null;
          words?: never;
        };
        Relationships: [
          {
            foreignKeyName: 'services_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['id'];
          },
        ];
      };
      settings: {
        Row: {
          about: string;
          key: string;
          shown: boolean;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          about: string;
          key: string;
          shown?: boolean;
          value: NonNullable<Json>;
        };
        Update: {
          about?: string;
          key?: string;
          shown?: boolean;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      threads: {
        Row: {
          customer_id: string;
          customer_read_at: string;
          job_id: string;
          last_at: string;
          last_body: string | null;
          last_from: string | null;
          worker_id: string;
          worker_read_at: string;
        };
        ComputedFields: never;
        Insert: {
          customer_id: string;
          customer_read_at?: string;
          job_id: string;
          last_at?: string;
          last_body?: string | null;
          last_from?: string | null;
          worker_id: string;
          worker_read_at?: string;
        };
        Update: {
          customer_id?: string;
          customer_read_at?: string;
          job_id?: string;
          last_at?: string;
          last_body?: string | null;
          last_from?: string | null;
          worker_id?: string;
          worker_read_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'threads_job_id_fkey';
            columns: ['job_id'];
            isOneToOne: false;
            referencedRelation: 'jobs';
            referencedColumns: ['id'];
          },
        ];
      };
      verifications: {
        Row: {
          expires_at: string | null;
          kind: string;
          problem: string | null;
          recheck_by: string | null;
          status: string;
          told_days: number | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          expires_at?: string | null;
          kind: string;
          problem?: string | null;
          recheck_by?: string | null;
          status: string;
          told_days?: number | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          expires_at?: string | null;
          kind?: string;
          problem?: string | null;
          recheck_by?: string | null;
          status?: string;
          told_days?: number | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      worker_hours: {
        Row: {
          ends: string;
          id: string;
          starts: string;
          weekday: number;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          ends: string;
          id?: string;
          starts: string;
          weekday: number;
          worker_id?: string;
        };
        Update: {
          ends?: string;
          id?: string;
          starts?: string;
          weekday?: number;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'worker_hours_worker_id_fkey';
            columns: ['worker_id'];
            isOneToOne: false;
            referencedRelation: 'worker_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      worker_licenses: {
        Row: {
          added_at: string;
          expires_on: string;
          id: string;
          number: string;
          problem: string | null;
          state: string;
          status: string;
          told_days: number | null;
          trade: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          expires_on: string;
          id?: string;
          number: string;
          problem?: string | null;
          state: string;
          status?: string;
          told_days?: number | null;
          trade: string;
          worker_id?: string;
        };
        Update: {
          added_at?: string;
          expires_on?: string;
          id?: string;
          number?: string;
          problem?: string | null;
          state?: string;
          status?: string;
          told_days?: number | null;
          trade?: string;
          worker_id?: string;
        };
        Relationships: [];
      };
      worker_profiles: {
        Row: {
          about: string | null;
          accepting: boolean;
          location: unknown;
          radius_miles: number;
          state: string;
          status: string;
          time_zone: string;
          user_id: string;
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          about?: string | null;
          accepting?: boolean;
          location?: unknown;
          radius_miles?: number;
          state: string;
          status?: string;
          time_zone?: string;
          user_id?: string;
          zip: string;
        };
        Update: {
          about?: string | null;
          accepting?: boolean;
          location?: unknown;
          radius_miles?: number;
          state?: string;
          status?: string;
          time_zone?: string;
          user_id?: string;
          zip?: string;
        };
        Relationships: [];
      };
      worker_services: {
        Row: {
          instant_book: boolean;
          minutes: number;
          pricing: string;
          qualified_until: string | null;
          rate_cents: number | null;
          service_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          instant_book?: boolean;
          minutes?: number;
          pricing: string;
          qualified_until?: string | null;
          rate_cents?: number | null;
          service_id: string;
          worker_id?: string;
        };
        Update: {
          instant_book?: boolean;
          minutes?: number;
          pricing?: string;
          qualified_until?: string | null;
          rate_cents?: number | null;
          service_id?: string;
          worker_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'worker_services_service_id_fkey';
            columns: ['service_id'];
            isOneToOne: false;
            referencedRelation: 'services';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'worker_services_worker_id_fkey';
            columns: ['worker_id'];
            isOneToOne: false;
            referencedRelation: 'worker_profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_offer: { Args: { offer: string; seen_total: number }; Returns: undefined };
      add_photo: {
        Args: { is_video?: boolean; job: string; kind: string; new_id: string };
        Returns: undefined;
      };
      agree: { Args: { seen: string; to_work?: boolean }; Returns: undefined };
      allow_contact_change: { Args: Record<PropertyKey, never>; Returns: undefined };
      am_pro: { Args: Record<PropertyKey, never>; Returns: boolean };
      answer_extra: {
        Args: { approve: boolean; extra: string; seen_total?: number };
        Returns: undefined;
      };
      answer_plan: {
        Args: { agree: boolean; plan: string; seen_price?: number };
        Returns: undefined;
      };
      approve_job: { Args: { job: string }; Returns: undefined };
      approve_stage: { Args: { part: string }; Returns: undefined };
      ask_for_more: {
        Args: { cents: number; job: string; new_id: string; reason: string; title: string };
        Returns: undefined;
      };
      ask_for_plan: { Args: { plan: string; worker: string }; Returns: undefined };
      block_member: { Args: { member: string }; Returns: undefined };
      book_worker: {
        Args: {
          access_notes: string;
          address: string;
          answers: Json;
          details: string;
          job_hours: number;
          new_id: string;
          seen_total: number;
          service: string;
          start: string;
          worker: string;
        };
        Returns: undefined;
      };
      cancel_job: { Args: { job: string; note?: string; reason: string }; Returns: undefined };
      choose_card: { Args: { card: string }; Returns: undefined };
      claim_doors: {
        Args: { sender_key: string };
        Returns: {
          city: string;
          job: string;
          line1: string;
          state: string;
          zip: string;
        }[];
      };
      claim_erasures: {
        Args: { sender_key: string };
        Returns: {
          id: number;
          kind: string;
          ref: string;
        }[];
      };
      claim_messages: {
        Args: { sender_key: string };
        Returns: {
          body: string;
          channel: string;
          id: number;
          link: string;
          recipient: string;
          replaces: string;
          subject: string;
        }[];
      };
      claim_money: { Args: { sender_key: string }; Returns: Json[] };
      claim_photo: { Args: { photo: string }; Returns: string };
      claim_receipts: { Args: { sender_key: string }; Returns: string[] };
      claim_weather: {
        Args: { sender_key: string };
        Returns: {
          grid: string;
          lat: number;
          lon: number;
          zip: string;
        }[];
      };
      close_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      close_concern: { Args: { concern: number; note: string }; Returns: undefined };
      decide_approval: { Args: { approval: string; approve: boolean }; Returns: undefined };
      decide_check: {
        Args: { member: string; note: string; of_kind: string; pass: boolean };
        Returns: undefined;
      };
      decide_dispute: { Args: { back: number; job: string; note: string }; Returns: string };
      decide_held: {
        Args: {
          job: string;
          job_tier?: number;
          job_trade?: string;
          note?: string;
          release: boolean;
        };
        Returns: undefined;
      };
      decide_license: {
        Args: { approve: boolean; license: string; note: string; problem: string };
        Returns: undefined;
      };
      decide_photo: { Args: { note: string; photo: string; show: boolean }; Returns: undefined };
      decide_review: {
        Args: { author: string; job: string; note: string; rule?: string; show: boolean };
        Returns: undefined;
      };
      decide_rule: {
        Args: { approve: boolean; read_source?: boolean; rule: number };
        Returns: undefined;
      };
      decline_offer: { Args: { offer: string }; Returns: undefined };
      dispute_job: { Args: { job: string; note: string }; Returns: undefined };
      drop_tip: { Args: { payment: string }; Returns: undefined };
      end_plan: { Args: { plan: string }; Returns: undefined };
      event_done: { Args: { event: string; kind: string }; Returns: undefined };
      event_seen: { Args: { event: string }; Returns: boolean };
      fake_list: { Args: { of_kind: string; only_id?: string; since?: string }; Returns: Json[] };
      fake_put: { Args: { data: Json; id: string; kind: string }; Returns: undefined };
      find_check: {
        Args: { any_ref: string };
        Returns: {
          kind: string;
          member: string;
          person: string;
          ref: string;
          report: string;
          state: string;
        }[];
      };
      find_intent: { Args: { member: string; payment: string }; Returns: string };
      find_payer: { Args: { member: string }; Returns: string };
      find_payout_account: { Args: { member: string }; Returns: string };
      find_phone: {
        Args: { member: string; phone: string };
        Returns: {
          key_id: string;
          public_key: string;
          used_count: number;
        }[];
      };
      find_workers: {
        Args: { max_results?: number; named?: string; near_zip: string; service?: string };
        Returns: {
          about: string;
          does: string[];
          instant_book: boolean;
          jobs_done: number;
          miles: number;
          name: string;
          pricing: string;
          rate_cents: number;
          reviews: number;
          stars: number;
          worker_id: string;
        }[];
      };
      finish_erasure: { Args: { erasure: number; problem?: string }; Returns: undefined };
      finish_message: {
        Args: { keep_body?: boolean; message_id: number; problem?: string };
        Returns: undefined;
      };
      finish_money: { Args: { op: string; outcome: Json }; Returns: undefined };
      finish_photo: { Args: { claim: string; photo: string; why?: string }; Returns: boolean };
      finish_receipts: { Args: { arrived: string[]; gone: string[] }; Returns: undefined };
      go_live: { Args: Record<PropertyKey, never>; Returns: undefined };
      head_out: { Args: { job: string }; Returns: undefined };
      invite_worker: { Args: { job: string; worker: string }; Returns: undefined };
      job_address: {
        Args: { job: string };
        Returns: {
          access_notes: string;
          city: string;
          line1: string;
          line2: string;
          shows_at: string;
          state: string;
          zip: string;
        }[];
      };
      job_brief: {
        Args: { job: string };
        Returns: {
          answers: Json;
          asap: boolean;
          category: string;
          city: string;
          created_at: string;
          customer_name: string;
          customer_reviews: number;
          customer_stars: number;
          details: string;
          earliest: string;
          first_come: boolean;
          hours: number;
          id: string;
          invited: boolean;
          latest: string;
          miles: number;
          my_offer: string;
          photos: number;
          price_cents: number;
          pricing: string;
          service_id: string;
          tier: number;
          time_zone: string;
          title: string;
        }[];
      };
      job_money: {
        Args: { job: string };
        Returns: {
          cents: number;
          commission_bps: number;
          kind: string;
          part_id: string;
          part_state: string;
          payment_id: string;
          pays: string;
          problem: string;
          refunded_cents: number;
          starts_at: string;
          title: string;
          unsent_cents: number;
          worker_cents: number;
          worker_state: string;
        }[];
      };
      job_reviews: {
        Args: { job: string };
        Returns: {
          body: string;
          mine: boolean;
          stars: number;
        }[];
      };
      keep_account: { Args: Record<PropertyKey, never>; Returns: undefined };
      keep_apple: { Args: { member: string; token: string }; Returns: undefined };
      leave_plan: { Args: { plan: string }; Returns: undefined };
      leave_review: { Args: { body: string; job: string; stars: number }; Returns: undefined };
      make_offer: {
        Args: {
          job: string;
          job_hours: number;
          message: string;
          minutes: number;
          new_id: string;
          price: number;
          stages?: Json;
          start: string;
        };
        Returns: undefined;
      };
      make_plan: {
        Args: {
          access_notes: string;
          address: string;
          answers: Json;
          backup: boolean;
          details: string;
          first_come: boolean;
          job_hours: number;
          kind: string;
          new_id: string;
          price: number;
          pricing: string;
          seen_total: number;
          service: string;
          terms: Json;
          worker: string;
        };
        Returns: string;
      };
      may_add_card: { Args: Record<PropertyKey, never>; Returns: undefined };
      may_check: { Args: Record<PropertyKey, never>; Returns: undefined };
      may_link_apple: { Args: Record<PropertyKey, never>; Returns: boolean };
      may_pay_for_check: { Args: Record<PropertyKey, never>; Returns: undefined };
      may_set_up_payouts: { Args: Record<PropertyKey, never>; Returns: undefined };
      may_start_check: { Args: { kind: string }; Returns: string };
      my_clients: {
        Args: Record<PropertyKey, never>;
        Returns: {
          customer_id: string;
          jobs: number;
          last_at: string;
          name: string;
          net_cents: number;
        }[];
      };
      my_data: { Args: Record<PropertyKey, never>; Returns: Json };
      my_invite: {
        Args: Record<PropertyKey, never>;
        Returns: {
          by_name: string;
          can_use: boolean;
          code: string;
          joined: number;
        }[];
      };
      my_live_services: {
        Args: Record<PropertyKey, never>;
        Returns: {
          live: boolean;
          service_id: string;
        }[];
      };
      my_months: {
        Args: Record<PropertyKey, never>;
        Returns: {
          jobs: number;
          month: string;
          net_cents: number;
          offers: number;
          won: number;
        }[];
      };
      my_open_check: { Args: { kind: string; member: string }; Returns: string };
      my_people: {
        Args: Record<PropertyKey, never>;
        Returns: {
          last_at: string;
          last_service: string;
          last_title: string;
          name: string;
          reviews: number;
          saved: boolean;
          stars: number;
          taking_work: boolean;
          worker_id: string;
        }[];
      };
      my_staff_roles: { Args: Record<PropertyKey, never>; Returns: string[] };
      my_worker_area: {
        Args: Record<PropertyKey, never>;
        Returns: {
          radius_miles: number;
          state: string;
          zip: string;
        }[];
      };
      names: {
        Args: { members: string[] };
        Returns: {
          name: string;
          reviews: number;
          stars: number;
          user_id: string;
        }[];
      };
      nearby_jobs: {
        Args: { max_results?: number };
        Returns: {
          answers: Json;
          asap: boolean;
          category: string;
          city: string;
          created_at: string;
          customer_name: string;
          customer_reviews: number;
          customer_stars: number;
          details: string;
          earliest: string;
          first_come: boolean;
          hours: number;
          id: string;
          invited: boolean;
          latest: string;
          miles: number;
          my_offer: string;
          photos: number;
          price_cents: number;
          pricing: string;
          service_id: string;
          tier: number;
          time_zone: string;
          title: string;
        }[];
      };
      new_challenge: { Args: Record<PropertyKey, never>; Returns: string };
      next_visits: {
        Args: { plan: string };
        Returns: {
          day: string;
          job_id: string;
          starts: string;
          state: string;
        }[];
      };
      not_offered_yet: { Args: { query: string }; Returns: string };
      note_bank_dispute: {
        Args: {
          amount: number;
          charge: string;
          cost: number;
          dispute: string;
          now_is: string;
          returned?: string;
          taken: string;
        };
        Returns: undefined;
      };
      note_check: { Args: { outcome: Json; ref: string }; Returns: undefined };
      note_door: { Args: { job: string; lat: number; lon: number }; Returns: undefined };
      note_intent: { Args: { facts: Json; intent: string }; Returns: undefined };
      note_payout: {
        Args: { account: string; amount: number; arrives: string; now_is: string; payout: string };
        Returns: undefined;
      };
      note_phone: {
        Args: {
          key?: string;
          member: string;
          phone: string;
          platform: string;
          proved: boolean;
          public_key?: string;
          used?: number;
        };
        Returns: undefined;
      };
      note_push: {
        Args: { gone?: boolean; message_id: number; ticket?: string };
        Returns: undefined;
      };
      note_refund_failed: { Args: { entry: string; refund: string }; Returns: undefined };
      note_weather: {
        Args: { grid: string; hours: Json; issued: string; problem?: string; zip: string };
        Returns: undefined;
      };
      open_times: {
        Args: { days?: number; from_day: string; minutes: number; worker: string };
        Returns: string[];
      };
      pause_plan: { Args: { plan: string }; Returns: undefined };
      payout_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bank_last4: string;
          hold_until: string;
          needs_more: boolean;
          owed_cents: number;
          ready: boolean;
          started: boolean;
          waiting_cents: number;
        }[];
      };
      post_job: {
        Args: {
          access_notes: string;
          address: string;
          answers: Json;
          details: string;
          earliest: string;
          first_come?: boolean;
          invite?: string[];
          job_hours: number;
          latest: string;
          new_id: string;
          price: number;
          pricing: string;
          service: string;
          soon?: boolean;
          title: string;
        };
        Returns: string;
      };
      read_notices: { Args: Record<PropertyKey, never>; Returns: undefined };
      read_thread: { Args: { job: string; worker: string }; Returns: undefined };
      reconcile: { Args: { for_day: string; rows: Json; sender_key: string }; Returns: number };
      refresh_payout_account: { Args: { account: Json }; Returns: undefined };
      refund_payment: { Args: { back: number; note: string; payment: string }; Returns: string };
      refuse_photo: { Args: { photo: string; why: string }; Returns: undefined };
      remove_card: { Args: { card: string }; Returns: undefined };
      remove_review: {
        Args: { about: string; job: string; note: string; rule: string };
        Returns: undefined;
      };
      report: {
        Args: {
          about: string;
          item?: string;
          job?: string;
          kind: string;
          member?: string;
          new_id: string;
          note: string;
        };
        Returns: undefined;
      };
      request_fix: { Args: { job: string; note: string }; Returns: undefined };
      restore_member: { Args: { member: string; note: string }; Returns: undefined };
      resume_plan: {
        Args: { open_up?: boolean; plan: string; seen_total: number };
        Returns: undefined;
      };
      retry_money: { Args: { op: string }; Returns: undefined };
      retry_payment: { Args: { payment: string }; Returns: undefined };
      retry_refund: { Args: { refund: string }; Returns: undefined };
      review_try: { Args: Record<PropertyKey, never>; Returns: boolean };
      save_card: { Args: { card: Json; member: string }; Returns: string };
      save_category: {
        Args: { category: string; enabled: boolean; name: string; place: number };
        Returns: undefined;
      };
      save_flag: {
        Args: { in_state: string; in_zip: string; name: string; on_now: boolean };
        Returns: undefined;
      };
      save_membership: {
        Args: { ends?: string; from_store?: string; member: string; will_renew?: boolean };
        Returns: undefined;
      };
      save_payer: { Args: { customer: string; member: string }; Returns: string };
      save_payout_account: { Args: { account: Json; member: string }; Returns: undefined };
      save_push_token: { Args: { platform: string; push_token: string }; Returns: undefined };
      save_rule: {
        Args: {
          in_state: string;
          name: string;
          of_trade: string;
          required: boolean;
          service: string;
          url: string;
        };
        Returns: number;
      };
      save_service: { Args: { fields: Json; service: string }; Returns: undefined };
      save_setting: { Args: { name: string; now_is: string }; Returns: undefined };
      save_staff: {
        Args: { member_email: string; on_team: boolean; role: string };
        Returns: undefined;
      };
      save_words: {
        Args: { about: string; for_jobs: boolean; old_id: number; pattern: string; says: string };
        Returns: undefined;
      };
      search_services: {
        Args: { max_results?: number; query: string };
        Returns: {
          category: string;
          id: string;
          name: string;
          score: number;
          tier: number;
        }[];
      };
      send_message: {
        Args: { body: string; job: string; new_id: string; worker: string };
        Returns: string;
      };
      share_job: { Args: { job: string }; Returns: string };
      share_spot: { Args: { job: string; lat: number; lon: number }; Returns: boolean };
      shared_trip: {
        Args: { link: string };
        Returns: {
          changed_at: string;
          city: string;
          ends_at: string;
          from_name: string;
          in_state: string;
          starts_at: string;
          state: string;
          time_zone: string;
          title: string;
          with_name: string;
        }[];
      };
      sharing: { Args: { job: string }; Returns: boolean };
      skip_visit: { Args: { day: string; plan: string }; Returns: undefined };
      staff_audit: { Args: { about?: string; older_than?: number }; Returns: Json };
      staff_catalog: { Args: { category?: string; query?: string }; Returns: Json };
      staff_checks: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_concerns: { Args: { closed?: boolean; max_results?: number }; Returns: Json };
      staff_find_members: { Args: { query: string }; Returns: Json };
      staff_home: { Args: { days?: number }; Returns: Json };
      staff_job: { Args: { job: string; reason: string }; Returns: Json };
      staff_jobs: { Args: { of_state?: string; query?: string }; Returns: Json };
      staff_licenses: { Args: { of_status?: string }; Returns: Json };
      staff_member: { Args: { member: string; reason: string }; Returns: Json };
      staff_money: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_rules: { Args: { in_state?: string }; Returns: Json };
      staff_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_team: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_words: { Args: Record<PropertyKey, never>; Returns: Json };
      start_check: {
        Args: { kind: string; member: string; person?: string; ref: string };
        Returns: string;
      };
      start_job: { Args: { job: string }; Returns: undefined };
      stop_sharing: { Args: { job: string }; Returns: undefined };
      stop_spot: { Args: { job: string }; Returns: undefined };
      submit_job: { Args: { job: string; note?: string; worked?: number }; Returns: undefined };
      submit_stage: { Args: { part: string }; Returns: undefined };
      suspend_member: { Args: { member: string; note: string }; Returns: undefined };
      take_back_extra: { Args: { extra: string }; Returns: undefined };
      take_challenge: { Args: { member: string }; Returns: string };
      take_down_job: { Args: { job: string; note: string }; Returns: undefined };
      take_down_words: { Args: { id: string; note: string; what: string }; Returns: undefined };
      take_job: { Args: { job: string; seen_price: number; start: string }; Returns: undefined };
      tip_job: { Args: { cents: number; job: string; new_id: string }; Returns: undefined };
      unskip_visit: { Args: { day: string; plan: string }; Returns: undefined };
      use_invite: { Args: { code: string }; Returns: string };
      watch_storms: { Args: { sender_key: string }; Returns: number };
      where_is: {
        Args: { job: string };
        Returns: {
          at: string;
          door_lat: number;
          door_lon: number;
          lat: number;
          lon: number;
          miles: number;
          minutes: number;
        }[];
      };
      withdraw_offer: { Args: { offer: string }; Returns: undefined };
      work_plans: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount: number;
          answers: Json;
          city: string;
          customer_id: string;
          customer_name: string;
          customer_reviews: number;
          customer_stars: number;
          details: string;
          every_weeks: number;
          finish_hours: number;
          first_day: string;
          from_time: string;
          hours: number;
          id: string;
          kind: string;
          last_day: string;
          miles: number;
          mine: boolean;
          minutes: number;
          monthly_limit: number;
          price_cents: number;
          pricing: string;
          service_id: string;
          state: string;
          time_zone: string;
          title: string;
          to_time: string;
          weather: string;
          weekdays: number[];
        }[];
      };
      worker_page: {
        Args: { near_zip?: string; worker: string };
        Returns: {
          about: string;
          accepting: boolean;
          background_checked: boolean;
          id_checked: boolean;
          jobs_done: number;
          miles: number;
          name: string;
          reviews: number;
          stars: number;
        }[];
      };
      zip_states: { Args: { zip: string }; Returns: string[] };
      zip_zone: { Args: { zip: string }; Returns: string };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
