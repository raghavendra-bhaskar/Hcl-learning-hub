export const DEFAULT_QUEST_VIDEO_URL = 'https://drive.google.com/file/d/10z3oG3SImwqMedaqB2M9VzppYF9CHPxB/view?usp=drive_link';
export const DEFAULT_QUEST_VIDEO_LABEL = 'Course video (replace in Quest Editor)';

type QuestResource = { type: string; label: string; url: string; order: number };
type QuestResourceInput = Omit<QuestResource, 'url'> & { url?: string };

export function withDefaultQuestVideo(resources: QuestResourceInput[]): QuestResource[] {
  const isLegacySearch = (resource: QuestResourceInput) => /youtube\.com\/results\?search_query=/i.test(resource.url || '');
  const firstSearchIndex = resources.findIndex(isLegacySearch);
  if (firstSearchIndex < 0 && resources.length) return resources.map(resource => ({ ...resource, url: resource.url || '' }));

  const result = resources.filter(resource => !isLegacySearch(resource))
    .map(resource => ({ ...resource, url: resource.url || '' }));
  result.splice(firstSearchIndex < 0 ? 0 : firstSearchIndex, 0, {
    type: 'video',
    label: DEFAULT_QUEST_VIDEO_LABEL,
    url: DEFAULT_QUEST_VIDEO_URL,
    order: 0,
  });
  return result.map((resource, order) => ({ ...resource, order }));
}
