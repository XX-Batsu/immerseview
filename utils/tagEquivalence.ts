import { Tag, TagEquivalenceGroup, GlobalTagsData } from '../types';

/**
 * Conflict-detection result.
 */
export interface TagConflict {
  /** Tags about to be applied. */
  pendingTag: Tag;
  /** Conflicting existing tag. */
  existingTag: Tag;
  /** List of conflicting attributes. */
  conflictingFields: string[];
}

/**
 * Check whether a tag conflicts with global tags.
 * Compares label, hira, kata, romaji, and the same fields on every equivalent tag.
 * @param tag - tag to check
 * @param tagsData - global tag data
 * @returns conflict info, or null if there is no conflict
 */
export function checkTagConflict(
  tag: Tag,
  tagsData: GlobalTagsData | null
): TagConflict | null {
  if (!tagsData || !tagsData.equivalenceGroups) {
    return null;
  }

  // collect every non-empty field value to check
  const tagFields = new Set<string>();
  if (tag.label) tagFields.add(tag.label.toLowerCase().trim());
  if (tag.hira) tagFields.add(tag.hira.toLowerCase().trim());
  if (tag.kata) tagFields.add(tag.kata.toLowerCase().trim());
  if (tag.romaji) tagFields.add(tag.romaji.toLowerCase().trim());

  if (tagFields.size === 0) {
    return null;
  }

  // iterate every equivalent-tag group
  for (const group of tagsData.equivalenceGroups) {
    // check every tag in the equivalence group
    for (const existingTag of group.tagGroup) {
      const conflictingFields: string[] = [];

      // check each field
      if (tag.label && existingTag.label && 
          tag.label.toLowerCase().trim() === existingTag.label.toLowerCase().trim()) {
        conflictingFields.push('label');
      }
      if (tag.hira && existingTag.hira && 
          tag.hira.toLowerCase().trim() === existingTag.hira.toLowerCase().trim()) {
        conflictingFields.push('hira');
      }
      if (tag.kata && existingTag.kata && 
          tag.kata.toLowerCase().trim() === existingTag.kata.toLowerCase().trim()) {
        conflictingFields.push('kata');
      }
      if (tag.romaji && existingTag.romaji && 
          tag.romaji.toLowerCase().trim() === existingTag.romaji.toLowerCase().trim()) {
        conflictingFields.push('romaji');
      }

      // if there's a conflict, return the conflict info
      if (conflictingFields.length > 0) {
        return {
          pendingTag: tag,
          existingTag: group.idendifyTag, // return the canonical tag
          conflictingFields,
        };
      }
    }
  }

  return null;
}

/**
 * Helper: convert a string into a Tag.
 * @param label - tag label
 * @returns Tag object
 */
export function stringToTag(label: string): Tag {
  return { label: label.trim() };
}

/**
 * Helper: convert a Tag to string (returns the label).
 * @param tag - Tag object
 * @returns label string
 */
export function tagToString(tag: Tag | string): string {
  return typeof tag === 'string' ? tag : tag.label;
}

/**
 * Helper: compare two Tags for equality (by label).
 * @param tag1 - first tag
 * @param tag2 - second tag
 * @returns whether they are equal
 */
export function tagsEqual(tag1: Tag | string, tag2: Tag | string): boolean {
  const label1 = typeof tag1 === 'string' ? tag1 : tag1.label;
  const label2 = typeof tag2 === 'string' ? tag2 : tag2.label;
  return label1 === label2;
}

/**
 * Helper: check whether a Tag array contains a given Tag (compared by label).
 * @param tagArray - Tag array
 * @param tag - Tag to look for
 * @returns whether it is present
 */
export function tagArrayIncludes(tagArray: Tag[], tag: Tag | string): boolean {
  const searchLabel = typeof tag === 'string' ? tag : tag.label;
  return tagArray.some(t => t.label === searchLabel);
}

/**
 * Helper: check whether a Tag matches a search query (against label, hira, kata, romaji).
 * @param tag - Tag to check
 * @param query - search query
 * @returns whether it matches
 */
export function tagMatchesQuery(tag: Tag, query: string): boolean {
  if (!query.trim()) return true;
  const queryLower = query.toLowerCase();
  
  const searchFields = [
    tag.label,
    tag.hira,
    tag.kata,
    tag.romaji,
  ].filter((field): field is string => !!field);
  
  return searchFields.some(field => field.toLowerCase().includes(queryLower));
}

/**
 * Get a tag's primary display tag.
 * @param tag - tag to look up (string or Tag)
 * @param groups - equivalence-group list
 * @returns primary display tag; if not found, returns the input converted to a Tag
 */
export function getRepresentativeTag(
  tag: string | Tag,
  groups: TagEquivalenceGroup[]
): Tag {
  const searchTag = typeof tag === 'string' ? stringToTag(tag) : tag;
  
  for (const group of groups) {
    if (tagArrayIncludes(group.tagGroup, searchTag)) {
      return group.idendifyTag;
    }
  }
  return searchTag; // if no equivalence group is found, return the original tag
}

/**
 * Get all equivalent tags for a tag (including itself).
 * @param tag - tag to look up (string or Tag)
 * @param groups - equivalence-group list
 * @returns array of all equivalent tags
 */
export function getAllEquivalents(
  tag: string | Tag,
  groups: TagEquivalenceGroup[]
): Tag[] {
  const searchTag = typeof tag === 'string' ? stringToTag(tag) : tag;
  
  for (const group of groups) {
    if (tagArrayIncludes(group.tagGroup, searchTag)) {
      return [...group.tagGroup];
    }
  }
  return [searchTag]; // if no equivalence group is found, return an array containing just this tag
}

/**
 * Fuzzy search across all equivalent tags; returns primary display tags.
 * @param query - search query string
 * @param groups - equivalence-group list
 * @returns array of matching primary display tags
 */
export function findMatchingRepresentatives(
  query: string,
  groups: TagEquivalenceGroup[]
): Tag[] {
  const matchedRepresentatives = new Map<string, Tag>();

  for (const group of groups) {
    // check whether any equivalent tag matches the query
    const hasMatch = group.tagGroup.some(tag => tagMatchesQuery(tag, query));
    if (hasMatch) {
      // dedupe by label
      matchedRepresentatives.set(group.idendifyTag.label, group.idendifyTag);
    }
  }

  return Array.from(matchedRepresentatives.values());
}

/**
 * Expand a tag list to include all equivalent tags.
 * @param tags - original tag list
 * @param groups - equivalence-group list
 * @returns expanded tag list
 */
export function expandTagsWithEquivalents(
  tags: Tag[],
  groups: TagEquivalenceGroup[]
): Tag[] {
  const expanded = new Map<string, Tag>();

  for (const tag of tags) {
    const equivalents = getAllEquivalents(tag, groups);
    equivalents.forEach((eq) => {
      expanded.set(eq.label, eq);
    });
  }

  return Array.from(expanded.values());
}

/**
 * Validate an equivalence group.
 * @param group - group to validate
 * @returns whether it is valid
 */
export function validateEquivalenceGroup(
  group: TagEquivalenceGroup
): boolean {
  if (!group.idendifyTag || !group.idendifyTag.label || !Array.isArray(group.tagGroup)) {
    return false;
  }
  if (group.tagGroup.length === 0) {
    return false;
  }
  // the primary display tag must be in the equivalent-tag list
  if (!tagArrayIncludes(group.tagGroup, group.idendifyTag)) {
    return false;
  }
  // every tag must have a non-empty label
  if (group.tagGroup.some((tag) => !tag || !tag.label || tag.label.trim() === '')) {
    return false;
  }
  return true;
}

/**
 * Parse an equivalent-tag input string.
 * Supported formats:
 * - pkmTAG=寶可夢TAG=pocketmonTAG (equals-separated)
 * - pkmTAG,寶可夢TAG,pocketmonTAG (comma-separated)
 * - *pkmTAG=寶可夢TAG=pocketmonTAG (* marks the primary display tag)
 * @param input - input string
 * @returns the parsed equivalence group, or null if parsing failed
 */
export function parseEquivalenceInput(input: string): {
  idendifyTag: Tag;
  tagGroup: Tag[];
} | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }

  // check whether a * marker designates the primary display tag
  let idendifyTagIndex = 0;
  let cleanInput = trimmed;

  if (trimmed.startsWith('*')) {
    cleanInput = trimmed.substring(1).trim();
    // take the first tag after the first delimiter as the primary display tag
    const firstSeparator = cleanInput.match(/[=,]/);
    if (firstSeparator) {
      idendifyTagIndex = 0;
    }
  }

  // split tags (supports = and ,)
  const tagLabels = cleanInput
    .split(/[=,]/)
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);

  if (tagLabels.length === 0) {
    return null;
  }

  // if a * marker is present, the first tag is the primary display tag
  if (trimmed.startsWith('*')) {
    idendifyTagIndex = 0;
  }

  // ensure idendifyTagIndex is valid
  if (idendifyTagIndex < 0 || idendifyTagIndex >= tagLabels.length) {
    idendifyTagIndex = 0;
  }

  const idendifyTagLabel = tagLabels[idendifyTagIndex];
  const uniqueLabels = Array.from(new Set(tagLabels)); // dedupe

  return {
    idendifyTag: stringToTag(idendifyTagLabel),
    tagGroup: uniqueLabels.map(label => stringToTag(label)),
  };
}

/**
 * Migrate from the legacy format (string[]) to the new format (GlobalTagsData).
 * @param oldTags - tag array in the legacy format
 * @returns data in the new format
 */
export function migrateToNewFormat(oldTags: string[]): GlobalTagsData {
  // each tag forms its own group, acting as its own primary display tag
  const equivalenceGroups: TagEquivalenceGroup[] = oldTags.map((tagLabel) => {
    const tag = stringToTag(tagLabel);
    return {
      idendifyTag: tag,
      tagGroup: [tag],
    };
  });

  const tagToGroupMap: Record<string, Tag> = {};
  oldTags.forEach((tagLabel) => {
    const tag = stringToTag(tagLabel);
    tagToGroupMap[tagLabel] = tag;
  });

  return {
    version: 2,
    tags: oldTags.map(label => stringToTag(label)),
    equivalenceGroups,
    tagToGroupMap,
  };
}

/**
 * Extract the list of primary display tags from the new format (for backward compatibility).
 * @param data - data in the new format
 * @returns primary-display-tag list (array of labels)
 */
export function getRepresentativeTags(data: GlobalTagsData): string[] {
  return data.equivalenceGroups.map((group) => group.idendifyTag.label);
}

/**
 * Build a tag -> primary-display-tag map.
 * @param groups - equivalence-group list
 * @returns map object (keyed by label)
 */
export function buildTagToGroupMap(
  groups: TagEquivalenceGroup[]
): Record<string, Tag> {
  const map: Record<string, Tag> = {};
  for (const group of groups) {
    for (const tag of group.tagGroup) {
      map[tag.label] = group.idendifyTag;
    }
  }
  return map;
}

/**
 * Update equivalence groups and rebuild the data structure.
 * @param data - existing data
 * @param updatedGroups - updated equivalence-group list
 * @returns the updated data
 */
export function updateEquivalenceGroups(
  data: GlobalTagsData,
  updatedGroups: TagEquivalenceGroup[]
): GlobalTagsData {
  // collect every tag (flattened)
  const allTags = new Map<string, Tag>();
  updatedGroups.forEach((group) => {
    group.tagGroup.forEach((tag) => {
      allTags.set(tag.label, tag);
    });
  });

  // build the map
  const tagToGroupMap = buildTagToGroupMap(updatedGroups);

  return {
    version: 2,
    tags: Array.from(allTags.values()).sort((a, b) => a.label.localeCompare(b.label)),
    equivalenceGroups: updatedGroups,
    tagToGroupMap,
  };
}
