export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      accounts: {
        Row: {
          adult_attested_at: string | null;
          created_at: string;
          status: string;
          terms_accepted_at: string | null;
          terms_version: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          adult_attested_at?: string | null;
          created_at?: string;
          status?: string;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          user_id: string;
        };
        Update: {
          adult_attested_at?: string | null;
          created_at?: string;
          status?: string;
          terms_accepted_at?: string | null;
          terms_version?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      addresses: {
        Row: {
          city: string;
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
      categories: {
        Row: {
          enabled: boolean;
          id: string;
          name: string;
          position: number;
        };
        ComputedFields: never;
        Insert: {
          enabled?: boolean;
          id: string;
          name: string;
          position: number;
        };
        Update: {
          enabled?: boolean;
          id?: string;
          name?: string;
          position?: number;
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
          job_id: string;
          line1: string;
          line2: string | null;
        };
        ComputedFields: never;
        Insert: {
          access_notes?: string | null;
          job_id: string;
          line1: string;
          line2?: string | null;
        };
        Update: {
          access_notes?: string | null;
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
      job_photos: {
        Row: {
          added_at: string;
          added_by: string;
          id: string;
          job_id: string;
          kind: string;
          ready: boolean;
        };
        ComputedFields: never;
        Insert: {
          added_at?: string;
          added_by: string;
          id: string;
          job_id: string;
          kind: string;
          ready?: boolean;
        };
        Update: {
          added_at?: string;
          added_by?: string;
          id?: string;
          job_id?: string;
          kind?: string;
          ready?: boolean;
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
          asked_cents: number | null;
          asked_hours: number | null;
          booked_at: string | null;
          booked_by: string | null;
          city: string;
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
          asked_cents?: number | null;
          asked_hours?: number | null;
          booked_at?: string | null;
          booked_by?: string | null;
          city: string;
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
          asked_cents?: number | null;
          asked_hours?: number | null;
          booked_at?: string | null;
          booked_by?: string | null;
          city?: string;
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
      messages: {
        Row: {
          body: string;
          id: string;
          job_id: string;
          sender_id: string;
          sent_at: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          id: string;
          job_id: string;
          sender_id: string;
          sent_at?: string;
          worker_id: string;
        };
        Update: {
          body?: string;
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
      offers: {
        Row: {
          hours: number | null;
          id: string;
          job_id: string;
          message: string;
          minutes: number;
          price_cents: number;
          sent_at: string;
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
      reviews: {
        Row: {
          author_id: string;
          body: string;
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
          provider_ref: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          expires_at?: string | null;
          kind: string;
          provider_ref?: string | null;
          status: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          expires_at?: string | null;
          kind?: string;
          provider_ref?: string | null;
          status?: string;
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
          expires_on: string;
          id: string;
          number: string;
          state: string;
          status: string;
          trade: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          expires_on: string;
          id?: string;
          number: string;
          state: string;
          status?: string;
          trade: string;
          worker_id?: string;
        };
        Update: {
          expires_on?: string;
          id?: string;
          number?: string;
          state?: string;
          status?: string;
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
      add_photo: { Args: { job: string; kind: string; new_id: string }; Returns: undefined };
      allow_contact_change: { Args: Record<PropertyKey, never>; Returns: undefined };
      approve_job: { Args: { job: string }; Returns: undefined };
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
      claim_messages: {
        Args: { sender_key: string };
        Returns: {
          body: string;
          channel: string;
          id: number;
          recipient: string;
          subject: string;
        }[];
      };
      confirm_adult: { Args: Record<PropertyKey, never>; Returns: undefined };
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
      decline_offer: { Args: { offer: string }; Returns: undefined };
      dispute_job: { Args: { job: string; note: string }; Returns: undefined };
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
      finish_message: {
        Args: { keep_body?: boolean; message_id: number; problem?: string };
        Returns: undefined;
      };
      finish_photo: { Args: { photo: string }; Returns: undefined };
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
      job_reviews: {
        Args: { job: string };
        Returns: {
          body: string;
          mine: boolean;
          stars: number;
        }[];
      };
      leave_review: { Args: { body: string; job: string; stars: number }; Returns: undefined };
      make_offer: {
        Args: {
          job: string;
          job_hours: number;
          message: string;
          minutes: number;
          new_id: string;
          price: number;
          start: string;
        };
        Returns: undefined;
      };
      my_live_services: {
        Args: Record<PropertyKey, never>;
        Returns: {
          live: boolean;
          service_id: string;
        }[];
      };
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
      not_offered_yet: { Args: { query: string }; Returns: string };
      open_times: {
        Args: { days?: number; from_day: string; minutes: number; worker: string };
        Returns: string[];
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
          title: string;
        };
        Returns: string;
      };
      read_thread: { Args: { job: string; worker: string }; Returns: undefined };
      request_fix: { Args: { job: string; note: string }; Returns: undefined };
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
        Returns: undefined;
      };
      start_job: { Args: { job: string }; Returns: undefined };
      submit_job: { Args: { job: string; note?: string }; Returns: undefined };
      take_job: { Args: { job: string; seen_price: number; start: string }; Returns: undefined };
      withdraw_offer: { Args: { offer: string }; Returns: undefined };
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
