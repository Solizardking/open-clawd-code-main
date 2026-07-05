/**
 * zk-router — Preset Engine
 * Adapted from Claude Code Router's preset system.
 *
 * Renders a preset (schema + template + configMappings) into a config object
 * using user-supplied values. Supports conditional fields and mappings.
 */

import type { Preset, SchemaField, UserInputValues } from "./types.js";

export type { Preset, SchemaField, UserInputValues } from "./types.js";

/**
 * Evaluate a `when` condition against the user's input values.
 */
function evaluateWhen(
  when: SchemaField["when"],
  values: UserInputValues,
): boolean {
  if (!when) return true;
  const fieldValue = values[when.field];

  switch (when.operator) {
    case "eq":
      return fieldValue === when.value;
    case "ne":
      return fieldValue !== when.value;
    case "exists":
      return fieldValue !== undefined && fieldValue !== null && fieldValue !== "";
    case "in":
      return Array.isArray(when.value) && when.value.includes(fieldValue);
    default:
      return true;
  }
}

/**
 * Get only the visible schema fields based on conditional logic.
 */
export function getVisibleFields(
  schema: SchemaField[],
  values: UserInputValues,
): SchemaField[] {
  return schema.filter((field) => evaluateWhen(field.when, values));
}

/**
 * Replace `{{variable}}` placeholders in a template string/value with actual values.
 */
function interpolate(
  value: unknown,
  values: UserInputValues,
): unknown {
  if (typeof value === "string") {
    return value.replace(/\{\{(\w+)\}\}/g, (_match, key) => {
      return String(values[key] ?? `{{${key}}}`);
    });
  }
  if (Array.isArray(value)) {
    return value.map((v) => interpolate(v, values));
  }
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      result[k] = interpolate(v, values);
    }
    return result;
  }
  return value;
}

/**
 * Render a preset into a config object.
 * 1. Interpolate template values with user inputs.
 * 2. Apply configMappings to set specific config paths.
 */
export function renderPreset(
  preset: Preset,
  values: UserInputValues,
): Record<string, unknown> {
  // Start with the interpolated template
  const config: Record<string, unknown> = preset.template
    ? (interpolate(preset.template, values) as Record<string, unknown>)
    : {};

  // Apply config mappings
  if (preset.configMappings) {
    for (const mapping of preset.configMappings) {
      if (mapping.when && !evaluateWhen(mapping.when as SchemaField["when"], values)) {
        continue;
      }
      setNestedValue(config, mapping.target, interpolate(mapping.value, values));
    }
  }

  return config;
}

/**
 * Set a nested value on an object using dot notation (e.g., "Providers[0].name").
 */
function setNestedValue(
  obj: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const keys = path.split(".");
  let current: unknown = obj;

  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const arrayMatch = key.match(/^(\w+)\[(\d+)\]$/);

    if (arrayMatch) {
      const [, arrayKey, indexStr] = arrayMatch;
      const index = parseInt(indexStr, 10);

      if (i === keys.length - 1) {
        if (current && typeof current === "object") {
          const arr = ((current as Record<string, unknown>)[arrayKey] as unknown[]) ?? [];
          arr[index] = value;
          (current as Record<string, unknown>)[arrayKey] = arr;
        }
      } else {
        const arr = ((current as Record<string, unknown>)[arrayKey] as unknown[]) ?? [];
        if (!arr[index]) arr[index] = {};
        (current as Record<string, unknown>)[arrayKey] = arr;
        current = arr[index];
      }
    } else {
      if (i === keys.length - 1) {
        if (current && typeof current === "object") {
          (current as Record<string, unknown>)[key] = value;
        }
      } else {
        if (!(current as Record<string, unknown>)[key]) {
          (current as Record<string, unknown>)[key] = {};
        }
        current = (current as Record<string, unknown>)[key];
      }
    }
  }
}

/**
 * Get default values for the preset's schema fields.
 */
export function getDefaultValues(preset: Preset): UserInputValues {
  const values: UserInputValues = {};
  for (const field of preset.schema) {
    if (field.defaultValue !== undefined) {
      values[field.id] = field.defaultValue;
    }
  }
  return values;
}