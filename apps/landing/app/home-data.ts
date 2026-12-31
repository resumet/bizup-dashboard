import { z } from "zod";

export const origin = "https://www.bizupclass.com";
const asset = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      [new URL(origin).hostname, "eipidkmfleirgetcwstu.supabase.co"].includes(
        url.hostname,
      )
    );
  });
const category = z.object({ name: z.string() }).nullish();
const slide = z.object({
  title: z.string(),
  image: asset,
  imageMobile: asset.nullish(),
  isBlank: z.boolean().optional(),
  link: z
    .string()
    .transform((value) =>
      URL.canParse(value, origin) ? new URL(value, origin).href : "",
    )
    .refine((value) => value.startsWith(origin + "/")),
});
const course = z.object({
  id: z.uuid(),
  title: z.string(),
  thumbnail: asset,
  category,
  teachers: z.array(z.object({ name: z.string() })),
  productBadge: z
    .array(
      z.object({
        name: z.string(),
        color: z.string(),
        textColor: z.string(),
      }),
    )
    .default([]),
});
const teacher = z.object({
  id: z.uuid(),
  name: z.string(),
  profile: asset,
  category,
});
export type HomeData = {
  slides: z.infer<typeof slide>[];
  courses: z.infer<typeof course>[];
  teachers: z.infer<typeof teacher>[];
  reviews: { name: string; body: string }[];
};

// Read public home data only. Never run scripts or forward markup from the source site.
export function parseHome(html: string): HomeData {
  const data: HomeData = { slides: [], courses: [], teachers: [], reviews: [] };
  const seen = new Set<string>();
  const chunks = [];
  for (const match of html.matchAll(
    /<script[^>]*>self\.__next_f\.push\(([\s\S]*?)\)<\/script>/g,
  )) {
    try {
      const [kind, part] = JSON.parse(match[1]);
      if (kind === 1 && typeof part === "string") chunks.push(part);
    } catch {
      /* unrelated script */
    }
  }
  function walk(value: unknown) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    const props = value as Record<string, unknown>;
    if (Array.isArray(props.heroSlides))
      for (const row of props.heroSlides) {
        const item = slide.safeParse(row);
        if (item.success && row.isShow !== false) data.slides.push(item.data);
      }
    if (Array.isArray(props.courses))
      for (const row of props.courses) {
        const item = course.safeParse(row);
        if (item.success && row.courseType === "FREE")
          data.courses.push(item.data);
      }
    if (Array.isArray(props.teachers))
      for (const row of props.teachers) {
        const item = teacher.safeParse(row);
        if (item.success && row.isPublished !== false)
          data.teachers.push(item.data);
      }
    if (
      typeof props.className === "string" &&
      props.className.includes("bg-white") &&
      Array.isArray(props.children)
    ) {
      const name = props.children[0]?.[3]?.children?.[0]?.[3]?.children;
      const body = props.children[1]?.[3]?.children;
      if (
        typeof name === "string" &&
        name.includes("*") &&
        typeof body === "string" &&
        !seen.has(body)
      ) {
        seen.add(body);
        data.reviews.push({ name, body });
      }
    }
    walk(props.children);
  }
  for (const line of chunks.join("").split("\n")) {
    if (!/^[\da-f]+:\[/i.test(line)) continue;
    try {
      walk(JSON.parse(line.slice(line.indexOf(":") + 1)));
    } catch {
      /* non-JSON stream record */
    }
  }
  return data;
}
