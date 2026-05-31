import { describe, expect, it } from "vitest";
import {
  apiPackagePath,
  averageDailyDownloads,
  dayCount,
  downloadBucket,
  downloadSubjectId,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  normalizePackageList,
  normalizePackageName,
  normalizePeriod,
  packageScope,
  packageUrl,
  parseDownloadSubjectId,
  priorityFromRecord,
  statusFromRecord,
  subjectFromRecord,
} from "./index";

const record = {
  packageName: "react",
  period: "last-week",
  downloads: 129_083_620,
  start: "2026-05-23",
  end: "2026-05-29",
  raw: {
    downloads: 129_083_620,
    start: "2026-05-23",
    end: "2026-05-29",
    package: "react",
  },
};

describe("npm download subject helpers", () => {
  it("normalizes package names, package lists, and periods", () => {
    expect(normalizePackageName("React")).toBe("react");
    expect(normalizePackageName("@Types/Node")).toBe("@types/node");
    expect(normalizePackageName("@scope/name/extra")).toBeUndefined();
    expect(normalizePackageName("bad name")).toBeUndefined();
    expect(normalizePackageList(" react,typescript,React,@Types/Node ", "next")).toEqual(["react", "typescript", "@types/node"]);
    expect(normalizePeriod("last-month")).toBe("last-month");
    expect(normalizePeriod("last-year")).toBe("last-year");
    expect(normalizePeriod("2026-05-01")).toBe("2026-05-01");
    expect(normalizePeriod("2026-05-01:2026-05-29")).toBe("2026-05-01:2026-05-29");
    expect(normalizePeriod("bad")).toBe("last-week");
  });

  it("builds npm API paths, package URLs, and stable subject IDs", () => {
    expect(apiPackagePath("@types/node")).toBe("%40types%2Fnode");
    expect(packageUrl("@types/node")).toBe("https://www.npmjs.com/package/@types/node");
    expect(downloadSubjectId("last-week", "@types/node")).toBe("npm.download:last-week:%40types%2Fnode");
    expect(downloadSubjectId("2026-05-01:2026-05-29", "react")).toBe("npm.download:2026-05-01%3A2026-05-29:react");
    expect(parseDownloadSubjectId("npm.download:last-week:%40types%2Fnode")).toEqual({ period: "last-week", packageName: "@types/node" });
    expect(parseDownloadSubjectId("2026-05-01%3A2026-05-29:react")).toEqual({ period: "2026-05-01:2026-05-29", packageName: "react" });
  });

  it("maps download records to Animus subjects", () => {
    const subject = subjectFromRecord(record, "2026-05-31T00:00:00.000Z");
    expect(subject.id).toBe("npm.download:last-week:react");
    expect(subject.kind).toBe("npm.download");
    expect(subject.title).toBe("react npm downloads last-week");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("very-high");
    expect(subject.priority).toBe(1);
    expect(subject.assignee).toBe("react");
    expect(subject.url).toBe("https://www.npmjs.com/package/react");
    expect(subject.created_at).toBe("2026-05-23T00:00:00.000Z");
    expect(subject.updated_at).toBe("2026-05-29T00:00:00.000Z");
    expect(subject.custom?.package).toBe("react");
    expect(subject.custom?.period).toBe("last-week");
    expect(subject.custom?.downloads).toBe(129_083_620);
    expect(subject.custom?.days).toBe(7);
    expect(subject.custom?.average_daily_downloads).toBe(18_440_517);
  });

  it("buckets downloads, priority, status, and daily averages", () => {
    expect(downloadBucket(200_000_000)).toBe("very-high");
    expect(downloadBucket(20_000_000)).toBe("high");
    expect(downloadBucket(2_000_000)).toBe("moderate");
    expect(downloadBucket(10)).toBe("low");
    expect(downloadBucket(0)).toBe("none");
    expect(nativeStatus(record)).toBe("very-high");
    expect(statusFromRecord(record)).toBe("ready");
    expect(priorityFromRecord({ ...record, downloads: 20_000_000 })).toBe(2);
    expect(priorityFromRecord({ ...record, downloads: 999 })).toBe(3);
    expect(dayCount(record)).toBe(7);
    expect(averageDailyDownloads(record)).toBe(18_440_517);
  });

  it("labels scoped packages and applies filters", () => {
    const scoped = { ...record, packageName: "@types/node", downloads: 331_479_016 };
    expect(packageScope(scoped.packageName)).toBe("@types");
    expect(labelsFromRecord(scoped)).toEqual(expect.arrayContaining(["npm", "downloads", "package:@types/node", "scope:@types", "downloads:very-high"]));
    expect(matchesConfiguredFilters({ minDownloads: 1, limit: 10, apiUrl: "", packages: [], period: "last-week", localQuery: "react" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ minDownloads: 200_000_000, limit: 10, apiUrl: "", packages: [], period: "last-week" }, record)).toBe(false);
    expect(matchesConfiguredFilters({ maxDownloads: 100, limit: 10, apiUrl: "", packages: [], period: "last-week" }, record)).toBe(false);
    expect(matchesFilters({ limit: 10, apiUrl: "", packages: [], period: "last-week" }, record, { labels_all: ["npm", "downloads:very-high"] })).toBe(true);
    expect(matchesFilters({ limit: 10, apiUrl: "", packages: [], period: "last-week" }, record, { assignee: ["typescript"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 10)).toBe(2);
    expect(listLimit({ limit: 500 }, 10)).toBe(10);
  });
});
