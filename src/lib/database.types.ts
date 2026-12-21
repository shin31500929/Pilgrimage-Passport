// Supabase のテーブル型。スキーマを変えたら `npx supabase gen types typescript` で再生成できます。

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type ShrineKind = "shrine" | "temple" | "other";
export type ShrineSource = "user" | "dataset";
/** exact=正確な位置, block=番地（街区）, town=町丁目・大字, city=市区町村 */
export type LocationPrecision = "exact" | "block" | "town" | "city";

/** 地図に表示する寺社。total は条件に合う全件数（shrines は上限までの件数） */
export type MapShrines = {
  total: number;
  shrines: {
    id: string;
    name: string;
    kind: ShrineKind;
    latitude: number;
    longitude: number;
    location_precision: LocationPrecision | null;
    visited: boolean;
    has_goshuin: boolean;
    from_osm: boolean;
  }[];
};

export type Database = {
  public: {
    Tables: {
      shrines: {
        Row: {
          id: string;
          /** null なら寺社マスタ（全員共通）。値があればそのユーザーが自分で登録した寺社 */
          user_id: string | null;
          source: ShrineSource;
          name: string;
          name_kana: string | null;
          kind: ShrineKind;
          prefecture: string | null;
          city: string | null;
          address: string | null;
          latitude: number | null;
          longitude: number | null;
          location_precision: LocationPrecision | null;
          website: string | null;
          denomination: string | null;
          wikipedia: string | null;
          wikidata: string | null;
          corporate_number: string | null;
          osm_ref: string | null;
          /** 検索用に名称・ふりがな・所在地をまとめた文字列（自動生成） */
          search_text: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          source?: ShrineSource;
          name: string;
          name_kana?: string | null;
          kind?: ShrineKind;
          prefecture?: string | null;
          city?: string | null;
          address?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          location_precision?: LocationPrecision | null;
          website?: string | null;
          denomination?: string | null;
          wikipedia?: string | null;
          wikidata?: string | null;
          corporate_number?: string | null;
          osm_ref?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["shrines"]["Insert"]>;
        Relationships: [];
      };
      shrine_notes: {
        Row: {
          user_id: string;
          shrine_id: string;
          notes: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id?: string;
          shrine_id: string;
          notes: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["shrine_notes"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "shrine_notes_shrine_id_fkey";
            columns: ["shrine_id"];
            isOneToOne: false;
            referencedRelation: "shrines";
            referencedColumns: ["id"];
          },
        ];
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
          /** 切り抜く前の写真。null なら image_path が写真そのもの */
          original_path: string | null;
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
          /** 切り抜く前の写真。null なら image_path が写真そのもの */
          original_path?: string | null;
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
    Functions: {
      search_shrines: {
        Args: { terms: string[]; pref?: string | null; max_rows?: number };
        Returns: {
          id: string;
          name: string;
          kind: ShrineKind;
          prefecture: string | null;
          address: string | null;
          visit_count: number;
          last_visited_on: string | null;
        }[];
      };
      map_shrines: {
        Args: {
          south: number;
          west: number;
          north: number;
          east: number;
          kinds?: ShrineKind[] | null;
          pref?: string | null;
          /** null=すべて, true=参拝済み・御朱印あり, false=未参拝 */
          recorded?: boolean | null;
          max_rows?: number;
        };
        Returns: MapShrines;
      };
    };
    Enums: {
      shrine_kind: ShrineKind;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

export type Shrine = Database["public"]["Tables"]["shrines"]["Row"];
export type ShrineNote = Database["public"]["Tables"]["shrine_notes"]["Row"];
export type Visit = Database["public"]["Tables"]["visits"]["Row"];
export type Goshuin = Database["public"]["Tables"]["goshuin"]["Row"];
