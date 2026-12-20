import { createBrowserClient } from "@supabase/ssr";

declare global { interface Window { __PAGE_MAKER__?: { supabaseUrl: string; supabaseAnonKey: string }; claude?: { use(name: string): Promise<unknown> } } }

type DbError = Error & { code: string };
const fail = (error: { code?: string; message: string }): DbError => Object.assign(new Error(error.message), {
  code: error.code === "42501" || error.code === "401" || error.code === "403" ? "invalid_argument"
    : error.code === "53100" ? "quota_exceeded" : error.code === "429" ? "resource_exhausted" : "unavailable",
});

const config = window.__PAGE_MAKER__;
if (!config?.supabaseUrl || !config.supabaseAnonKey) throw new Error("편집기 연결 설정을 불러오지 못했습니다.");
const supabase = createBrowserClient(config.supabaseUrl, config.supabaseAnonKey);
let activeWorkspaceId = "";

async function userApi() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw fail(error ?? { code: "401", message: "로그인 후 이용해 주세요." });
  const { data: membership, error: memberError } = await supabase.from("workspace_members").select("workspace_id,role").eq("user_id", user.id).order("workspace_id").limit(1).maybeSingle();
  if (memberError || !membership) throw fail(memberError ?? { code: "42501", message: "내부 사용자만 이용할 수 있습니다." });
  activeWorkspaceId = membership.workspace_id;
  return { id: async () => user.id, can: async () => true, canEdit: async () => membership.role === "super_admin" || membership.role === "admin", profiles: async (ids: string[]) => {
    const { data, error } = await supabase.rpc("page_maker_member_profiles", { p_workspace_id: membership.workspace_id, p_user_ids: ids });
    if (error) throw fail(error);
    return Object.fromEntries((data ?? []).map((profile: { user_id: string; name: string }) => [profile.user_id, { name: profile.name }]));
  } };
}

function doc(path: string) {
  const [root, id, sub, revIndex] = path.split("/");
  return {
    async get() {
      if (root === "pages" && !sub) {
        const { data, error } = await supabase.from("page_maker_pages").select("*").eq("workspace_id", activeWorkspaceId).eq("id", id).maybeSingle();
        if (error) throw fail(error);
        return { exists: !!data, data: () => data ? { name: data.name, kind: data.kind, rev: data.rev, parts: data.parts, by: data.created_by, editedBy: data.edited_by, updatedAt: data.updated_at } : null, metadata: { fromCache: false } };
      }
      if (root === "pages" && sub === "parts") {
        const match = /^(.*)-(\d+)$/.exec(revIndex ?? "");
        if (!match) throw fail({ message: "잘못된 페이지 조각 주소입니다." });
        const { data, error } = await supabase.from("page_maker_page_parts").select("text").eq("workspace_id", activeWorkspaceId).eq("page_id", id).eq("rev", match[1]).eq("idx", Number(match[2])).maybeSingle();
        if (error) throw fail(error);
        return { exists: !!data, data: () => data, metadata: { fromCache: false } };
      }
      if (root === "editing") {
        const { data, error } = await supabase.from("page_maker_leases").select("body").eq("path", path).eq("workspace_id", activeWorkspaceId).maybeSingle();
        if (error) throw fail(error);
        return { exists: !!data, data: () => data?.body ?? null, metadata: { fromCache: false } };
      }
      throw fail({ message: "지원하지 않는 문서 주소입니다." });
    },
    async set(value: Record<string, unknown>) {
      if (root === "pages" && sub === "parts") {
        const match = /^(.*)-(\d+)$/.exec(revIndex ?? "");
        if (!match) throw fail({ message: "잘못된 페이지 조각 주소입니다." });
        const { error } = await supabase.rpc("page_maker_put_part", { p_workspace_id: activeWorkspaceId, p_page_id: id, p_rev: match[1], p_idx: Number(match[2]), p_text: value.text });
        if (error) throw fail(error); return;
      }
      if (root === "pages" && !sub) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw fail({ code: "401", message: "로그인이 필요합니다." });
        if (!activeWorkspaceId) throw fail({ code: "42501", message: "워크스페이스를 확인하지 못했습니다." });
        const { error } = await supabase.rpc("page_maker_save", { p_workspace_id: activeWorkspaceId, p_id: id, p_name: value.name, p_rev: value.rev, p_parts: value.parts, p_updated_at: value.updatedAt });
        if (error) throw fail(error); return;
      }
      throw fail({ message: "지원하지 않는 문서 주소입니다." });
    },
    async delete() {
      if (root === "pages" && sub === "parts") {
        const match = /^(.*)-(\d+)$/.exec(revIndex ?? "");
        if (match) { const { error } = await supabase.from("page_maker_page_parts").delete().eq("workspace_id", activeWorkspaceId).eq("page_id", id).eq("rev", match[1]).eq("idx", Number(match[2])); if (error) throw fail(error); }
        return;
      }
      if (root === "pages") {
          const { data, error } = await supabase.from("page_maker_pages").delete().eq("workspace_id", activeWorkspaceId).eq("id", id).select("id");
          if (error) throw fail(error);
          if (!data?.length) throw fail({ code: "42501", message: "공유 페이지를 삭제할 권한이 없습니다." });
          const { error: partsError } = await supabase.from("page_maker_page_parts").delete().eq("workspace_id", activeWorkspaceId).eq("page_id", id);
          if (partsError) throw fail(partsError);

        return;
      }
    },
    async acquire(options: { holder: string; ttlMs: number; data?: object }) {
      const { data, error } = await supabase.rpc("page_maker_acquire_lease", { p_path: path, p_holder: options.holder, p_ttl_ms: options.ttlMs, p_data: options.data ?? {}, p_workspace_id: activeWorkspaceId });
      if (error) throw fail(error); return { acquired: Boolean(data) };
    },
  };
}

window.claude = { async use(name) {
  if (name === "user") return userApi();
  if (name === "db") { await userApi(); return { doc, collection: (name: string) => ({ onSnapshot(next: (snap: unknown) => void, error?: (e: unknown) => void) {
    const load = async () => {
      try {
        if (name === "pages") {
          const { data, error: queryError } = await supabase.from("page_maker_pages").select("*").eq("workspace_id", activeWorkspaceId).order("updated_at", { ascending: false });
          if (queryError) throw fail(queryError);
          next({ docs: (data ?? []).map(row => ({ id: row.id, data: () => ({ name: row.name, kind: row.kind, rev: row.rev, parts: row.parts, by: row.created_by, editedBy: row.edited_by, updatedAt: row.updated_at }) })), metadata: { fromCache: false } });
        } else {
          const { data, error: queryError } = await supabase.from("page_maker_leases").select("path,body").eq("workspace_id", activeWorkspaceId).like("path", "editing/%");
          if (queryError) throw fail(queryError);
          next({ docs: (data ?? []).map(row => ({ id: row.path.slice(8), data: () => row.body })), metadata: { fromCache: false } });
        }
      } catch (cause) { error?.(cause); }
    };
    void load();
    const channel = supabase.channel(`page-maker-${name}`).on("postgres_changes", { event: "*", schema: "page_maker", table: name === "pages" ? "pages" : "leases" }, () => void load()).subscribe(status => { if (status === "SUBSCRIBED") void load(); });
    return () => { void supabase.removeChannel(channel); };
  } }) }; }
  if (name === "downloads") return { save: async ({ filename, data }: { filename: string; data: Blob }) => { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } };
  throw new Error(`지원하지 않는 편집기 API: ${name}`);
} };
