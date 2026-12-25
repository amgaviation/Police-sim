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
          user_id?: string;
          zip?: string;
        };
        Relationships: [];
      };
      worker_services: {
        Row: {
          instant_book: boolean;
          pricing: string;
          qualified_until: string | null;
          rate_cents: number | null;
          service_id: string;
          worker_id: string;
        };
        ComputedFields: never;
        Insert: {
          instant_book?: boolean;
          pricing: string;
          qualified_until?: string | null;
          rate_cents?: number | null;
          service_id: string;
          worker_id?: string;
        };
        Update: {
          instant_book?: boolean;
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
      allow_contact_change: { Args: Record<PropertyKey, never>; Returns: undefined };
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
      finish_message: {
        Args: { keep_body?: boolean; message_id: number; problem?: string };
        Returns: undefined;
      };
      go_live: { Args: Record<PropertyKey, never>; Returns: undefined };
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
