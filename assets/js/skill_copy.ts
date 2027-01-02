import type { SkillDefinition } from "./skills";

// The server's limits on a skill's name and key.
const NAME_LENGTH = 80;
const KEY_LENGTH = 40;

// A key from a skill's name: lowercase snake_case that starts with a letter and
// fits the server's key pattern.
export const keyFromName = (name: string, length = KEY_LENGTH) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .slice(0, length)
    .replace(/_+$/, "");

// What to save for a duplicate of a skill. Names may repeat but keys may not, so
// a key that's taken gets a number. The copy starts disabled, so it stays out of
// the New session menu until it's ready.
export function skillCopy(
  { id: _, ...skill }: SkillDefinition,
  takenKeys: string[],
) {
  const label = `Copy of ${skill.label}`.slice(0, NAME_LENGTH).trim();
  let key = keyFromName(label);
  for (let number = 2; takenKeys.includes(key); number++) {
    const suffix = `_${number}`;
    key = keyFromName(label, KEY_LENGTH - suffix.length) + suffix;
  }
  return { ...skill, label, key, enabled: false };
}
