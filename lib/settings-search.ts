export type SearchableSetting = { label: string; title?: string; description: string; keywords?: string };

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Settings that match every word typed, in any order. Matches in the name come before matches in the description or keywords. */
export function searchSettings<T extends SearchableSetting>(items: T[], query: string): T[] {
  const words = plain(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const starts = (text: string, word: string) => ` ${text}`.includes(` ${word}`);
  return items
    .map((item) => {
      const name = plain(`${item.title || ""} ${item.label}`);
      const all = `${name} ${plain(`${item.description} ${item.keywords || ""}`)}`;
      return { item, hit: words.every((w) => starts(all, w)), rank: words.filter((w) => starts(name, w)).length };
    })
    .filter(({ hit }) => hit)
    .sort((a, b) => b.rank - a.rank)
    .map(({ item }) => item);
}
