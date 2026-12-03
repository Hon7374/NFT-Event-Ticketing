type SearchText = { name: string; description: string; location: string };

export const eventSearchIndexVersion = 1;
export const eventSearchIndexName = 'event_search_grams_v1';

export function searchText(event: SearchText) {
  return `${event.name} ${event.description} ${event.location}`.toLocaleLowerCase('vi');
}

export function searchGrams(text: string) {
  // Array.from preserves Unicode code points, including characters outside the BMP.
  const chars = Array.from(text);
  const grams = new Set<string>();
  for (let i = 0; i + 2 < chars.length; i++) grams.add(chars.slice(i, i + 3).join(''));
  return [...grams];
}

export function eventSearchFields(event: SearchText) {
  return { searchIndexVersion: eventSearchIndexVersion, searchGrams: searchGrams(searchText(event)) };
}

export function candidateGrams(term: string) {
  const grams = searchGrams(term);
  // A bounded intersection narrows the Mongo query. The caller checks exact substring membership.
  return grams.length <= 3 ? grams : [grams[0]!, grams[Math.floor(grams.length / 2)]!, grams.at(-1)!];
}
