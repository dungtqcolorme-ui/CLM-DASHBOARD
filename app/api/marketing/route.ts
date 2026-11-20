import { getDashboardRequestIdentity } from "@/lib/dashboardSession";
import { MarketingError, marketingUuid, parseMarketingCommand } from "@/lib/marketing/domain";
import { databaseError, MARKETING_CAPABILITIES, marketingErrorResponse, marketingResponse, readBoundedJson, readMarketingRows } from "@/lib/marketing/server";

import { codexJob } from "@/lib/marketing/codex-bridge";

const revisionColumns = "id,team_id,campaign_id,entity_type,entity_id,version,action,actor_id,snapshot,created_at";
const revisionPageSize = 25;

export async function GET(request: Request) {
  try {
    const { client, profile } = await getDashboardRequestIdentity(request);
    const params = new URL(request.url).searchParams;
    const view = params.get("view");
    if (view === "history") {
      const kind = params.get("kind") ?? "";
      const id = marketingUuid(params.get("id"), "định danh");
      const before = params.get("before");
      if (!["campaign", "content", "campaign_kpi"].includes(kind) ||
          (before !== null && (!/^[1-9][0-9]{0,9}$/.test(before) || Number(before) > 2147483647))) {
        throw new MarketingError("Yêu cầu lịch sử phiên bản không hợp lệ.");
      }
      // Unique (entity_type, entity_id, version) also supports reverse traversal.
      let query = client.from("marketing_revisions").select(revisionColumns, {count: "exact"})
        .eq("entity_type", kind).eq("entity_id", id);
      if (kind === "campaign_kpi") query = query.eq("action", "confirm_kpi_revision");
      if (before !== null) query = query.lt("version", Number(before));
      const {data, count, error} = await query.order("version", {ascending: false}).range(0, revisionPageSize - 1);
      if (error) databaseError(error);
      if (count === null) throw new MarketingError("Chưa xác định được số phiên bản.", 503, "read_incomplete");
      const rows = data ?? [];
      return marketingResponse({rows, count, nextBefore: count > rows.length ? rows.at(-1)?.version ?? null : null});
    }
    if (view !== null && view !== "workspace") throw new MarketingError("Chế độ đọc Marketing không hợp lệ.");
    const [teams, memberships, campaigns, contentItems, revisions, studioCodex] = await Promise.all([
      readMarketingRows(client, "marketing_teams", "id,name,creator_id,created_at", 100),
      readMarketingRows(client, "marketing_team_memberships", "team_id,user_id,created_at", 1000),
      readMarketingRows(client, "marketing_campaigns", "*", 500),
      readMarketingRows(client, "marketing_content_items", "*", 2000),
      view === "workspace" ? undefined : readMarketingRows(client, "marketing_revisions", revisionColumns, 5000),
      codexJob(client, "availability").catch(() => null),
    ]);
    return marketingResponse({ profile, teams, memberships, campaigns, contentItems, revisions, capabilities: MARKETING_CAPABILITIES, studioCodexAvailable: studioCodex?.available === true });
  } catch (error) { return marketingErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { client, profile } = await getDashboardRequestIdentity(request);
    // The selected-role header is a display preference, not proof of permission.
    if (!profile.roles.some((role) => ["Admin", "PR Leader", "PR Representative"].includes(role))) throw new MarketingError("Viewer chỉ có quyền xem.", 403, "forbidden");
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) throw new MarketingError("Nguồn yêu cầu không hợp lệ.", 403, "forbidden");
    const command = parseMarketingCommand(await readBoundedJson(request));
    if (["create_team", "set_member"].includes(command.action) && !profile.roles.includes("Admin")) throw new MarketingError("Chỉ Admin có thể quản lý team Marketing.", 403, "forbidden");
    if (["activate_campaign", "pause_campaign", "resume_campaign", "complete_campaign", "archive_campaign", "request_changes", "confirm_kpi_revision"].includes(command.action) && !profile.roles.some((role) => role === "Admin" || role === "PR Leader")) throw new MarketingError("Thao tác này cần PR Leader hoặc Admin.", 403, "forbidden");
    // A user-JWT transaction repeats all authorization and version checks at the data boundary.
    const rpc = command.action === "propose_kpi_revision" || command.action === "confirm_kpi_revision"
      ? "marketing_campaign_kpi_command" : "marketing_command";
    const { data, error } = await client.rpc(rpc, { p_command: command });
    if (error) databaseError(error);
    return marketingResponse({ result: data });
  } catch (error) { return marketingErrorResponse(error); }
}
