/**
 * zk-router — Preset Types
 * Adapted from Claude Code Router's preset system.
 *
 * Presets are interactive config generators. Users fill schema fields
 * and the preset renders a template + configMappings into a config object.
 */

export type InputType = "password" | "input" | "select" | "multiselect" | "confirm" | "number";

export interface InputOption {
  label: string;
  value: string;
  description?: string;
}

export interface SchemaField {
  id: string;
  type: InputType;
  label: string;
  prompt?: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  options?: {
    type: "static";
    options: InputOption[];
  };
  when?: {
    field: string;
    operator: "eq" | "ne" | "exists" | "in";
    value?: unknown;
  };
}

export interface ConfigMapping {
  target: string;
  value: unknown;
  when?: {
    field: string;
    operator: "eq" | "ne" | "exists";
    value?: unknown;
  };
}

export interface PresetManifest {
  name: string;
  version: string;
  description?: string;
  author?: string;
  keywords?: string[];
}

export interface Preset {
  metadata: PresetManifest;
  schema: SchemaField[];
  template?: Record<string, unknown>;
  configMappings?: ConfigMapping[];
}

export interface UserInputValues {
  [inputId: string]: unknown;
}