// Supabase のテーブル型。スキーマを変えたら `npx supabase gen types typescript` で再生成できます。

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ShrineKind = "shrine" | "temple" | "other";

export type Database = {
  public: {
    Tables: {
      shrines: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          kind: ShrineKind;
          prefecture: string | null;
          address: string | null;
          latitude: number | null;
          longitude: number | null;
          website: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          name: string;
          kind?: ShrineKind;
          prefecture?: string | null;
          address?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          website?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["shrines"]["Insert"]>;
        Relationships: [];
      };
      visits: {
        Row: {
          id: string;
          user_id: string;
          shrine_id: string;
          visited_on: string;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          shrine_id: string;
          visited_on: string;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["visits"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "visits_shrine_id_fkey";
            columns: ["shrine_id"];
            isOneToOne: false;
            referencedRelation: "shrines";
            referencedColumns: ["id"];
          },
        ];
      };
      goshuin: {
        Row: {
          id: string;
          user_id: string;
          shrine_id: string;
          visit_id: string | null;
          received_on: string | null;
          notes: string | null;
          image_path: string;
          thumbnail_path: string;
          image_width: number | null;
          image_height: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          shrine_id: string;
          visit_id?: string | null;
          received_on?: string | null;
          notes?: string | null;
          image_path: string;
          thumbnail_path: string;
          image_width?: number | null;
          image_height?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["goshuin"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "goshuin_shrine_id_fkey";
            columns: ["shrine_id"];
            isOneToOne: false;
            referencedRelation: "shrines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goshuin_visit_id_fkey";
            columns: ["visit_id"];
            isOneToOne: false;
            referencedRelation: "visits";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: {
      shrine_kind: ShrineKind;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Shrine = Database["public"]["Tables"]["shrines"]["Row"];
export type Visit = Database["public"]["Tables"]["visits"]["Row"];
export type Goshuin = Database["public"]["Tables"]["goshuin"]["Row"];
