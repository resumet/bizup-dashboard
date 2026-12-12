"use client";
import { GroupedNumberInput } from "@/components/ui/grouped-number-input";
import { CourseHeaderActions } from "@/components/course-operations/course-header-actions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle,Ban,CalendarDays,Circle,ClipboardList,EllipsisVertical,ExternalLink,FileSpreadsheet,ListPlus,Loader2,Pencil,Save,Settings,Trash2,Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { InstagramChecklist } from "@/components/course-documents/instagram-checklist";
import { PublicEditingPageDialog } from "@/components/ui/public-editing-page-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { instagramCourseDetails } from "@/lib/course-documents/course-options";
import { distinctChipColors } from "@/lib/chip-colors";
import { instagramProgressSummary, progressPercentage } from "@/lib/course-documents/instagram-progress";
import { instagramDmMaterialValue } from "@/lib/course-documents/instagram-upload";
import { instagramBulkFilmingSelectablePositions, instagramDmPageTitle, mergeInstagramFilmingDates, parseInstagramBulkTitles } from "@/lib/course-documents/materials";
import type { BlockedPhone, CourseDocumentCourse, CourseDocumentMaterial, CourseDocumentSummary, InstagramEmployee } from "@/lib/course-documents/types";
import { toast as showToast, ToastNotice } from "@/components/ui/toast";

type LoadResponse = { courses?: CourseDocumentCourse[]; employees?: InstagramEmployee[]; blockedPhones?: BlockedPhone[]; message?: string };

function dateTime(value: string) {
  return new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(value));
}

function materialSnapshots(courses: CourseDocumentCourse[]) {
  return Object.fromEntries(courses.map((course) => [
    course.id,
    course.materials.map((material) => ({ ...material })),
  ]));
}

type InstagramSettingsDraft = {
  assigneeId: string;
  accountUrl: string;
  totalCount: string;
  planningCompletedCount: string;
  filmingCompletedCount: string;
};

type ReelsFilter = "all" | "done" | "not-done";
type DmFilter = "all" | "with-dm" | "without-dm";
type UploadChanges = Partial<Pick<CourseDocumentMaterial, "uploadedUrl" | "dmNotRequired">>;
type PendingUpload = { changes: UploadChanges; save: (changes: UploadChanges) => Promise<void> };

function instagramSettingsDraft(course: CourseDocumentCourse): InstagramSettingsDraft {
  return {
    assigneeId: course.instagramAssignee?.id ?? "",
    accountUrl: course.instagramAccountUrl,
    totalCount: String(course.instagramTotalCount),
    planningCompletedCount: String(course.materials.filter((item) => item.planningCompleted).length),
    filmingCompletedCount: String(course.materials.filter((item) => item.filmingCompleted).length),
  };
}

function materialHasChanges(current: CourseDocumentMaterial, saved?: CourseDocumentMaterial) {
  return current.title !== (saved?.title ?? "")
    || current.referencePlanningNumber !== (saved?.referencePlanningNumber ?? "")
    || current.planningCompleted !== (saved?.planningCompleted ?? false)
    || current.filmingDate !== (saved?.filmingDate ?? "")
    || current.filmingCompleted !== (saved?.filmingCompleted ?? false)
    || current.editingCompleted !== (saved?.editingCompleted ?? false)
    || current.uploadDate !== (saved?.uploadDate ?? "")
    || current.uploadCompleted !== (saved?.uploadCompleted ?? false)
    || current.uploadedUrl !== (saved?.uploadedUrl ?? "")
    || current.dmMaterial !== (saved?.dmMaterial ?? "")
    || current.dmNotRequired !== (saved?.dmNotRequired ?? false)
    || current.dmMaterialDescription !== (saved?.dmMaterialDescription ?? "")
    || current.additionalDescription !== (saved?.additionalDescription ?? "");
}

function StatusBadge({ label, color }: { label: string; color: "blue" | "yellow" }) {
  const colorClass = color === "blue" ? "text-blue-600" : "text-yellow-500";
  return <Badge variant="outline" className="gap-0.5 px-1 text-[11px]"><Circle aria-hidden="true" className={`${colorClass} fill-current`} />{label}</Badge>;
}

export function InstagramManagementWorkspace({ courseId }: { courseId?: string }) {
  const router = useRouter();
  const endpoint = courseId ? `/api/instagram-management?courseId=${courseId}` : "/api/instagram-management?view=list";
  const [courses, setCourses] = useState<CourseDocumentCourse[]>([]);
  const assigneeColors = useMemo(() => distinctChipColors(courses.flatMap(course =>
    course.instagramAssignee ? [course.instagramAssignee.id] : [])), [courses]);
  const [employees, setEmployees] = useState<InstagramEmployee[]>([]);
  const [blockedPhones, setBlockedPhones] = useState<BlockedPhone[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingMaterials, setSavingMaterials] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false);
  const [savingUpload, setSavingUpload] = useState(false);
  const [savingBulkTitles, setSavingBulkTitles] = useState(false);
  const [bulkTitleDialogOpen, setBulkTitleDialogOpen] = useState(false);
  const [bulkTitleText, setBulkTitleText] = useState("");
  const [savingBulkFilmingDate, setSavingBulkFilmingDate] = useState(false);
  const [bulkFilmingDateDialogOpen, setBulkFilmingDateDialogOpen] = useState(false);
  const [bulkFilmingDate, setBulkFilmingDate] = useState("");
  const [selectedFilmingPositions, setSelectedFilmingPositions] = useState<Set<number>>(() => new Set());
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const toastId = useRef(0);
  const notify = useCallback((message: string) => {
    setToast({ id: ++toastId.current, message });
  }, []);
  const [savedMaterialsByCourse, setSavedMaterialsByCourse] = useState<Record<string, CourseDocumentMaterial[]>>({});
  const [settingsDraft, setSettingsDraft] = useState<InstagramSettingsDraft>({
    assigneeId: "",
    accountUrl: "",
    totalCount: "0",
    planningCompletedCount: "0",
    filmingCompletedCount: "0",
  });
  const [planningSheetOpen, setPlanningSheetOpen] = useState(false);
  const [planningSheetUrl, setPlanningSheetUrl] = useState("");
  const [blockedDialogOpen, setBlockedDialogOpen] = useState(false);
  const uploadTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queuedUploads = useRef(new Map<string, PendingUpload>());
  const failedUploads = useRef(new Map<string, PendingUpload>());
  const uploading = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [blockedPhone, setBlockedPhone] = useState("");
  const [blockedMemo, setBlockedMemo] = useState("");
  const [courseDeleteTarget, setCourseDeleteTarget] = useState<CourseDocumentCourse | null>(null);
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [courseDeleteError, setCourseDeleteError] = useState("");
  const [dmFilter, setDmFilter] = useState<DmFilter>("all");
  const [planningFilter, setPlanningFilter] = useState<ReelsFilter>("all");
  const [filmingFilter, setFilmingFilter] = useState<ReelsFilter>("all");
  const [editingFilter, setEditingFilter] = useState<ReelsFilter>("all");
  const [uploadFilter, setUploadFilter] = useState<ReelsFilter>("all");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const body = await response.json() as LoadResponse;
      if (!response.ok || !body.courses || !body.blockedPhones) throw new Error(body.message ?? "데이터를 불러오지 못했습니다.");
      setCourses(body.courses);
      setEmployees(body.employees ?? []);
      setSavedMaterialsByCourse(materialSnapshots(body.courses));
      setBlockedPhones(body.blockedPhones);
      const loadedCourse = body.courses.find((course) => course.id === courseId);
      if (loadedCourse) setSettingsDraft(instagramSettingsDraft(loadedCourse));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "데이터를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => ({ response, body: await response.json() as LoadResponse }))
      .then(({ response, body }) => {
        if (!active) return;
        if (!response.ok || !body.courses || !body.blockedPhones) throw new Error(body.message ?? "데이터를 불러오지 못했습니다.");
        setSelectedFilmingPositions(new Set());
        setBulkFilmingDateDialogOpen(false);
        setBulkFilmingDate("");
        setCourses(body.courses);
        setEmployees(body.employees ?? []);
        setSavedMaterialsByCourse(materialSnapshots(body.courses));
        setBlockedPhones(body.blockedPhones);
        const loadedCourse = body.courses.find((course) => course.id === courseId);
        if (loadedCourse) setSettingsDraft(instagramSettingsDraft(loadedCourse));
      })
      .catch((caught: unknown) => { if (active) setError(caught instanceof Error ? caught.message : "데이터를 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [courseId, endpoint]);

  const flushUploads = useCallback(async () => {
    clearTimeout(uploadTimer.current);
    if (uploading.current || !queuedUploads.current.size) return;
    uploading.current = true;
    try {
      for (const [key, pending] of queuedUploads.current) {
        queuedUploads.current.delete(key);
        await pending.save(pending.changes);
      }
    } finally {
      uploading.current = false;
      setSavingUpload(false);
    }
  }, []);

  useEffect(() => {
    const flush = () => { void flushUploads(); };
    const flushWhenHidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      flush();
    };
  }, [courseId, flushUploads]);

  const selectedCourse = courses.find((course) => course.id === courseId);

  async function post(payload: Record<string, unknown>) {
    const response = await fetch("/api/instagram-management", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), keepalive: payload.action === "save-upload-links" });
    const body = await response.json() as {
      id?: string;
      setting?: { enabled: boolean; accessToken: string };
      instagramSettings?: { accountUrl: string; totalCount: number; assigneeId: string | null };
      material?: CourseDocumentMaterial;
      materials?: CourseDocumentMaterial[];
      document?: CourseDocumentSummary;
      planningSheetUrl?: string;
      blockedPhone?: BlockedPhone;
      message?: string;
    };
    if (!response.ok) throw new Error(body.message ?? "요청을 처리하지 못했습니다.");
    return body;
  }

  async function updateAccess(enabled: boolean, regenerateToken = false) {
    if (!selectedCourse) throw new Error("강의 정보를 찾을 수 없습니다.");
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "update-course-access", courseId: selectedCourse.id, enabled, regenerateToken });
      if (!body.setting) throw new Error("외부 작성 설정 응답이 올바르지 않습니다.");
      setCourses((current) => current.map((course) => course.id === selectedCourse.id ? { ...course, externalEditEnabled: body.setting!.enabled, externalAccessToken: body.setting!.accessToken } : course));
      const message = regenerateToken ? "공개페이지 주소를 재발급했습니다." : enabled ? "공개페이지를 만들었습니다." : "공개페이지를 비공개로 변경했습니다.";
      setNotice(message);
      return message;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "공개페이지 설정을 저장하지 못했습니다.";
      setError(message);
      throw new Error(message);
    }
    finally { setBusy(false); }
  }

  function updateMaterial(position: number, changes: Partial<Omit<CourseDocumentMaterial, "position" | "documentId">>) {
    if (!selectedCourse) return;
    const nextMaterials = selectedCourse.materials.map((material) => material.position === position ? { ...material, ...changes } : material);
    setCourses((current) => current.map((course) => course.id === selectedCourse.id ? {
      ...course,
      materials: nextMaterials,
    } : course));
    setSettingsDraft((current) => ({
      ...current,
      planningCompletedCount: String(nextMaterials.filter((item) => item.planningCompleted).length),
      filmingCompletedCount: String(nextMaterials.filter((item) => item.filmingCompleted).length),
    }));
  }

  function updateProgress(position: number, field: "planning" | "filming" | "editing", checked: boolean) {
    if (field === "planning") {
      updateMaterial(position, checked
        ? { planningCompleted: true }
        : { planningCompleted: false, filmingCompleted: false, editingCompleted: false });
      return;
    }
    if (field === "filming") {
      updateMaterial(position, checked
        ? { planningCompleted: true, filmingCompleted: true }
        : { filmingCompleted: false, editingCompleted: false });
      return;
    }
    updateMaterial(position, checked
      ? { planningCompleted: true, filmingCompleted: true, editingCompleted: true }
      : { editingCompleted: false });
  }

  async function saveUploadLinks(material: CourseDocumentMaterial, changes: UploadChanges, key: string) {
    if (!selectedCourse) return;
    const document = material.documentId ? selectedCourse.documents.find((item) => item.id === material.documentId) : undefined;
    const publishedPath = !material.dmMaterial.trim() ? instagramDmMaterialValue("", document) : "";
    try {
      const body = await post({
        action: "save-upload-links",
        courseId: selectedCourse.id,
        position: material.position,
        ...changes,
        ...(publishedPath ? { dmMaterial: new URL(publishedPath, window.location.origin).toString() } : {}),
      });
      if (!body.material) throw new Error("저장된 업로드 정보를 확인하지 못했습니다.");
      const savedMaterial = body.material;
      const before = savedMaterialsByCourse[selectedCourse.id]?.find((item) => item.position === material.position);
      const mergeUploadDetails = (item: CourseDocumentMaterial, preserveEdits = false): CourseDocumentMaterial => {
        const progress = (field: "planningCompleted" | "filmingCompleted" | "editingCompleted") =>
          preserveEdits && !savedMaterial.uploadCompleted && before && item[field] !== before[field] ? item[field] : savedMaterial[field];
        return {
          ...item,
          planningCompleted: progress("planningCompleted"),
          filmingCompleted: progress("filmingCompleted"),
          editingCompleted: progress("editingCompleted"),
          uploadCompleted: savedMaterial.uploadCompleted,
          uploadedUrl: savedMaterial.uploadedUrl,
          dmMaterial: savedMaterial.dmMaterial,
          dmNotRequired: savedMaterial.dmNotRequired,
        };
      };
      setSavedMaterialsByCourse((current) => ({
        ...current,
        [selectedCourse.id]: (current[selectedCourse.id] ?? []).map((material) => material.position === savedMaterial.position ? mergeUploadDetails(material) : material),
      }));
      if (!queuedUploads.current.has(key)) {
        setCourses((current) => current.map((course) => course.id === selectedCourse.id ? {
          ...course,
          materials: course.materials.map((item) => item.position === savedMaterial.position ? mergeUploadDetails(item, true) : item),
        } : course));
        showToast(`${savedMaterial.position}번 릴스 정보를 저장했습니다.${savedMaterial.uploadCompleted ? " 업로드 완료로 처리했습니다." : ""}`);
      }
    } catch (caught) {
      const pending = queuedUploads.current.get(key);
      if (pending) pending.changes = { ...changes, ...pending.changes };
      else {
        failedUploads.current.set(key, { changes, save: (edits) => saveUploadLinks(material, edits, key) });
        showToast(caught instanceof Error ? caught.message : "업로드 정보를 저장하지 못했습니다.", { tone: "error" });
      }
    }
  }

  function updateUploadLinks(material: CourseDocumentMaterial, change: { uploadedUrl: string } | { dmNotRequired: boolean }) {
    if (!selectedCourse) return;
    updateMaterial(material.position, change);
    const key = `${selectedCourse.id}:${material.position}`;
    const changes = { ...failedUploads.current.get(key)?.changes, ...queuedUploads.current.get(key)?.changes, ...change };
    failedUploads.current.delete(key);
    queuedUploads.current.set(key, { changes, save: (edits) => saveUploadLinks(material, edits, key) });
    setSavingUpload(true);
    clearTimeout(uploadTimer.current);
    uploadTimer.current = setTimeout(() => void flushUploads(), 500);
  }

  function openBulkTitleDialog() {
    if (!selectedCourse) return;
    setBulkTitleText(selectedCourse.materials.map((material) => material.title).join("\n"));
    setBulkTitleDialogOpen(true);
  }

  async function saveBulkTitles() {
    if (!selectedCourse) return;
    const titles = parseInstagramBulkTitles(bulkTitleText);
    if (!titles.length || titles.length > selectedCourse.materials.length || titles.some((title) => title.length > 200)) return;
    setSavingBulkTitles(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "save-material-titles", courseId: selectedCourse.id, titles });
      if (!body.materials || body.materials.length !== titles.length) throw new Error("저장된 제목을 확인하지 못했습니다.");
      const updatedByPosition = new Map(body.materials.map((material) => [material.position, material]));
      const updatedTitleByDocumentId = new Map(body.materials.flatMap((material) => material.documentId ? [[material.documentId, material.title] as const] : []));
      const nextMaterials = selectedCourse.materials.map((material) => updatedByPosition.get(material.position) ?? material);
      setCourses((current) => current.map((course) => course.id === selectedCourse.id ? {
        ...course,
        materials: nextMaterials,
        documents: course.documents.map((document) => updatedTitleByDocumentId.has(document.id) ? { ...document, title: updatedTitleByDocumentId.get(document.id)! } : document),
      } : course));
      setSavedMaterialsByCourse((current) => ({ ...current, [selectedCourse.id]: nextMaterials.map((material) => ({ ...material })) }));
      setBulkTitleDialogOpen(false);
      setNotice(`제목 ${titles.length.toLocaleString("ko-KR")}개를 일괄 저장했습니다.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "제목을 일괄 저장하지 못했습니다.");
    } finally {
      setSavingBulkTitles(false);
    }
  }

  function toggleFilmingSelection(position: number, selected: boolean) {
    setSelectedFilmingPositions((current) => {
      const next = new Set(current);
      if (selected) next.add(position);
      else next.delete(position);
      return next;
    });
  }

  function openBulkFilmingDateDialog() {
    if (!selectedCourse) return;
    const selectedMaterials = selectedCourse.materials.filter((material) => selectedFilmingPositions.has(material.position) && !material.uploadCompleted);
    if (!selectedMaterials.length) return;
    const dates = new Set(selectedMaterials.map((material) => material.filmingDate));
    setBulkFilmingDate(dates.size === 1 ? selectedMaterials[0].filmingDate : "");
    setBulkFilmingDateDialogOpen(true);
  }

  async function saveBulkFilmingDate(filmingDate: string) {
    if (!selectedCourse) return;
    const positions = selectedCourse.materials
      .filter((material) => selectedFilmingPositions.has(material.position) && !material.uploadCompleted)
      .map((material) => material.position);
    if (!positions.length) return;
    setSavingBulkFilmingDate(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "bulk-update-filming-date", courseId: selectedCourse.id, positions, filmingDate });
      if (!body.materials || body.materials.length !== positions.length) throw new Error("변경된 촬영 일정을 확인하지 못했습니다.");
      const updates = body.materials.map((material) => ({
        position: material.position,
        filmingDate: material.filmingDate,
        planningCompleted: material.planningCompleted,
        filmingCompleted: material.filmingCompleted,
      }));
      setCourses((current) => current.map((course) => course.id === selectedCourse.id
        ? { ...course, materials: mergeInstagramFilmingDates(course.materials, updates) }
        : course));
      setSavedMaterialsByCourse((current) => ({
        ...current,
        [selectedCourse.id]: mergeInstagramFilmingDates(current[selectedCourse.id] ?? [], updates),
      }));
      setSelectedFilmingPositions(new Set());
      setBulkFilmingDateDialogOpen(false);
      setNotice(filmingDate
        ? `촬영 일정 ${positions.length.toLocaleString("ko-KR")}건을 ${filmingDate}로 변경했습니다.`
        : `촬영 일정 ${positions.length.toLocaleString("ko-KR")}건을 비웠습니다.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "촬영 일정을 일괄 변경하지 못했습니다.");
    } finally {
      setSavingBulkFilmingDate(false);
    }
  }

  async function saveInstagramSettings() {
    if (!selectedCourse) return;
    const totalCount = Number(settingsDraft.totalCount);
    const planningCompletedCount = Number(settingsDraft.planningCompletedCount);
    const filmingCompletedCount = Number(settingsDraft.filmingCompletedCount);
    setSavingSettings(true); setError(""); setNotice("");
    try {
      const body = await post({
        action: "save-instagram-settings",
        courseId: selectedCourse.id,
        assigneeId: settingsDraft.assigneeId || null,
        accountUrl: settingsDraft.accountUrl,
        totalCount,
        planningCompletedCount,
        filmingCompletedCount,
      });
      if (!body.instagramSettings || !body.materials) throw new Error("저장된 인스타그램 진행 설정을 확인하지 못했습니다.");
      const nextMaterials = body.materials;
      const savedAssigneeId = body.instagramSettings.assigneeId;
      const savedAssignee = employees.find(employee => employee.id === savedAssigneeId)
        ?? (selectedCourse.instagramAssignee?.id === savedAssigneeId ? selectedCourse.instagramAssignee : null);
      setCourses((current) => current.map((course) => course.id === selectedCourse.id ? {
        ...course,
        instagramAccountUrl: body.instagramSettings!.accountUrl,
        instagramAssignee: savedAssignee,
        instagramTotalCount: body.instagramSettings!.totalCount,
        materials: nextMaterials,
      } : course));
      setSavedMaterialsByCourse((current) => ({
        ...current,
        [selectedCourse.id]: nextMaterials.map((material) => ({ ...material })),
      }));
      setSettingsDraft({
        assigneeId: savedAssigneeId ?? "",
        accountUrl: body.instagramSettings.accountUrl,
        totalCount: String(body.instagramSettings.totalCount),
        planningCompletedCount: String(nextMaterials.filter((item) => item.planningCompleted).length),
        filmingCompletedCount: String(nextMaterials.filter((item) => item.filmingCompleted).length),
      });
      setSelectedFilmingPositions(new Set());
      showToast("인스타그램 진행 설정을 저장했습니다.");
      setSettingsDialogOpen(false);
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : "인스타그램 진행 설정을 저장하지 못했습니다.", { tone: "error" });
    } finally {
      setSavingSettings(false);
    }
  }

  function openSettingsDialog() {
    if (!selectedCourse) return;
    setSettingsDraft(instagramSettingsDraft(selectedCourse));
    setSettingsDialogOpen(true);
  }

  async function saveMaterials() {
    if (!selectedCourse || savingUpload) return;
    const savedMaterials = savedMaterialsByCourse[selectedCourse.id] ?? [];
    const savedByPosition = new Map(savedMaterials.map((material) => [material.position, material]));
    const changedMaterials = selectedCourse.materials.filter((material) => {
      const saved = savedByPosition.get(material.position);
      return materialHasChanges(material, saved);
    });
    if (!changedMaterials.length) return;
    setSavingMaterials(true); setError(""); setNotice("");
    try {
      const failedKeys = [...failedUploads.current.keys()].filter((key) => key.startsWith(`${selectedCourse.id}:`));
      if (failedKeys.length) {
        for (const key of failedKeys) {
          queuedUploads.current.set(key, failedUploads.current.get(key)!);
          failedUploads.current.delete(key);
        }
        await flushUploads();
        if (failedKeys.some((key) => failedUploads.current.has(key))) return;
      }
      const body = await post({
        action: "save-materials",
        courseId: selectedCourse.id,
        detailsOnly: true,
        materials: changedMaterials.map((material) => ({
          position: material.position,
          title: material.title,
          referencePlanningNumber: material.referencePlanningNumber,
          planningCompleted: material.planningCompleted,
          filmingDate: material.filmingDate,
          filmingCompleted: material.filmingCompleted,
          editingCompleted: material.editingCompleted,
          dmMaterialDescription: material.dmMaterialDescription,
          additionalDescription: material.additionalDescription,
        })),
      });
      if (!body.materials || body.materials.length !== changedMaterials.length) throw new Error("저장된 인스타 자료를 확인하지 못했습니다.");
      const updatedByPosition = new Map(body.materials.map((material) => [material.position, material]));
      const updatedTitleByDocumentId = new Map(body.materials.flatMap((material) => material.documentId ? [[material.documentId, material.title] as const] : []));
      const nextMaterials = selectedCourse.materials.map((material) => updatedByPosition.get(material.position) ?? material);
      setCourses((current) => current.map((course) => course.id === selectedCourse.id ? {
          ...course,
          materials: nextMaterials,
          documents: course.documents.map((document) => updatedTitleByDocumentId.has(document.id) ? { ...document, title: updatedTitleByDocumentId.get(document.id)! } : document),
      } : course));
      setSavedMaterialsByCourse((current) => ({ ...current, [selectedCourse.id]: nextMaterials.map((material) => ({ ...material })) }));
      setNotice(`인스타 자료 변경사항 ${changedMaterials.length.toLocaleString("ko-KR")}개를 저장했습니다.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "인스타 자료를 저장하지 못했습니다."); }
    finally { setSavingMaterials(false); }
  }

  function openPlanningSheet() {
    if (!selectedCourse) return;
    setPlanningSheetUrl(selectedCourse.planningSheetUrl);
    setPlanningSheetOpen(true);
  }

  async function savePlanningSheet() {
    if (!selectedCourse) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "save-planning-sheet", courseId: selectedCourse.id, url: planningSheetUrl });
      if (body.planningSheetUrl === undefined) throw new Error("저장된 기획시트 URL을 확인하지 못했습니다.");
      setCourses((current) => current.map((course) => course.id === selectedCourse.id ? { ...course, planningSheetUrl: body.planningSheetUrl! } : course));
      setPlanningSheetUrl(body.planningSheetUrl);
      setPlanningSheetOpen(false);
      setNotice(body.planningSheetUrl ? "기획시트 URL을 저장했습니다." : "기획시트 URL을 삭제했습니다.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "기획시트 URL을 저장하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function deleteDocument(documentId: string) {
    if (!window.confirm("문서를 삭제 상태로 전환할까요? 수집된 리드는 보존됩니다.")) return;
    setBusy(true); setError("");
    try { await post({ action: "delete-document", documentId }); await load(); setNotice("문서를 삭제했습니다. 리드는 보존됩니다."); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "문서를 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function startDocument(material: CourseDocumentMaterial) {
    if (!selectedCourse) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "start-document", courseId: selectedCourse.id, position: material.position });
      if (!body.id) throw new Error("생성된 문서를 확인하지 못했습니다.");
      window.open(`/services/instagram-management/documents/${body.id}`, "_blank", "noopener,noreferrer");
      await load();
      setNotice("문서를 만들었습니다.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "문서를 만들지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function setDocumentStatus(document: CourseDocumentSummary) {
    if (!selectedCourse) return;
    const status = document.status === "published" ? "draft" : "published";
    setBusy(true); setError(""); setNotice("");
    try {
      const body = await post({ action: "set-document-status", documentId: document.id, status });
      if (!body.document) throw new Error("문서 공개 상태를 확인하지 못했습니다.");
      setCourses((current) => current.map((course) => course.id === selectedCourse.id
        ? { ...course, documents: course.documents.map((item) => item.id === document.id ? body.document! : item) }
        : course));
      setNotice(status === "published" ? "문서를 공개했습니다." : "문서를 비공개로 전환했습니다.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "문서 공개 상태를 변경하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function deleteCourse() {
    if (!courseDeleteTarget) return;
    setDeletingCourse(true);
    setCourseDeleteError("");
    try {
      const response = await fetch(`/api/course-operations/${courseDeleteTarget.id}`, { method: "DELETE" });
      const body = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(body.message ?? "강의를 삭제하지 못했습니다.");
      setCourseDeleteTarget(null);
      await load();
      router.refresh();
      setNotice("강의를 삭제했습니다.");
    } catch (caught) {
      setCourseDeleteError(caught instanceof Error ? caught.message : "강의를 삭제하지 못했습니다.");
    } finally {
      setDeletingCourse(false);
    }
  }

  async function addBlockedPhone() {
    setBusy(true); setError("");
    try {
      const body = await post({ action: "add-blocked-phone", phone: blockedPhone, memo: blockedMemo });
      if (!body.blockedPhone) throw new Error("저장 결과를 확인하지 못했습니다.");
      setBlockedPhones((current) => [body.blockedPhone!, ...current]); setBlockedPhone(""); setBlockedMemo(""); setBlockedDialogOpen(false); setNotice("차단 전화번호를 추가했습니다.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "차단 전화번호를 추가하지 못했습니다."); }
    finally { setBusy(false); }
  }

  async function deleteBlockedPhone(id: string) {
    setBusy(true); setError("");
    try { await post({ action: "delete-blocked-phone", id }); setBlockedPhones((current) => current.filter((item) => item.id !== id)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "차단 전화번호를 삭제하지 못했습니다."); }
    finally { setBusy(false); }
  }

  // A fresh preview URL avoids reusing the former dashboard preview in messengers.
  const externalUrl = selectedCourse?.externalAccessToken ? `/write/${selectedCourse.externalAccessToken}?preview=instagram` : "";
  const assignedDocumentIds = new Set(selectedCourse?.materials.flatMap((material) => material.documentId ? [material.documentId] : []) ?? []);
  const selectedDocumentsById = new Map(selectedCourse?.documents.map((document) => [document.id, document] as const) ?? []);
  const legacyDocuments = selectedCourse?.documents.filter((document) => !assignedDocumentIds.has(document.id)) ?? [];
  const selectedSavedMaterials = selectedCourse ? savedMaterialsByCourse[selectedCourse.id] ?? [] : [];
  const selectedSavedByPosition = new Map(selectedSavedMaterials.map((material) => [material.position, material]));
  const materialChangeCount = selectedCourse?.materials.filter((material) => {
    const saved = selectedSavedByPosition.get(material.position);
    return materialHasChanges(material, saved);
  }).length ?? 0;
  const progressSummary = selectedCourse
    ? instagramProgressSummary(selectedCourse.materials, selectedCourse.freeWebinarAt)
    : null;
  const settingsNumbers = {
    totalCount: Number(settingsDraft.totalCount),
    planningCompletedCount: Number(settingsDraft.planningCompletedCount),
    filmingCompletedCount: Number(settingsDraft.filmingCompletedCount),
  };
  const settingsValid = Object.values(settingsNumbers).every((value) => Number.isInteger(value) && value >= 0 && value <= 500)
    && settingsNumbers.filmingCompletedCount <= settingsNumbers.planningCompletedCount
    && settingsNumbers.planningCompletedCount <= settingsNumbers.totalCount;
  const bulkTitles = parseInstagramBulkTitles(bulkTitleText);
  const bulkTitlesValid = Boolean(selectedCourse)
    && bulkTitles.length > 0
    && bulkTitles.length <= (selectedCourse?.materials.length ?? 0)
    && bulkTitles.every((title) => title.length <= 200);
  const selectableFilmingPositions = instagramBulkFilmingSelectablePositions(selectedCourse?.materials ?? []);
  const selectableFilmingPositionSet = new Set(selectableFilmingPositions);
  const activeSelectedFilmingPositions = [...selectedFilmingPositions].filter((position) => selectableFilmingPositionSet.has(position));
  const allFilmingRowsSelected = selectableFilmingPositions.length > 0
    && selectableFilmingPositions.every((position) => selectedFilmingPositions.has(position));
  const selectedCompletedFilmingCount = selectedCourse?.materials.filter((material) => activeSelectedFilmingPositions.includes(material.position) && material.filmingCompleted).length ?? 0;
  const dmPageMaterials = selectedCourse?.materials.filter((material) => !material.dmNotRequired && material.title.trim()) ?? [];
  const reelsMaterials = selectedCourse?.materials.filter((material) => {
    const matches = (filter: ReelsFilter, completed: boolean) => filter === "all" || (filter === "done" ? completed : !completed);
    const matchesDm = dmFilter === "all" || (dmFilter === "with-dm" ? !material.dmNotRequired : material.dmNotRequired);
    return matchesDm
      && matches(planningFilter, material.planningCompleted)
      && matches(filmingFilter, material.filmingCompleted)
      && matches(editingFilter, material.editingCompleted)
      && matches(uploadFilter, material.uploadCompleted);
  }) ?? [];
  return (
    <>
    <TooltipProvider delayDuration={300}>
    <div className="space-y-6">
      {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
      <ToastNotice message={notice} onDismiss={() => setNotice("")} />
      {loading ? <div className="flex min-h-80 items-center justify-center gap-2 rounded-xl border border-dashed text-muted-foreground"><Loader2 className="animate-spin" />불러오는 중</div> : (
        <>
          {!courseId && <div className="flex flex-wrap justify-end gap-2">
            <Button className="bg-blue-600 text-white hover:bg-blue-700" asChild><Link href="/services/instagram-management/checklist-template"><ClipboardList />템플릿 수정</Link></Button>
            <Button variant="outline" asChild><Link href="/services/instagram-management/leads"><Users />리드 보기</Link></Button>
            <Button variant="outline" onClick={() => setBlockedDialogOpen(true)}><Ban />차단 전화번호</Button>
          </div>}
            {!courseId ? <div className="space-y-4">{[
              { status: "ongoing", label: "진행중" }, { status: "preparing", label: "준비중" }, { status: "on_hold", label: "보류" },
              { status: "completed", label: "종료" }, { status: "canceled", label: "취소" },
            ].map(group => {
              const items = courses.filter(course => group.status === "ongoing" ? !["preparing", "on_hold", "completed", "canceled"].includes(course.status ?? "") : course.status === group.status);
              return <details key={group.status} open={group.status === "ongoing" || group.status === "preparing"} className="group rounded-lg border">
                <summary className="cursor-pointer px-4 py-3 font-medium">{group.label} <span className="ml-2 text-sm text-muted-foreground">{items.length.toLocaleString("ko-KR")}</span></summary>
                <Table><TableHeader><TableRow><TableHead>강의</TableHead><TableHead>강사</TableHead><TableHead>담당자</TableHead><TableHead className="text-right">전체 건수</TableHead><TableHead className="text-right">촬영 완료</TableHead><TableHead className="text-right">업로드 완료</TableHead><TableHead>작성 자료</TableHead><TableHead>외부 작성</TableHead><TableHead><span className="sr-only">관리</span></TableHead></TableRow></TableHeader><TableBody>{items.map(course => {
                  const summary = instagramProgressSummary(course.materials, course.freeWebinarAt);
                  return <TableRow key={course.id}>
                    <TableCell className="min-w-48 max-w-lg whitespace-normal"><Link className="font-medium hover:underline" href={`/services/instagram-management/${course.id}`}>{course.name}</Link>
                      <p className="mt-1 text-xs text-muted-foreground">{instagramCourseDetails(course).join(" | ")}</p>
                    </TableCell>
                    <TableCell>{course.instructorName || "—"}</TableCell>
                    <TableCell>{course.instagramAssignee
                      ? <Badge variant="outline" style={assigneeColors.get(course.instagramAssignee.id)}>{course.instagramAssignee.name}</Badge>
                      : <Badge variant="outline" className="border-gray-300 bg-gray-100 text-gray-600">미지정</Badge>}
                    </TableCell>
                    <TableCell className="text-right font-medium">{summary.totalCount.toLocaleString("ko-KR")}건</TableCell><TableCell className="text-right">{summary.filmingCompletedCount.toLocaleString("ko-KR")}건 ({progressPercentage(summary.filmingCompletedCount, summary.totalCount)}%)</TableCell><TableCell className="text-right">{summary.uploadCompletedCount.toLocaleString("ko-KR")}건 ({progressPercentage(summary.uploadCompletedCount, summary.totalCount)}%)</TableCell><TableCell>{course.documents.length.toLocaleString("ko-KR")}</TableCell><TableCell>{course.externalEditEnabled ? "외부 작성 허용" : "비활성화"}</TableCell><TableCell className="text-right"><Button type="button" size="icon-xs" variant="ghost" aria-label={`${course.name} 삭제`} onClick={() => { setCourseDeleteError(""); setCourseDeleteTarget(course); }}><Trash2 /></Button></TableCell></TableRow>;
                })}</TableBody></Table>
                {!items.length && <p className="p-5 text-sm text-muted-foreground">해당 상태의 강의가 없습니다.</p>}
              </details>;
            })}</div> : selectedCourse ? <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="break-words text-2xl font-semibold">{selectedCourse.name}</h1>
                    {progressSummary && <p className="mt-1 text-sm text-muted-foreground">{[
                      ...instagramCourseDetails(selectedCourse), `제작 목표 ${progressSummary.totalCount.toLocaleString("ko-KR")}개`,
                      `업로드 완료 ${progressSummary.uploadCompletedCount.toLocaleString("ko-KR")}개`,
                      `전체 진행률 ${progressPercentage(progressSummary.uploadCompletedCount, progressSummary.totalCount)}%`,
                    ].join(" | ")}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <CourseHeaderActions courseId={selectedCourse.id} />
                    {selectedCourse.instagramAccountUrl ? <Button variant="outline" asChild><a href={selectedCourse.instagramAccountUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />계정 열기</a></Button> : null}
                    <Button type="button" variant="outline" onClick={openSettingsDialog}><Settings />설정</Button>
                  </div>
                </div>
                <Tabs defaultValue="checklist" className="space-y-5">
                  <TabsList aria-label="인스타그램 강의 관리 항목">
                    <TabsTrigger value="checklist">기본 할일목록 체크</TabsTrigger>
                    <TabsTrigger value="reels">릴스 진행도 확인</TabsTrigger>
                    <TabsTrigger value="dm-pages">DM용 페이지</TabsTrigger>
                  </TabsList>
                  <TabsContent value="checklist" className="mt-0">
                    <InstagramChecklist courseId={selectedCourse.id} />
                  </TabsContent>
                  <TabsContent value="reels" className="instagram-reels-tab mt-0 space-y-5">
                    <style>{`.instagram-reels-tab th:nth-child(n + 13), .instagram-reels-tab td:nth-child(n + 13) { display: none; }`}</style>
                {progressSummary ? <section className="space-y-3">
                  <h2 className="text-xl font-semibold">진행 요약</h2>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
                    {[
                      { label: "전체 진행", value: `${progressSummary.totalCount.toLocaleString("ko-KR")}건`, detail: "100%" },
                      { label: "기획 완료", value: `${progressSummary.planningCompletedCount.toLocaleString("ko-KR")}건`, detail: `${progressPercentage(progressSummary.planningCompletedCount, progressSummary.totalCount)}%` },
                      { label: "촬영 완료", value: `${progressSummary.filmingCompletedCount.toLocaleString("ko-KR")}건`, detail: `${progressPercentage(progressSummary.filmingCompletedCount, progressSummary.totalCount)}%` },
                      { label: "업로드 완료", value: `${progressSummary.uploadCompletedCount.toLocaleString("ko-KR")}건`, detail: `${progressPercentage(progressSummary.uploadCompletedCount, progressSummary.totalCount)}%` },
                      { label: "남은 업로드", value: `${progressSummary.remainingUploadCount.toLocaleString("ko-KR")}건`, detail: progressSummary.deadlineDateKey ? `${progressSummary.deadlineDateKey}까지` : "웨비나 날짜 없음" },
                      { label: "남은 업로드 가능일", value: progressSummary.remainingWeekdays === null || progressSummary.remainingCalendarDays === null ? "-" : `주말 제외 ${progressSummary.remainingWeekdays}일 · 주말 포함 ${progressSummary.remainingCalendarDays}일`, detail: "웨비나 당일까지" },
                    ].map((item) => <Card key={item.label}><CardContent className="space-y-1 pt-5"><p className="text-sm text-muted-foreground">{item.label}</p><p className="text-2xl font-semibold">{item.value}</p><p className="text-xs text-muted-foreground">{item.detail}</p></CardContent></Card>)}
                  </div>
                  {progressSummary.isAtRisk ? <Alert variant="destructive"><AlertTriangle /><AlertDescription>오늘 기준 최소 {progressSummary.requiredUploadCount}건이 업로드되어야 하지만 현재 {progressSummary.uploadCompletedCount.toLocaleString("ko-KR")}건으로 {progressSummary.uploadShortfallCount}건 부족합니다. 웨비나 당일까지 주말 제외 {progressSummary.remainingWeekdays}일(주말 포함 {progressSummary.remainingCalendarDays}일) 안에 남은 업로드 {progressSummary.remainingUploadCount.toLocaleString("ko-KR")}건을 완료해야 하므로 이대로 진행하면 기획된 콘텐츠를 모두 올리지 못할 수도 있습니다.</AlertDescription></Alert> : null}
                </section> : null}
                <div className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
                  <label className="grid gap-1 text-xs font-medium">DM<select className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={dmFilter} onChange={(event) => setDmFilter(event.target.value as DmFilter)}><option value="all">전부</option><option value="with-dm">DM 있는 것</option><option value="without-dm">DM 없는 것</option></select></label>
                  <label className="grid gap-1 text-xs font-medium">기획<select className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={planningFilter} onChange={(event) => setPlanningFilter(event.target.value as ReelsFilter)}><option value="all">전부</option><option value="done">기획된 것</option><option value="not-done">기획 안 된 것</option></select></label>
                  <label className="grid gap-1 text-xs font-medium">촬영<select className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={filmingFilter} onChange={(event) => setFilmingFilter(event.target.value as ReelsFilter)}><option value="all">전부</option><option value="done">촬영된 것</option><option value="not-done">촬영 안 된 것</option></select></label>
                  <label className="grid gap-1 text-xs font-medium">편집<select className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={editingFilter} onChange={(event) => setEditingFilter(event.target.value as ReelsFilter)}><option value="all">전부</option><option value="done">편집된 것</option><option value="not-done">편집 안 된 것</option></select></label>
                  <label className="grid gap-1 text-xs font-medium">업로드<select className="h-9 rounded-md border bg-background px-2 text-sm font-normal" value={uploadFilter} onChange={(event) => setUploadFilter(event.target.value as ReelsFilter)}><option value="all">전부</option><option value="done">업로드 완료</option><option value="not-done">업로드 안 된 것</option></select></label>
                  <Button type="button" variant="outline" size="sm" className="mb-0.5" disabled={dmFilter === "all" && planningFilter === "all" && filmingFilter === "all" && editingFilter === "all" && uploadFilter === "all"} onClick={() => { setDmFilter("all"); setPlanningFilter("all"); setFilmingFilter("all"); setEditingFilter("all"); setUploadFilter("all"); }}>초기화</Button>
                  <span className="pb-2 text-xs text-muted-foreground">{reelsMaterials.length.toLocaleString("ko-KR")}개 표시</span>
                </div>
                <div className="space-y-3">
                    <div className="flex flex-wrap justify-end gap-2 xl:col-start-2 xl:row-start-2">
                      <Button variant="outline" disabled={busy} onClick={openPlanningSheet}><FileSpreadsheet />기획시트</Button>
                      <Button variant="outline" disabled={savingBulkTitles || !selectedCourse.materials.length} onClick={openBulkTitleDialog}><ListPlus />제목 일괄입력</Button>
                      <Button variant="outline" disabled={savingMaterials || savingBulkFilmingDate || activeSelectedFilmingPositions.length === 0} onClick={openBulkFilmingDateDialog}><CalendarDays />촬영 일정 일괄 변경{activeSelectedFilmingPositions.length ? ` (${activeSelectedFilmingPositions.length})` : ""}</Button>
                      <Button disabled={savingMaterials || savingUpload || savingBulkFilmingDate || materialChangeCount === 0} onClick={() => void saveMaterials()}>
                        {savingMaterials ? <Loader2 className="animate-spin" /> : <Save />}
                        {savingMaterials ? "저장 중" : materialChangeCount ? `저장하기 (${materialChangeCount})` : "저장됨"}
                      </Button>
                    </div>
                </div>
                <div className="rounded-lg border"><Table className="min-w-[1480px] table-fixed text-xs [&_th]:h-8 [&_th]:px-1 [&_td]:px-1 [&_td]:py-1"><TableHeader className="sticky top-0 z-10 bg-background"><TableRow className="hover:bg-background"><TableHead className="w-[2.5%] text-center"><div className="flex justify-center"><Checkbox aria-label="촬영 일정 변경 가능한 항목 전체 선택" checked={allFilmingRowsSelected ? true : activeSelectedFilmingPositions.length ? "indeterminate" : false} disabled={savingMaterials || savingBulkFilmingDate || selectableFilmingPositions.length === 0} onCheckedChange={(checked) => setSelectedFilmingPositions(checked === true ? new Set(selectableFilmingPositions) : new Set())} /></div></TableHead><TableHead className="w-[2.5%] text-center">번호</TableHead><TableHead className="w-[5%] text-center">DM 없음</TableHead><TableHead className="w-[4%] text-center">기획번호</TableHead><TableHead className="w-[20%]">제목 / DM자료</TableHead><TableHead className="w-[3%] text-center">기획</TableHead><TableHead className="w-[7rem]">촬영 일정</TableHead><TableHead className="w-[3%] text-center">촬영</TableHead><TableHead className="w-[3%] text-center">편집</TableHead><TableHead className="w-[24%]">인스타 릴스 주소</TableHead><TableHead className="w-[6%] text-center">업로드 완료</TableHead><TableHead className="w-[7rem]">업로드 데드라인</TableHead><TableHead className="w-[7%]">작성 상태</TableHead><TableHead className="w-[7%]">공개 상태</TableHead><TableHead className="w-[6%] text-right">작업</TableHead></TableRow></TableHeader><TableBody>{reelsMaterials.map((material) => {
                  const document = material.documentId ? selectedDocumentsById.get(material.documentId) : undefined;
                  return <TableRow key={material.position} className="h-[124px]">
                    <TableCell><div className="flex justify-center"><Checkbox aria-label={`${material.position}번 촬영 일정 변경 선택`} checked={selectedFilmingPositions.has(material.position)} disabled={savingMaterials || savingBulkFilmingDate || material.uploadCompleted} onCheckedChange={(checked) => toggleFilmingSelection(material.position, checked === true)} /></div></TableCell>
                    <TableCell className="text-center font-mono text-sm text-muted-foreground">{String(material.position).padStart(2, "0")}</TableCell>
                    <TableCell><div className="flex justify-center"><Checkbox aria-label={`${material.position}번 DM 없음`} checked={material.dmNotRequired} disabled={savingMaterials} onCheckedChange={(checked) => updateUploadLinks(material, { dmNotRequired: checked === true })} /></div></TableCell>
                    <TableCell><Input className="h-8 px-1 text-center font-mono text-xs" aria-label={`${material.position}번 기획번호`} value={material.referencePlanningNumber} inputMode="numeric" maxLength={2} placeholder="00" disabled={savingMaterials} onChange={(event) => updateMaterial(material.position, { referencePlanningNumber: event.target.value.replace(/\D/g, "").slice(0, 2) })} /></TableCell>
                    <TableCell className="overflow-visible align-top whitespace-normal"><div className="grid min-w-0 gap-2 py-1"><Input className="h-8 px-2 text-xs" aria-label={`${material.position}번 자료 제목`} value={material.title} maxLength={200} placeholder="제목" disabled={savingMaterials} onChange={(event) => updateMaterial(material.position, { title: event.target.value, ...(event.target.value.trim() ? { planningCompleted: true } : {}) })} /><Input className="h-8 px-2 text-xs" aria-label={`${material.position}번 DM 자료 설명`} value={material.dmMaterialDescription} maxLength={5000} placeholder="DM 자료 설명" disabled={savingMaterials} onChange={(event) => updateMaterial(material.position, { dmMaterialDescription: event.target.value })} /></div></TableCell>
                    <TableCell><div className="flex justify-center"><Checkbox aria-label={`${material.position}번 기획 완료`} checked={material.planningCompleted} disabled={savingMaterials || material.uploadCompleted} onCheckedChange={(checked) => updateProgress(material.position, "planning", checked === true)} /></div></TableCell>
                    <TableCell><Input className="h-8 px-1 text-xs" type="date" aria-label={`${material.position}번 촬영 일정`} value={material.filmingDate} disabled={savingMaterials || savingBulkFilmingDate} onChange={(event) => updateMaterial(material.position, { filmingDate: event.target.value, ...(event.target.value ? { planningCompleted: true, filmingCompleted: true } : {}) })} /></TableCell>
                    <TableCell><div className="flex justify-center"><Checkbox aria-label={`${material.position}번 촬영 완료`} checked={material.filmingCompleted} disabled={savingMaterials || material.uploadCompleted} onCheckedChange={(checked) => updateProgress(material.position, "filming", checked === true)} /></div></TableCell>
                    <TableCell><div className="flex justify-center"><Checkbox aria-label={`${material.position}번 편집 완료`} checked={material.editingCompleted} disabled={savingMaterials || material.uploadCompleted} onCheckedChange={(checked) => updateProgress(material.position, "editing", checked === true)} /></div></TableCell>
                    <TableCell><Input className="h-8 px-2 text-xs" type="url" aria-label={`${material.position}번 인스타 릴스 주소`} value={material.uploadedUrl} maxLength={2048} placeholder="https://www.instagram.com/reel/..." disabled={savingMaterials} onChange={(event) => updateUploadLinks(material, { uploadedUrl: event.target.value })} /></TableCell>
                    <TableCell><div className="flex justify-center"><Checkbox checked={material.uploadCompleted} aria-readonly="true" aria-label={`${material.position}번 업로드 완료 상태. 자동으로 관리됩니다.`} onClick={() => notify("업로드 완료는 콘텐츠 링크와 DM 자료 링크가 저장되면 자동으로 체크됩니다. DM 없음인 경우 콘텐츠 링크만 필요합니다.")} /></div></TableCell>
                    <TableCell><Input className="h-8 px-1 text-xs" type="date" aria-label={`${material.position}번 업로드 일정`} value={material.uploadDate} disabled /></TableCell>
                    <TableCell>{document ? <StatusBadge label="작성됨" color="blue" /> : <StatusBadge label="미작성" color="yellow" />}</TableCell>
                    <TableCell>{document ? <StatusBadge label={document.status === "published" ? "공개" : "비공개"} color={document.status === "published" ? "blue" : "yellow"} /> : <span className="text-sm text-muted-foreground">-</span>}</TableCell>
                    <TableCell><div className="flex justify-end">{document ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-xs" aria-label={`${material.position}번 작업 메뉴`} disabled={busy || savingMaterials}><EllipsisVertical /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="min-w-52"><DropdownMenuItem onSelect={() => router.push(`/services/instagram-management/documents/${document.id}`)}><Pencil />문서 수정 및 리드게이트 설정</DropdownMenuItem>{document.status === "published" ? <DropdownMenuItem asChild><a href={`/article/${document.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink />공개 글 열기</a></DropdownMenuItem> : null}<DropdownMenuItem variant="destructive" onSelect={() => void deleteDocument(document.id)}><Trash2 />글 삭제</DropdownMenuItem></DropdownMenuContent></DropdownMenu> : <span className="text-muted-foreground">-</span>}</div></TableCell>
                  </TableRow>;
                })}</TableBody></Table>{!selectedCourse.materials.length ? <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">전체 진행 건수를 입력하고 설정을 저장해 주세요.</div> : null}</div>
                {legacyDocuments.length ? <Card><CardHeader><CardTitle>이전 방식 미연결 글 {legacyDocuments.length.toLocaleString("ko-KR")}</CardTitle></CardHeader><CardContent><Table><TableHeader><TableRow><TableHead>제목</TableHead><TableHead>상태</TableHead><TableHead>수정일</TableHead><TableHead className="text-right">작업</TableHead></TableRow></TableHeader><TableBody>{legacyDocuments.map((document) => <TableRow key={document.id}><TableCell className="font-medium">{document.title}</TableCell><TableCell><Badge variant={document.status === "published" ? "default" : "secondary"}>{document.status === "published" ? "공개" : "비공개"}</Badge></TableCell><TableCell className="text-muted-foreground">{dateTime(document.updatedAt)}</TableCell><TableCell><div className="flex justify-end gap-1"><Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="문서 수정 및 리드게이트 설정" onClick={() => router.push(`/services/instagram-management/documents/${document.id}`)}><Pencil /></Button></TooltipTrigger><TooltipContent>문서 수정 및 리드게이트 설정</TooltipContent></Tooltip>{document.status === "published" ? <Button variant="ghost" size="icon-sm" asChild><a aria-label="이전 공개 글 열기" href={`/article/${document.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink /></a></Button> : null}<Button variant="ghost" size="icon-sm" aria-label="이전 글 삭제" disabled={busy} onClick={() => void deleteDocument(document.id)}><Trash2 /></Button></div></TableCell></TableRow>)}</TableBody></Table></CardContent></Card> : null}
                  </TabsContent>
                  <TabsContent value="dm-pages" className="mt-0 space-y-4">
                    <div className="flex justify-end"><PublicEditingPageDialog title="인스타그램 공개페이지" subject="릴스 콘텐츠" path={externalUrl} enabled={selectedCourse.externalEditEnabled} busy={busy} onChangeAccess={updateAccess} /></div>
                    <div className="rounded-lg border">
                      <Table>
                        <TableHeader><TableRow><TableHead className="w-16 text-center">번호</TableHead><TableHead>제목</TableHead><TableHead>작성 상태</TableHead><TableHead>공개 상태</TableHead><TableHead className="text-right">작업</TableHead></TableRow></TableHeader>
                        <TableBody>{dmPageMaterials.map((material) => {
                          const document = material.documentId ? selectedDocumentsById.get(material.documentId) : undefined;
                          return <TableRow key={material.position}><TableCell className="text-center font-mono text-muted-foreground">{String(material.position).padStart(2, "0")}</TableCell><TableCell className="font-medium whitespace-pre-wrap wrap-anywhere">{instagramDmPageTitle(material.dmMaterialDescription, material.title)}</TableCell><TableCell>{document ? <StatusBadge label="작성됨" color="blue" /> : <StatusBadge label="미작성" color="yellow" />}</TableCell><TableCell>{document ? <StatusBadge label={document.status === "published" ? "공개" : "비공개"} color={document.status === "published" ? "blue" : "yellow"} /> : <span className="text-sm text-muted-foreground">-</span>}</TableCell><TableCell><div className="flex flex-wrap justify-end gap-2">{document ? <><Button type="button" variant="outline" size="sm" disabled>작성</Button><Button variant="outline" size="sm" asChild><a href={`/services/instagram-management/documents/${document.id}`} target="_blank" rel="noopener noreferrer">수정</a></Button><Button type="button" variant={document.status === "published" ? "outline" : "default"} size="sm" disabled={busy} onClick={() => void setDocumentStatus(document)}>{document.status === "published" ? "비공개" : "공개"}</Button><Button variant="outline" size="sm" asChild><a href={document.status === "published" ? `/article/${document.slug}` : `/services/instagram-management/documents/${document.id}?preview=1`} target="_blank" rel="noopener noreferrer">보기</a></Button><Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void deleteDocument(document.id)}>삭제</Button></> : <><Button type="button" size="sm" disabled={busy} onClick={() => void startDocument(material)}>작성</Button><Button type="button" variant="outline" size="sm" disabled>수정</Button><Button type="button" variant="outline" size="sm" disabled>공개</Button><Button type="button" variant="outline" size="sm" disabled>보기</Button><Button type="button" variant="outline" size="sm" disabled>삭제</Button></>}</div></TableCell></TableRow>;
                        })}</TableBody>
                      </Table>
                      {!dmPageMaterials.length ? <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">DM이 필요한 릴스가 없습니다.</div> : null}
                    </div>
                  </TabsContent>
                </Tabs>
              </div> : <Card><CardContent className="flex min-h-80 items-center justify-center text-muted-foreground">강의를 찾을 수 없습니다.</CardContent></Card>}
        </>
      )}
      <AlertDialog open={Boolean(courseDeleteTarget)} onOpenChange={(open) => { if (!open && !deletingCourse) { setCourseDeleteTarget(null); setCourseDeleteError(""); } }}>
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>강사 인스타그램 관리 항목을 삭제할까요?</AlertDialogTitle>
            <AlertDialogDescription>
              연결된 강의와 아래 항목이 함께 삭제됩니다. 이 작업은 되돌릴 수 없습니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {courseDeleteTarget ? <div className="space-y-3 text-sm"><div className="rounded-lg border p-3"><p className="font-medium">연결 강의: {courseDeleteTarget.name}</p><p className="mt-1 text-muted-foreground">강사 {courseDeleteTarget.instructorName || "미지정"} · {courseDeleteTarget.cohort || "기수 미지정"}</p></div><Alert variant="destructive"><AlertTriangle /><AlertTitle>연결 항목을 확인해 주세요</AlertTitle><AlertDescription className="space-y-2"><p>릴스 진행 항목 {courseDeleteTarget.materials.length.toLocaleString("ko-KR")}개와 공개페이지 {courseDeleteTarget.documents.length.toLocaleString("ko-KR")}개가 연결되어 있습니다.</p>{courseDeleteTarget.documents.length ? <ul className="list-disc space-y-1 pl-5">{courseDeleteTarget.documents.map((document) => <li key={document.id}>{document.title} · {document.status === "published" ? "공개" : "비공개"}</li>)}</ul> : null}<p>공개페이지가 남아 있으면 먼저 해당 글을 삭제해야 강의를 삭제할 수 있습니다.</p></AlertDescription></Alert></div> : null}
          {courseDeleteError ? <Alert variant="destructive"><AlertDescription>{courseDeleteError}</AlertDescription></Alert> : null}
          <AlertDialogFooter><AlertDialogCancel disabled={deletingCourse}>취소</AlertDialogCancel><Button type="button" variant="destructive" disabled={deletingCourse || !courseDeleteTarget} onClick={() => void deleteCourse()}>{deletingCourse ? <Loader2 className="animate-spin" /> : <Trash2 />}{deletingCourse ? "삭제 중" : "강의 삭제"}</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={bulkFilmingDateDialogOpen} onOpenChange={(open) => { if (!savingBulkFilmingDate) setBulkFilmingDateDialogOpen(open); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>촬영 일정 일괄 변경</DialogTitle>
            <DialogDescription className="sr-only">선택한 인스타그램 콘텐츠의 촬영 일정을 한 번에 변경합니다.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveBulkFilmingDate(bulkFilmingDate); }}>
            <div className="space-y-2">
              <Label htmlFor="instagram-bulk-filming-date">촬영 일정</Label>
              <Input id="instagram-bulk-filming-date" type="date" value={bulkFilmingDate} disabled={savingBulkFilmingDate} onChange={(event) => setBulkFilmingDate(event.target.value)} />
              <p className="text-sm text-muted-foreground">선택한 {activeSelectedFilmingPositions.length.toLocaleString("ko-KR")}개 항목에 같은 날짜를 저장합니다. 촬영 완료 상태는 변경하지 않습니다.</p>
            </div>
            {selectedCompletedFilmingCount ? <Alert><AlertTriangle /><AlertDescription>선택 항목 중 촬영 완료 {selectedCompletedFilmingCount.toLocaleString("ko-KR")}건도 일정만 변경됩니다.</AlertDescription></Alert> : null}
            <DialogFooter className="sm:justify-between">
              <Button type="button" variant="destructive" disabled={savingBulkFilmingDate} onClick={() => void saveBulkFilmingDate("")}>일정 비우기</Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" disabled={savingBulkFilmingDate} onClick={() => setBulkFilmingDateDialogOpen(false)}>취소</Button>
                <Button type="submit" disabled={savingBulkFilmingDate || !bulkFilmingDate}>{savingBulkFilmingDate ? <Loader2 className="animate-spin" /> : <Save />}{savingBulkFilmingDate ? "저장 중" : "변경 저장"}</Button>
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={bulkTitleDialogOpen} onOpenChange={(open) => { if (!savingBulkTitles) setBulkTitleDialogOpen(open); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>제목 일괄입력</DialogTitle>
            <DialogDescription className="sr-only">줄마다 하나씩 입력한 제목을 번호 순서대로 저장합니다.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void saveBulkTitles(); }}>
            <div className="space-y-2">
              <Label htmlFor="instagram-bulk-titles">제목 목록</Label>
              <Textarea id="instagram-bulk-titles" rows={14} maxLength={100_500} value={bulkTitleText} disabled={savingBulkTitles} onChange={(event) => setBulkTitleText(event.target.value)} placeholder={"첫 번째 제목\n두 번째 제목\n세 번째 제목"} />
              <p className="text-sm text-muted-foreground">한 줄이 한 항목이며 1번부터 순서대로 저장됩니다. 입력한 줄만 기존 제목을 덮어씁니다.</p>
              <p className={bulkTitles.length > (selectedCourse?.materials.length ?? 0) || bulkTitles.some((title) => title.length > 200) ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                {bulkTitles.length.toLocaleString("ko-KR")}개 입력 · 최대 {(selectedCourse?.materials.length ?? 0).toLocaleString("ko-KR")}개 · 제목당 200자
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={savingBulkTitles} onClick={() => setBulkTitleDialogOpen(false)}>취소</Button>
              <Button type="submit" disabled={savingBulkTitles || !bulkTitlesValid}>{savingBulkTitles ? <Loader2 className="animate-spin" /> : <Save />}{savingBulkTitles ? "저장 중" : "일괄 저장"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={settingsDialogOpen} onOpenChange={(open) => { if (!savingSettings) setSettingsDialogOpen(open); }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>강의 진행 설정</DialogTitle>
            <DialogDescription className="sr-only">인스타그램 계정 링크와 전체·기획 완료·촬영 완료 건수를 설정합니다.</DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void saveInstagramSettings(); }}>
            <div className="space-y-2">
              <Label htmlFor="instagram-assignee">인스타그램 담당자</Label>
              <select id="instagram-assignee" className="h-10 w-full rounded-md border bg-background px-3 text-sm" disabled={savingSettings}
                value={settingsDraft.assigneeId} onChange={event => setSettingsDraft(current => ({ ...current, assigneeId: event.target.value }))}>
                <option value="">미지정</option>
                {selectedCourse?.instagramAssignee && !employees.some(employee => employee.id === selectedCourse.instagramAssignee?.id) &&
                  <option value={selectedCourse.instagramAssignee.id} disabled>{selectedCourse.instagramAssignee.name} (이전 담당자)</option>}
                {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="instagram-account-url">업로드 중인 계정 링크</Label>
              <Input id="instagram-account-url" type="url" maxLength={2048} placeholder="https://www.instagram.com/..." value={settingsDraft.accountUrl} disabled={savingSettings} onChange={(event) => setSettingsDraft((current) => ({ ...current, accountUrl: event.target.value }))} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="instagram-total-count">전체 진행 건수</Label>
                <GroupedNumberInput id="instagram-total-count" min={0} max={500} value={settingsDraft.totalCount} disabled={savingSettings} onValueChange={raw => setSettingsDraft((current) => ({ ...current, totalCount: raw }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instagram-planning-count">기획 완료 건수</Label>
                <GroupedNumberInput id="instagram-planning-count" min={0} max={500} value={settingsDraft.planningCompletedCount} disabled={savingSettings} onValueChange={raw => setSettingsDraft((current) => ({ ...current, planningCompletedCount: raw }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="instagram-filming-count">촬영 완료 건수</Label>
                <GroupedNumberInput id="instagram-filming-count" min={0} max={500} value={settingsDraft.filmingCompletedCount} disabled={savingSettings} onValueChange={raw => setSettingsDraft((current) => ({ ...current, filmingCompletedCount: raw }))} />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">완료 건수를 바꾸면 현재 완료 항목을 우선 유지하고 앞 번호부터 자동으로 맞춥니다. 저장된 내용이 있는 마지막 번호보다 전체 건수를 작게 줄일 수 없습니다. 표에 저장하지 않은 변경이 있으면 표를 먼저 저장해 주세요.</p>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={savingSettings} onClick={() => setSettingsDialogOpen(false)}>취소</Button>
              <Button type="submit" disabled={savingSettings || !settingsValid || materialChangeCount > 0}>
                {savingSettings ? <Loader2 className="animate-spin" /> : <Save />}
                설정 저장
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={blockedDialogOpen} onOpenChange={(open) => { if (!busy) setBlockedDialogOpen(open); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>차단 전화번호</DialogTitle>
            <DialogDescription className="sr-only">차단할 전화번호와 메모를 저장하고 기존 차단 전화번호를 관리합니다.</DialogDescription>
          </DialogHeader>
          {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
          <form className="grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)_auto]" onSubmit={(event) => { event.preventDefault(); void addBlockedPhone(); }}>
            <div className="space-y-2"><Label htmlFor="blocked-phone">전화번호</Label><Input id="blocked-phone" value={blockedPhone} onChange={(event) => setBlockedPhone(event.target.value)} placeholder="010-0000-0000" disabled={busy} autoFocus /></div>
            <div className="space-y-2"><Label htmlFor="blocked-memo">메모</Label><Input id="blocked-memo" value={blockedMemo} onChange={(event) => setBlockedMemo(event.target.value)} maxLength={500} disabled={busy} /></div>
            <Button className="self-end" type="submit" disabled={busy || !blockedPhone.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Save />}저장</Button>
          </form>
          <div className="rounded-lg border"><Table><TableHeader><TableRow><TableHead>전화번호</TableHead><TableHead>메모</TableHead><TableHead>등록일</TableHead><TableHead className="text-right">삭제</TableHead></TableRow></TableHeader><TableBody>{blockedPhones.map((item) => <TableRow key={item.id}><TableCell className="font-mono">{item.phone}</TableCell><TableCell>{item.memo || "-"}</TableCell><TableCell>{dateTime(item.createdAt)}</TableCell><TableCell className="text-right"><Button size="icon-sm" variant="ghost" aria-label="차단 전화번호 삭제" disabled={busy} onClick={() => void deleteBlockedPhone(item.id)}><Trash2 /></Button></TableCell></TableRow>)}</TableBody></Table>{!blockedPhones.length ? <div className="flex min-h-32 items-center justify-center text-sm text-muted-foreground">차단된 전화번호가 없습니다.</div> : null}</div>
        </DialogContent>
      </Dialog>
      <Dialog open={planningSheetOpen} onOpenChange={(open) => { if (!busy) setPlanningSheetOpen(open); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>기획시트</DialogTitle>
            <DialogDescription className="sr-only">선택한 강의의 기획시트 URL을 저장하거나 저장된 기획시트를 엽니다.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void savePlanningSheet(); }}>
            <div className="space-y-2">
              <Label htmlFor="planning-sheet-url">기획시트 URL</Label>
              <Input id="planning-sheet-url" type="url" value={planningSheetUrl} maxLength={2048} placeholder="https://docs.google.com/spreadsheets/..." disabled={busy} autoFocus onChange={(event) => setPlanningSheetUrl(event.target.value)} />
            </div>
            <DialogFooter className="sm:justify-between">
              <div>{selectedCourse?.planningSheetUrl ? <Button type="button" variant="outline" asChild><a href={selectedCourse.planningSheetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />기획시트 열기</a></Button> : null}</div>
              <div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => setPlanningSheetOpen(false)}>취소</Button><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Save />}저장</Button></div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {toast ? <ToastNotice message={toast.message} eventKey={toast.id} onDismiss={() => setToast(null)} /> : null}
    </div>
    </TooltipProvider>
    </>
  );
}
