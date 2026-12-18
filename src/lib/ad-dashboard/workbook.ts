import { parseCreativeRows } from "@/lib/ad-creative/model";
import {
  campaignKey,
  shift,
  type Ad,
  type CourseDay,
  type Day,
  type Metrics,
  type Snapshot,
  type Status,
} from "./model";

type Grid = { sheet: string; data: unknown[][] };
const str = (v: unknown) =>
  (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ""))
    .normalize("NFC")
    .trim();
const num = (v: unknown) => Number(String(v ?? "").replaceAll(",", "")) || 0;
const observed = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const https = (v: unknown) =>
  /^https:\/\/[^\s]+$/i.test(str(v)) ? str(v) : "";
function records(rows: unknown[][]) {
  const header = (rows[0] ?? []).map(str);
  return rows
    .slice(1)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}
export function parseWorkbook(book: Grid[]) {
  function grid(name: string) {
    const tab = book.find((s) => s.sheet === name);
    if (!tab) throw new Error(name + " 탭을 찾을 수 없습니다.");
    return tab.data;
  }
  const outcomes: Record<string, CourseDay[]> = {};
  const webinars = new Map<string, string>();
  for (const { sheet, data } of book.filter((s) => /^\d{4}_/.test(s.sheet))) {
    const header = data[0].map(str);
    const room = header.indexOf("톡방인원"),
      landing = header.indexOf("랜딩페이지접수된DB");
    const dates = new Map<string, number>();
    webinars.set(sheet, str(header[0]));
    outcomes[sheet] = [];
    for (const row of data.slice(2)) {
      const date = str(row[0]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const members = observed(row[room]),
        prev = dates.get(shift(date, -1));
      if (members !== null) dates.set(date, members);
      outcomes[sheet].push({
        date,
        google: observed(row[landing]),
        meta: landing < 0 ? null : observed(row[landing + 1]),
        chat: members !== null && prev !== undefined ? members - prev : null,
      });
    }
  }
  const rules = records(grid("campaignList_raw")).filter((r) =>
    str(r.condition),
  );
  const sheetFor = (webinar: string, date: string, campaign: string) => {
    const matches = [...webinars].filter(([, name]) => name === webinar);
    const byMonth = matches.filter(([s]) =>
      campaign.startsWith(s.slice(0, 4) + "_"),
    );
    if (byMonth.length === 1) return byMonth[0][0];
    const byDate = matches.filter(([sheet]) =>
      outcomes[sheet].some((r) => r.date === date),
    );
    return byDate.length === 1 ? byDate[0][0] : "";
  };
  const media = new Map<string, string>();
  for (const row of grid("creative_links").slice(1)) {
    for (const [platform, i] of [
      ["meta", 1],
      ["google", 3],
    ] as const) {
      if (row[i] && https(row[5]))
        media.set(
          JSON.stringify([platform, str(row[0]), str(row[i])]),
          https(row[5]),
        );
    }
  }
  const ads: Ad[] = [],
    days: Day[] = [];
  const latest: Snapshot["latest"] = {},
    statuses: Record<string, Status> = {};
  const indices = new Map<string, number>();
  function add(id: string, ad: Ad, date: string, metrics: Metrics) {
    let index = indices.get(id);
    if (index === undefined) {
      index = ads.length;
      indices.set(id, index);
      ad.url ||=
        media.get(JSON.stringify([ad.platform, ad.webinar, ad.name])) ?? "";
      const driveId = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/.exec(
        ad.url,
      )?.[1];
      if (!ad.image && driveId)
        ad.image = "https://drive.google.com/thumbnail?sz=w256&id=" + driveId;
      ads.push(ad);
    }
    days.push({
      ...metrics,
      ad: index,
      date,
      sheet: sheetFor(ad.webinar, date, ad.campaign),
    });
    if (!latest[ad.platform] || date > latest[ad.platform]!)
      latest[ad.platform] = date;
  }
  for (const platform of ["google", "meta"] as const) {
    const google = platform === "google";
    const prefix = google ? "gads" : "meta";
    const creative = new Map(
      records(grid(prefix + "_creatives_raw")).map((r) => [str(r.ad_id), r]),
    );
    const legacyGrid = grid(platform + "_raw");
    const legacy = legacyGrid.length > 1 ? parseCreativeRows(platform, legacyGrid) : [];
    const names = new Map(legacy.map((r) => [str(r.campaign), str(r.webinar)]));
    const covered = new Set<string>();
    const byDay = new Map<string, Record<string, unknown>>();
    for (const row of records(grid(prefix + "_api_raw"))) {
      if (google && str(row.level) !== "ad") continue;
      const date = str(row.date ?? row.date_start);
      if (!str(row.ad_id) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const key = JSON.stringify([
        row.customer_id ?? row.account_id,
        row.ad_group_id ?? row.adset_id,
        row.ad_id,
        date,
      ]);
      const old = byDay.get(key);
      if (
        !old ||
        Date.parse(String(row.fetched_at)) >= Date.parse(String(old.fetched_at))
      )
        byDay.set(key, row);
    }
    const evidence = new Map<string, { time: number; status: Status }>();
    const campaignIds = new Map<string, Set<string>>();
    const overlap = (date: string, c: string, g: string, n: string) =>
      JSON.stringify([date, str(c), str(g), str(n)]);
    for (const row of byDay.values()) {
      const date = str(row.date ?? row.date_start),
        campaign = str(row.campaign_name),
        name = str(row.ad_name);
      const webinar =
        names.get(campaign) ||
        str(
          rules.find((r) =>
            campaign.toLowerCase().includes(str(r.condition).toLowerCase()),
          )?.webinarName,
        );
      const asset = creative.get(str(row.ad_id));
      const img = https(asset?.image_url);
      const video = https(str(asset?.youtube_urls).split(/\s*\|\s*/)[0]);
      const ad: Ad = {
        platform,
        campaign,
        campaignId: str(row.campaign_id),
        group: str(row.ad_group_name ?? row.adset_name),
        adStatus: str(row.ad_status ?? asset?.ad_status ?? asset?.effective_status),
        adType: str(row.ad_type ?? asset?.ad_type),
        name,
        webinar,
        image: img,
        url:
          video ||
          media.get(JSON.stringify([platform, webinar, name])) ||
          https(asset?.instagram_permalink) ||
          https(asset?.preview_link) ||
          img,
      };
      const idsForName = campaignIds.get(campaign) ?? new Set<string>();
      idsForName.add(str(row.campaign_id));
      campaignIds.set(campaign, idsForName);
      const status = str(
        row.campaign_status ?? asset?.campaign_status,
      ).toUpperCase();
      const effective = str(asset?.effective_status);
      const active =
        ["ACTIVE", "ENABLED"].includes(status) || effective === "ACTIVE";
      const paused =
        ["PAUSED", "REMOVED", "ARCHIVED"].includes(status) ||
        effective === "CAMPAIGN_PAUSED";
      if (active || paused) {
        const key = campaignKey(ad),
          time =
            new Date(String(asset?.updated_at ?? row.fetched_at)).valueOf() ||
            0;
        if (time >= (evidence.get(key)?.time ?? 0))
          evidence.set(key, { time, status: active ? "active" : "paused" });
      }
      covered.add(
        overlap(date, campaign, str(row.ad_group_name ?? row.adset_name), name),
      );
      add(
        JSON.stringify([
          platform,
          row.campaign_id,
          row.ad_group_id ?? row.adset_id,
          row.ad_id,
        ]),
        ad,
        date,
        {
          cost: num(row.cost ?? row.spend),
          impressions: num(row.impressions),
          clicks: num(google ? row.clicks : row.inline_link_clicks),
          db: num(
            google ? row["conv__강의 신청 (applyCourse)"] : row.actions__lead,
          ),
        },
      );
    }
    for (const [key, v] of evidence) statuses[key] = v.status;
    // Map historical rows back to the same ad when the name and group identify it uniquely.
    const apiIds = new Map<string, Set<string>>();
    for (const r of byDay.values()) {
      const k = overlap(
        "",
        str(r.campaign_name),
        str(r.ad_group_name ?? r.adset_name),
        str(r.ad_name),
      );
      const ids = apiIds.get(k) ?? new Set();
      ids.add(
        JSON.stringify([
          platform,
          r.campaign_id,
          r.ad_group_id ?? r.adset_id,
          r.ad_id,
        ]),
      );
      apiIds.set(k, ids);
    }
    for (const r of legacy) {
      if (covered.has(overlap(r.date, r.campaign, r.group, r.ad))) continue;
      const k = overlap("", r.campaign, r.group, r.ad),
        ids = apiIds.get(k);
      const ad = {
        platform,
        campaign: str(r.campaign),
        campaignId:
          campaignIds.get(str(r.campaign))?.size === 1
            ? [...campaignIds.get(str(r.campaign))!][0]
            : undefined,
        name: str(r.ad),
        group: str(r.group),
        adStatus: str(r.status),
        adType: str(r.adType),
        webinar: str(r.webinar),
        url: "",
        image: "",
      };
      add(ids?.size === 1 ? [...ids][0] : platform + k, ad, r.date, {
        cost: r.cost ?? 0,
        db: r.conversions ?? 0,
        clicks: r.clicks ?? 0,
        impressions: r.impressions ?? 0,
      });
    }
  }
  return { ads, days, statuses, outcomes, latest, webinars };
}
