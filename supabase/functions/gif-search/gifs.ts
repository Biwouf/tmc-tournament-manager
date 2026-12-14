// Conversion des réponses KLIPY en GIF publiables ; sans dépendance (testée sous Node).
/** Hôtes de médias KLIPY (docs.klipy.com/network-requirements) ; même règle en base. */
export const GIF_URL = /^https:\/\/static[12]?\.klipy\.com\/[^\s"'<>]+$/;

type Variant = { url?: unknown; width?: unknown; height?: unknown };
type Formats = { gif?: Variant; webp?: Variant };
type Item = { slug?: unknown; title?: unknown; file?: Record<string, Formats | undefined> };
export type Gif = {
  slug: string;
  title: string;
  preview: { url: string; width: number; height: number };
  url: string;
  width: number;
  height: number;
};

function pick(file: Item['file'], size: string): { url: string; width: number; height: number } | null {
  const formats = file?.[size];
  for (const v of [formats?.webp, formats?.gif]) {
    if (typeof v?.url === 'string' && GIF_URL.test(v.url) && Number(v.width) > 0 && Number(v.height) > 0)
      return { url: v.url, width: Number(v.width), height: Number(v.height) };
  }
  return null;
}

/** Éléments KLIPY → GIF publiables (aperçu `sm`, publication `md`), publicités écartées. */
export function toGifs(items: unknown): Gif[] {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: Item) => {
    if (typeof item?.slug !== 'string' || !item.file) return [];
    const full = pick(item.file, 'md') ?? pick(item.file, 'sm');
    const preview = pick(item.file, 'sm') ?? pick(item.file, 'xs') ?? full;
    if (!full || !preview) return [];
    return [{ slug: item.slug, title: typeof item.title === 'string' ? item.title.slice(0, 120) : '', preview, ...full }];
  });
}
