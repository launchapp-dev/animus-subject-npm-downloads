import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-npm-downloads";
const VERSION = "0.1.0";
const SUBJECT_KIND = "npm.download";
const DEFAULT_API_URL = "https://api.npmjs.org/downloads";
const DEFAULT_PACKAGES = "react,typescript,@types/node,next,vue";
const DEFAULT_PERIOD = "last-week";

interface Config {
  apiUrl: string;
  packages: string[];
  period: string;
  minDownloads?: number;
  maxDownloads?: number;
  localQuery?: string;
  limit: number;
}

interface NpmDownloadPoint {
  downloads?: number;
  start?: string;
  end?: string;
  package?: string;
  error?: string;
}

interface DownloadRecord {
  packageName: string;
  period: string;
  downloads: number;
  start?: string;
  end?: string;
  raw: NpmDownloadPoint;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeApiUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : undefined;
}

function normalizePackageName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("@")) {
    const [scope, name, ...extra] = trimmed.split("/");
    if (!scope || !name || extra.length > 0) return undefined;
    if (!/^@[a-z0-9._-]+$/i.test(scope) || !/^[a-z0-9._-]+$/i.test(name)) return undefined;
    return `${scope.toLowerCase()}/${name.toLowerCase()}`;
  }
  return /^[a-z0-9._-]+$/i.test(trimmed) ? trimmed.toLowerCase() : undefined;
}

function normalizePackageList(raw: string | undefined, fallback: string): string[] {
  const values = (raw ?? fallback)
    .split(",")
    .map((value) => normalizePackageName(value))
    .filter((value): value is string => Boolean(value));
  return [...new Set(values)];
}

function normalizePeriod(raw: string | undefined): string {
  const value = raw?.trim() || DEFAULT_PERIOD;
  if (/^last-(day|week|month|year)$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (/^\d{4}-\d{2}-\d{2}:\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return DEFAULT_PERIOD;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeApiUrl(optionalEnv("NPM_DOWNLOADS_API_URL"), DEFAULT_API_URL),
    packages: normalizePackageList(optionalEnv("NPM_DOWNLOADS_PACKAGES"), DEFAULT_PACKAGES),
    period: normalizePeriod(optionalEnv("NPM_DOWNLOADS_PERIOD")),
    minDownloads: readNumber(optionalEnv("NPM_DOWNLOADS_MIN_DOWNLOADS")),
    maxDownloads: readNumber(optionalEnv("NPM_DOWNLOADS_MAX_DOWNLOADS")),
    localQuery: optionalEnv("NPM_DOWNLOADS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("NPM_DOWNLOADS_LIMIT"), 10, 50),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function downloadSubjectId(period: string, packageName: string): string {
  return `${SUBJECT_KIND}:${encodePart(period)}:${encodePart(packageName)}`;
}

function parseDownloadSubjectId(id: string): { period: string; packageName: string } {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const parts = raw.split(":");
  if (parts.length !== 2) throw new Error(`expected id '${SUBJECT_KIND}:<period>:<package-name>', got '${id}'`);
  const period = decodePart(parts[0] ?? "").trim();
  const packageName = normalizePackageName(decodePart(parts[1] ?? ""));
  if (!period || !packageName) throw new Error(`expected id '${SUBJECT_KIND}:<period>:<package-name>', got '${id}'`);
  return { period, packageName };
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9@._/-]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function packageUrl(packageName: string): string {
  return `https://www.npmjs.com/package/${packageName}`;
}

function apiPackagePath(packageName: string): string {
  return encodeURIComponent(packageName);
}

function periodDate(value: string | undefined, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  const millis = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function dayCount(record: DownloadRecord): number | undefined {
  if (!record.start || !record.end) return undefined;
  const start = Date.parse(`${record.start}T00:00:00.000Z`);
  const end = Date.parse(`${record.end}T00:00:00.000Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return undefined;
  return Math.floor((end - start) / 86_400_000) + 1;
}

function averageDailyDownloads(record: DownloadRecord): number | undefined {
  const days = dayCount(record);
  return days ? Math.round(record.downloads / days) : undefined;
}

function downloadBucket(downloads: number): string {
  if (downloads >= 100_000_000) return "very-high";
  if (downloads >= 10_000_000) return "high";
  if (downloads >= 1_000_000) return "moderate";
  if (downloads > 0) return "low";
  return "none";
}

function nativeStatus(record: DownloadRecord): string {
  return downloadBucket(record.downloads);
}

function statusFromRecord(_record: DownloadRecord): SubjectStatus {
  return "ready";
}

function priorityFromRecord(record: DownloadRecord): number {
  if (record.downloads >= 100_000_000) return 1;
  if (record.downloads >= 10_000_000) return 2;
  return 3;
}

function packageScope(packageName: string): string | undefined {
  return packageName.startsWith("@") ? packageName.split("/")[0] : undefined;
}

function labelsFromRecord(record: DownloadRecord): string[] {
  const labels = new Set<string>([
    "npm",
    "downloads",
    `period:${normalizeLabelValue(record.period)}`,
    `package:${normalizeLabelValue(record.packageName)}`,
    `downloads:${downloadBucket(record.downloads)}`,
  ]);
  const scope = packageScope(record.packageName);
  if (scope) labels.add(`scope:${normalizeLabelValue(scope)}`);
  return [...labels];
}

function subjectFromRecord(record: DownloadRecord, fetchedAt = new Date().toISOString()): Subject {
  const updatedAt = periodDate(record.end, fetchedAt);
  return {
    id: downloadSubjectId(record.period, record.packageName),
    kind: SUBJECT_KIND,
    title: `${record.packageName} npm downloads ${record.period}`,
    description: `${record.downloads.toLocaleString("en-US")} npm downloads for ${record.packageName} from ${record.start ?? "unknown"} to ${record.end ?? "unknown"}.`,
    status: statusFromRecord(record),
    created_at: periodDate(record.start, fetchedAt),
    updated_at: updatedAt,
    labels: labelsFromRecord(record),
    assignee: record.packageName,
    url: packageUrl(record.packageName),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      package: record.packageName,
      period: record.period,
      downloads: record.downloads,
      start: record.start,
      end: record.end,
      days: dayCount(record),
      average_daily_downloads: averageDailyDownloads(record),
      npm_url: packageUrl(record.packageName),
      raw: record.raw,
    },
  };
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function matchesConfiguredFilters(config: Config, record: DownloadRecord): boolean {
  if (config.minDownloads !== undefined && record.downloads < config.minDownloads) return false;
  if (config.maxDownloads !== undefined && record.downloads > config.maxDownloads) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    record.packageName,
    record.period,
    record.start,
    record.end,
    String(record.downloads),
    downloadBucket(record.downloads),
    packageScope(record.packageName),
  ].filter((value) => value !== undefined).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: DownloadRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class NpmDownloadsClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`npm downloads API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async get(period: string, packageName: string): Promise<DownloadRecord> {
    const point = await this.requestJson<NpmDownloadPoint>(`/point/${encodePart(period)}/${apiPackagePath(packageName)}`);
    return {
      packageName: point.package ?? packageName,
      period,
      downloads: point.downloads ?? 0,
      start: point.start,
      end: point.end,
      raw: point,
    };
  }

  async list(limit: number): Promise<DownloadRecord[]> {
    const packages = this.config.packages.slice(0, limit);
    return Promise.all(packages.map((packageName) => this.get(this.config.period, packageName)));
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: NpmDownloadsClient; config: Config } | null = null;
  const runtime = (): { client: NpmDownloadsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new NpmDownloadsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const limit = listLimit(params, config.limit);
      const records = await client.list(limit);
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(record))
          .slice(0, limit),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      const parsed = parseDownloadSubjectId(params.id);
      return subjectFromRecord(await client.get(parsed.period, parsed.packageName));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["very-high", "high", "moderate", "low", "none"],
        status_dispatch_hints: [
          { native_status: "very-high", status: "ready" },
          { native_status: "high", status: "ready" },
          { native_status: "moderate", status: "ready" },
          { native_status: "low", status: "ready" },
          { native_status: "none", status: "ready" },
        ],
        custom_fields: ["package", "period", "downloads", "start", "end", "days", "average_daily_downloads", "npm_url", "raw"],
      };
    },
    async health() {
      try {
        const { client, config } = runtime();
        await client.get(config.period, config.packages[0] ?? "react");
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  NpmDownloadsClient,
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
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "npm package download counts subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "NPM_DOWNLOADS_API_URL", description: `Optional npm downloads API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "NPM_DOWNLOADS_PACKAGES", description: `Optional comma-separated package names. Defaults to ${DEFAULT_PACKAGES}.`, required: false },
    { name: "NPM_DOWNLOADS_PERIOD", description: "Optional period: last-day, last-week, last-month, last-year, YYYY-MM-DD, or YYYY-MM-DD:YYYY-MM-DD. Defaults to last-week.", required: false },
    { name: "NPM_DOWNLOADS_MIN_DOWNLOADS", description: "Optional local minimum download-count filter.", required: false },
    { name: "NPM_DOWNLOADS_MAX_DOWNLOADS", description: "Optional local maximum download-count filter.", required: false },
    { name: "NPM_DOWNLOADS_LOCAL_QUERY", description: "Optional local text query applied to download records after fetch.", required: false },
    { name: "NPM_DOWNLOADS_LIMIT", description: "Optional maximum package count from 1 to 50. Defaults to 10.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
