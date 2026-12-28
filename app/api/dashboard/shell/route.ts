import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { dashboardRole } from "@/lib/authTypes";
import { getDashboardSessionIdentity } from "@/lib/dashboardSession";
import { ApiAuthError } from "@/lib/serverAuth";
import { packDashboardShell } from "@/lib/dashboardShellTransport";

const PRIVATE_BUCKET = "clm-dashboard-private";
const LOCAL_DASHBOARD_RELEASE = "clm-dashboard-private-34.html";
const DASHBOARD_RELEASES = [
  "clm-dashboard-private (33).html",
  "clm-dashboard-private (32).html",
  "clm-dashboard-private (31).html",
  "clm-dashboard-private (30).html",
  "clm-dashboard-private (29).html",
] as const;
const SHELL_CACHE_MS = 5 * 60 * 1000;

let shellCache: { html: string; expiresAt: number } | null = null;

async function loadDashboardShell(client: SupabaseClient) {
  if (shellCache && shellCache.expiresAt > Date.now()) return shellCache.html;

  try {
    const html = await readFile(
      join(process.cwd(), "dashboard", LOCAL_DASHBOARD_RELEASE),
      "utf8",
    );
    shellCache = { html, expiresAt: Date.now() + SHELL_CACHE_MS };
    return html;
  } catch {
    // Storage releases remain the rollback path if the bundled file is absent.
  }

  let lastError: Error | null = null;
  for (const [index, fileName] of DASHBOARD_RELEASES.entries()) {
    const { data, error } = await client.storage.from(PRIVATE_BUCKET).download(fileName);
    if (error || !data) {
      lastError = error;
      continue;
    }

    const html = await data.text();
    if (index === 0) {
      shellCache = { html, expiresAt: Date.now() + SHELL_CACHE_MS };
    }
    return html;
  }

  throw lastError ?? new Error("Không tìm thấy dashboard.");
}

function safeInlineJson(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export async function GET(request: Request) {
  try {
    const identity = await getDashboardSessionIdentity();
    const expected = new URL(request.url).searchParams;
    if ((expected.has("user") && expected.get("user") !== identity.profile.id)
      || (expected.has("role") && expected.get("role") !== identity.activeRole)) {
      throw new ApiAuthError("Phiên dashboard đã thay đổi.", 403);
    }
    const [shell, signedAvatar] = await Promise.all([
      loadDashboardShell(identity.client),
      identity.profile.avatarPath
        ? identity.client.storage.from("clm-profile-avatars").createSignedUrl(identity.profile.avatarPath, 60 * 60)
        : null,
    ]);
    const profile = {
      id: identity.profile.id,
      email: identity.profile.email,
      fullName: identity.profile.fullName,
      status: identity.profile.status,
      roles: identity.profile.roles,
      activeRole: identity.activeRole,
      dashboardRole: dashboardRole(identity.activeRole),
      logoUrl: `${new URL(request.url).origin}/colorme-logo.png`,
      dateOfBirth: identity.profile.dateOfBirth ?? null,
      phone: identity.profile.phone ?? "",
      avatarPath: identity.profile.avatarPath ?? "",
      avatarUrl: signedAvatar?.data?.signedUrl ?? "",
    };
    const bootstrap = `<script>window.__CLM_BOOTSTRAP_PROFILE__=${safeInlineJson(profile)};</script>`;
    const html = shell.includes("</head>")
      ? shell.replace("</head>", `${bootstrap}</head>`)
      : `${bootstrap}${shell}`;
    return new NextResponse(expected.get("packed") === "1" ? await packDashboardShell(html) : html, {
      headers: {
        "Cache-Control": "private, no-store, max-age=0",
        "Content-Type": "text/html; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    const status = error instanceof ApiAuthError ? error.status : 500;
    const message = error instanceof Error ? error.message : "Không thể tải dashboard.";
    const safeMessage = escapeHtml(message);
    return new NextResponse(
      `<!doctype html><html lang="vi" data-clm-error="${safeMessage}"><meta charset="utf-8"><title>CLM Dashboard</title><body style="min-height:100vh;display:grid;place-items:center;font:16px Arial;color:#b42318">${safeMessage}</body></html>`,
      { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } },
    );
  }
}
