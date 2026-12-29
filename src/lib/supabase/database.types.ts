export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '17.2';
  };
  public: {
    Tables: {
      ai_scan_usage: {
        Row: {
          created_at: string;
          detected_count: number;
          id: string;
          model: string;
          photo_count: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          detected_count?: number;
          id?: string;
          model: string;
          photo_count: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          detected_count?: number;
          id?: string;
          model?: string;
          photo_count?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_scan_usage_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      ingredient_aliases: {
        Row: {
          alias_name: string;
          created_at: string;
          id: string;
          ingredient_id: string;
          normalized_alias: string;
          user_id: string | null;
        };
        Insert: {
          alias_name: string;
          created_at?: string;
          id?: string;
          ingredient_id: string;
          normalized_alias: string;
          user_id?: string | null;
        };
        Update: {
          alias_name?: string;
          created_at?: string;
          id?: string;
          ingredient_id?: string;
          normalized_alias?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ingredient_aliases_ingredient_id_fkey';
            columns: ['ingredient_id'];
            isOneToOne: false;
            referencedRelation: 'ingredients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ingredient_aliases_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      ingredients: {
        Row: {
          category: string;
          created_at: string;
          default_unit: string | null;
          id: string;
          name: string;
          normalized_name: string;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          category?: string;
          created_at?: string;
          default_unit?: string | null;
          id?: string;
          name: string;
          normalized_name: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          category?: string;
          created_at?: string;
          default_unit?: string | null;
          id?: string;
          name?: string;
          normalized_name?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ingredients_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      meal_plan_entries: {
        Row: {
          created_at: string;
          id: string;
          meal_date: string;
          meal_plan_id: string;
          meal_type: string;
          recipe_id: string;
          servings: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          meal_date: string;
          meal_plan_id: string;
          meal_type: string;
          recipe_id: string;
          servings: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          meal_date?: string;
          meal_plan_id?: string;
          meal_type?: string;
          recipe_id?: string;
          servings?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'meal_plan_entries_meal_plan_id_fkey';
            columns: ['meal_plan_id'];
            isOneToOne: false;
            referencedRelation: 'meal_plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_plan_entries_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      meal_plans: {
        Row: {
          created_at: string;
          end_date: string;
          id: string;
          name: string;
          start_date: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          end_date: string;
          id?: string;
          name: string;
          start_date: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          end_date?: string;
          id?: string;
          name?: string;
          start_date?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'meal_plans_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      pantry_items: {
        Row: {
          created_at: string;
          expiration_date: string | null;
          id: string;
          ingredient_id: string;
          quantity: number | null;
          quantity_state: string;
          unit: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          expiration_date?: string | null;
          id?: string;
          ingredient_id: string;
          quantity?: number | null;
          quantity_state?: string;
          unit?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          expiration_date?: string | null;
          id?: string;
          ingredient_id?: string;
          quantity?: number | null;
          quantity_state?: string;
          unit?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'pantry_items_ingredient_id_fkey';
            columns: ['ingredient_id'];
            isOneToOne: false;
            referencedRelation: 'ingredients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'pantry_items_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          preferences: NonNullable<Json>;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          preferences?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          preferences?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      recipe_ingredients: {
        Row: {
          created_at: string;
          id: string;
          ingredient_id: string;
          is_optional: boolean;
          quantity: number | null;
          recipe_id: string;
          unit: string | null;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          ingredient_id: string;
          is_optional?: boolean;
          quantity?: number | null;
          recipe_id: string;
          unit?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          ingredient_id?: string;
          is_optional?: boolean;
          quantity?: number | null;
          recipe_id?: string;
          unit?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipe_ingredients_ingredient_id_fkey';
            columns: ['ingredient_id'];
            isOneToOne: false;
            referencedRelation: 'ingredients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'recipe_ingredients_recipe_id_fkey';
            columns: ['recipe_id'];
            isOneToOne: false;
            referencedRelation: 'recipes';
            referencedColumns: ['id'];
          },
        ];
      };
      recipes: {
        Row: {
          cooking_time: number | null;
          created_at: string;
          deleted_at: string | null;
          description: string | null;
          difficulty: string | null;
          id: string;
          image_url: string | null;
          instructions: NonNullable<Json>;
          is_draft: boolean;
          preparation_time: number | null;
          servings: number | null;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          cooking_time?: number | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string | null;
          difficulty?: string | null;
          id?: string;
          image_url?: string | null;
          instructions?: NonNullable<Json>;
          is_draft?: boolean;
          preparation_time?: number | null;
          servings?: number | null;
          title: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cooking_time?: number | null;
          created_at?: string;
          deleted_at?: string | null;
          description?: string | null;
          difficulty?: string | null;
          id?: string;
          image_url?: string | null;
          instructions?: NonNullable<Json>;
          is_draft?: boolean;
          preparation_time?: number | null;
          servings?: number | null;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'recipes_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      shopping_list_items: {
        Row: {
          created_at: string;
          custom_label: string | null;
          id: string;
          ingredient_id: string | null;
          is_purchased: boolean;
          quantity: number | null;
          unit: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          custom_label?: string | null;
          id?: string;
          ingredient_id?: string | null;
          is_purchased?: boolean;
          quantity?: number | null;
          unit?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          custom_label?: string | null;
          id?: string;
          ingredient_id?: string | null;
          is_purchased?: boolean;
          quantity?: number | null;
          unit?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shopping_list_items_ingredient_id_fkey';
            columns: ['ingredient_id'];
            isOneToOne: false;
            referencedRelation: 'ingredients';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
