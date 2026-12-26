import type { Tag } from './api';

const menuOrder = ['favorite', 'watching', 'owned', 'recommended', 'error', 'dislike'];
const ranks = new Map(menuOrder.map((name, index) => [name, index]));

export function navigationTags(tags: readonly Tag[]) {
  // Keep custom tags in their configured order after the default links.
  const rank = (tag: Tag) => ranks.get(tag.name) ?? menuOrder.length;
  return [...tags].sort((a, b) => rank(a) - rank(b));
}
