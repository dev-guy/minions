import type { SkillDefinition } from "./skills";

// Whether a skill can start in a folder: one that needs Git doesn't in a folder
// without .git. A PR or a reserved ticket needs a repository too.
export const skillFitsFolder = (
  skill: Pick<SkillDefinition, "requires">,
  hasGit: boolean,
) => hasGit || skill.requires.length === 0;
