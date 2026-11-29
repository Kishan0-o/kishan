"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "framer-motion";
import {
  X,
  Loader2,
  Lock,
  Check,
  Upload,
  Link2,
  Film,
  ArrowUp,
  ArrowDown,
  ArrowUpToLine,
  FolderKanban,
} from "lucide-react";
import type { VideoProject } from "@/types/videos";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  getStoredAdminPassword,
  setStoredAdminPassword,
  clearStoredAdminPassword,
} from "@/lib/admin-session";

const CATEGORY_OPTIONS = [
  "Featured",
  "UGC & DTC Ads",
  "Social Media",
  "A/B Testing",
  "Product Showcase",
  "Brand Promos",
];

const SOFTWARE_OPTIONS = [
  "Premiere Pro",
  "After Effects",
  "DaVinci Resolve",
  "Photoshop",
  "Illustrator",
  "Audition",
];

const CLIENT_PRESETS: { name: string; image: string }[] = [
  { name: "RaazMD", image: "/companies/RaazMD.png" },
  { name: "BetterAlt", image: "/companies/betteralt.png" },
  { name: "Milano Boutique", image: "/companies/milano.jpg" },
  { name: "Kanishka", image: "/companies/kanishka.jpg" },
  { name: "Pacific Italian Surfaces", image: "/companies/pacific-italian-surfaces.png" },
];

type Step = "password" | "form";
type ModalTab = "add" | "manage";
type SourceMode = "upload" | "link";

interface AddProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "";
  const total = Math.round(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function titleFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function extractVideoMetadata(
  file: File
): Promise<{ duration: string; posterBlob: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    let done = false;
    const finish = (duration: string, posterBlob: Blob | null) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      resolve({ duration, posterBlob });
    };

    const timer = setTimeout(() => finish("", null), 5000);

    video.onloadeddata = () => {
      const durStr = formatDuration(video.duration);
      const seekTo = Math.min(0.2, (video.duration || 0) * 0.1);
      video.currentTime = seekTo;

      video.onseeked = () => {
        clearTimeout(timer);
        try {
          const w = video.videoWidth || 720;
          const h = video.videoHeight || 1280;
          const scale = w > 720 ? 720 / w : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(w * scale);
          canvas.height = Math.round(h * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            finish(durStr, null);
            return;
          }
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => finish(durStr, blob),
            "image/jpeg",
            0.78
          );
        } catch {
          finish(durStr, null);
        }
      };
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish("", null);
    };
  });
}

function uploadWithProgress(
  url: string,
  fileOrBlob: Blob,
  contentType: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Content-Type", contentType);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload to Cloudflare R2."));
    xhr.send(fileOrBlob);
  });
}

export default function AddProjectModal({ isOpen, onClose }: AddProjectModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const getInitialStep = (): Step => {
    return getStoredAdminPassword() ? "form" : "password";
  };

  const [step, setStep] = useState<Step>(getInitialStep);
  const [modalTab, setModalTab] = useState<ModalTab>("add");
  const [sourceMode, setSourceMode] = useState<SourceMode>("upload");
  const [password, setPassword] = useState(() => getStoredAdminPassword() || "");
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [statusText, setStatusText] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [checkingPassword, setCheckingPassword] = useState(false);

  const [manageProjects, setManageProjects] = useState<VideoProject[]>([]);
  const [manageLoading, setManageLoading] = useState(false);
  const [manageSaving, setManageSaving] = useState(false);
  const [manageFilter, setManageFilter] = useState<string>("All");
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [manageDirty, setManageDirty] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);

  const [form, setForm] = useState({
    video_title: "",
    video_link: "",
    cover_image: "",
    video_description: "",
    client_name: "",
    client_image: "",
    category: ["UGC & DTC Ads"] as string[],
    duration: "",
    software_used: [] as string[],
    tags: "",
  });
  const [customCategory, setCustomCategory] = useState("");
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [customSoftware, setCustomSoftware] = useState("");
  const [extraSoftware, setExtraSoftware] = useState<string[]>([]);

  const handleClose = () => {
    if (submitting || manageSaving) return;
    setPasswordError("");
    onClose();
  };

  useEffect(() => {
    if (!isOpen || step !== "form" || modalTab !== "manage") return;
    let cancelled = false;
    setManageLoading(true);
    fetch("/api/projects/manage")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.projects)) {
          setManageProjects(data.projects);
          setManageDirty(false);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error("Failed to load projects.");
      })
      .finally(() => {
        if (!cancelled) setManageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, step, modalTab]);

  const filteredManageProjects = useMemo(() => {
    if (manageFilter === "All") return manageProjects;
    return manageProjects.filter((p) => p.category.includes(manageFilter));
  }, [manageProjects, manageFilter]);

  const moveProjectInManage = (id: string, direction: "up" | "down" | "top") => {
    setManageProjects((prev) => {
      const visibleIds =
        manageFilter === "All"
          ? prev.map((p) => p.id)
          : prev.filter((p) => p.category.includes(manageFilter)).map((p) => p.id);
      const visIdx = visibleIds.indexOf(id);
      if (visIdx === -1) return prev;

      let targetVisIdx = visIdx;
      if (direction === "up" && visIdx > 0) targetVisIdx = visIdx - 1;
      else if (direction === "down" && visIdx < visibleIds.length - 1)
        targetVisIdx = visIdx + 1;
      else if (direction === "top" && visIdx > 0) targetVisIdx = 0;
      else return prev;

      const globalFrom = prev.findIndex((p) => p.id === id);
      const targetId = visibleIds[targetVisIdx];
      const globalTo = prev.findIndex((p) => p.id === targetId);
      if (globalFrom === -1 || globalTo === -1) return prev;

      const next = [...prev];
      const [moved] = next.splice(globalFrom, 1);
      next.splice(globalTo, 0, moved);
      return next;
    });
    setManageDirty(true);
  };

  const toggleProjectCategoryInManage = (projectId: string, cat: string) => {
    setManageProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const has = p.category.includes(cat);
        if (has && p.category.length <= 1) {
          toast.error("Keep at least 1 category on each video.");
          return p;
        }
        return {
          ...p,
          category: has
            ? p.category.filter((c) => c !== cat)
            : [...p.category, cat],
        };
      })
    );
    setManageDirty(true);
  };

  const handleSaveManage = async () => {
    setManageSaving(true);
    try {
      const order = manageProjects.map((p) => p.id);
      const categoryOverrides: Record<string, string[]> = {};
      for (const p of manageProjects) {
        categoryOverrides[p.id] = p.category;
      }

      const res = await fetch("/api/projects/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, order, categoryOverrides }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 401) {
          clearStoredAdminPassword();
          setStep("password");
          setPasswordError("Incorrect password. Try again.");
        } else {
          toast.error(data.error || "Failed to save changes.");
        }
        return;
      }

      toast.success("Order & categories saved!");
      setManageDirty(false);
      router.refresh();
    } catch {
      toast.error("Couldn't reach the server. Try again.");
    } finally {
      setManageSaving(false);
    }
  };

  const handlePasswordCheck = async () => {
    if (!password.trim()) {
      setPasswordError("Enter your password.");
      return;
    }

    setCheckingPassword(true);
    setPasswordError("");

    try {
      const res = await fetch("/api/verify-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();

      if (!res.ok || !data.valid) {
        setPasswordError("Incorrect password.");
        setPassword("");
        return;
      }

      setStoredAdminPassword(password);
      setStep("form");
    } catch (err) {
      console.error(err);
      setPasswordError("Couldn't reach the server. Try again.");
    } finally {
      setCheckingPassword(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    setPosterBlob(null);

    if (!form.video_title.trim()) {
      setForm((prev) => ({
        ...prev,
        video_title: titleFromFilename(file.name),
      }));
    }

    const { duration, posterBlob: capturedPoster } = await extractVideoMetadata(file);
    if (capturedPoster) {
      setPosterBlob(capturedPoster);
    }
    if (duration) {
      setForm((prev) => ({
        ...prev,
        duration: prev.duration || duration,
      }));
    }
  };

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const selectClientPreset = (preset: { name: string; image: string }) => {
    setForm((prev) => ({
      ...prev,
      client_name: preset.name,
      client_image: preset.image,
    }));
  };

  const toggleCategory = (cat: string) => {
    setForm((prev) => {
      const has = prev.category.includes(cat);
      return {
        ...prev,
        category: has
          ? prev.category.filter((c) => c !== cat)
          : [...prev.category, cat],
      };
    });
  };

  const addCustomCategory = () => {
    const trimmed = customCategory.trim();
    if (!trimmed) return;
    if (!CATEGORY_OPTIONS.includes(trimmed) && !extraCategories.includes(trimmed)) {
      setExtraCategories((prev) => [...prev, trimmed]);
    }
    if (!form.category.includes(trimmed)) {
      setForm((prev) => ({ ...prev, category: [...prev.category, trimmed] }));
    }
    setCustomCategory("");
  };

  const toggleSoftware = (item: string) => {
    setForm((prev) => {
      const has = prev.software_used.includes(item);
      return {
        ...prev,
        software_used: has
          ? prev.software_used.filter((s) => s !== item)
          : [...prev.software_used, item],
      };
    });
  };

  const addCustomSoftware = () => {
    const trimmed = customSoftware.trim();
    if (!trimmed) return;
    if (!SOFTWARE_OPTIONS.includes(trimmed) && !extraSoftware.includes(trimmed)) {
      setExtraSoftware((prev) => [...prev, trimmed]);
    }
    if (!form.software_used.includes(trimmed)) {
      setForm((prev) => ({
        ...prev,
        software_used: [...prev.software_used, trimmed],
      }));
    }
    setCustomSoftware("");
  };

  const resetForm = () => {
    setForm({
      video_title: "",
      video_link: "",
      cover_image: "",
      video_description: "",
      client_name: "",
      client_image: "",
      category: ["UGC & DTC Ads"],
      duration: "",
      software_used: [],
      tags: "",
    });
    setSelectedFile(null);
    setPosterBlob(null);
    setUploadProgress(null);
    setStatusText("");
    setCustomCategory("");
    setExtraCategories([]);
    setCustomSoftware("");
    setExtraSoftware([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const requestPresignedUrl = async (
    filename: string,
    contentType: string,
    primaryCategory: string
  ) => {
    const res = await fetch("/api/r2-presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        password,
        filename,
        contentType,
        category: primaryCategory,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401) {
        clearStoredAdminPassword();
        setStep("password");
        setPasswordError("Incorrect password. Try again.");
      }
      throw new Error(data.error || "Failed to get upload URL.");
    }
    return data as { uploadUrl: string; publicUrl: string; key: string };
  };

  const handleSubmit = async () => {
    if (!form.video_title.trim()) {
      toast.error("Video title is required.");
      return;
    }
    if (form.category.length === 0) {
      toast.error("Select at least one category.");
      return;
    }

    if (sourceMode === "upload" && !selectedFile) {
      toast.error("Choose a video file to upload.");
      return;
    }
    if (sourceMode === "link" && !form.video_link.trim()) {
      toast.error("Paste a Cloudflare R2 or YouTube video link.");
      return;
    }

    setSubmitting(true);
    setUploadProgress(null);
    setStatusText("");

    try {
      let finalVideoLink = form.video_link.trim();
      let finalCoverImage = form.cover_image.trim();
      const primaryCategory = form.category[0] || "UGC & DTC Ads";

      if (sourceMode === "upload" && selectedFile) {
        const videoType = selectedFile.type || "video/mp4";
        setStatusText("Preparing Cloudflare R2 upload...");
        const videoPresign = await requestPresignedUrl(
          selectedFile.name,
          videoType,
          primaryCategory
        );

        setStatusText("Uploading video to Cloudflare R2...");
        setUploadProgress(0);
        await uploadWithProgress(
          videoPresign.uploadUrl,
          selectedFile,
          videoType,
          (pct) => setUploadProgress(pct)
        );
        finalVideoLink = videoPresign.publicUrl;

        if (posterBlob) {
          try {
            setStatusText("Uploading poster thumbnail...");
            const posterName = `${selectedFile.name.replace(/\.[^.]+$/, "")}.jpg`;
            const posterPresign = await requestPresignedUrl(
              posterName,
              "image/jpeg",
              primaryCategory
            );
            await uploadWithProgress(
              posterPresign.uploadUrl,
              posterBlob,
              "image/jpeg"
            );
            finalCoverImage = posterPresign.publicUrl;
          } catch (posterErr) {
            console.warn("Poster upload skipped:", posterErr);
          }
        }
      }

      setStatusText("Publishing to portfolio...");
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          video_link: finalVideoLink,
          cover_image: finalCoverImage,
          password,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 401) {
          clearStoredAdminPassword();
          setStep("password");
          setPasswordError("Incorrect password. Try again.");
        } else {
          toast.error(data.error || "Something went wrong.");
        }
        return;
      }

      toast.success("Video uploaded to Cloudflare R2 & published!");
      resetForm();
      handleClose();
      router.refresh();
    } catch (err) {
      console.error(err);
      toast.error(
        err instanceof Error ? err.message : "Upload failed. Try again."
      );
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
      setStatusText("");
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={handleClose}
        >
          <m.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full ${
              step === "form" && modalTab === "manage" ? "max-w-lg" : "max-w-md"
            } max-h-[85vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0a0a0a] p-6 shadow-2xl`}
          >
            <button
              onClick={handleClose}
              disabled={submitting || manageSaving}
              className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors disabled:opacity-40"
              aria-label="Close"
            >
              <X size={20} />
            </button>

            {step === "password" && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-white">
                  <Lock size={18} />
                  <h3 className="text-lg font-semibold">Admin Access</h3>
                </div>
                <p className="text-sm text-gray-400">
                  Enter your admin password to add a new project.
                </p>
                <Input
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handlePasswordCheck()}
                  autoFocus
                />
                {passwordError && (
                  <p className="text-sm text-red-400">{passwordError}</p>
                )}
                <Button
                  onClick={handlePasswordCheck}
                  disabled={checkingPassword}
                  className="w-full bg-white text-black hover:bg-gray-200"
                >
                  {checkingPassword ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Checking...
                    </>
                  ) : (
                    "Continue"
                  )}
                </Button>
              </div>
            )}

            {step === "form" && (
              <div className="space-y-4">
                {/* Top Modal Mode Tabs: Add Video vs Reorder & Move */}
                <div className="flex items-center gap-2 pr-8">
                  <button
                    type="button"
                    disabled={submitting || manageSaving}
                    onClick={() => setModalTab("add")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      modalTab === "add"
                        ? "bg-white text-black"
                        : "bg-white/5 text-gray-400 hover:text-white"
                    }`}
                  >
                    <Upload size={13} />
                    Add Video
                  </button>
                  <button
                    type="button"
                    disabled={submitting || manageSaving}
                    onClick={() => setModalTab("manage")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      modalTab === "manage"
                        ? "bg-white text-black"
                        : "bg-white/5 text-gray-400 hover:text-white"
                    }`}
                  >
                    <FolderKanban size={13} />
                    Reorder &amp; Move
                  </button>
                </div>

                {modalTab === "manage" ? (
                  <div className="space-y-3">
                    {/* Category Filter */}
                    <div className="flex flex-wrap gap-1.5">
                      {["All", ...CATEGORY_OPTIONS].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setManageFilter(cat)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                            manageFilter === cat
                              ? "bg-white text-black border-white"
                              : "bg-white/5 text-gray-400 border-white/10 hover:text-white"
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    {manageLoading ? (
                      <div className="py-12 text-center text-gray-400 text-sm flex items-center justify-center gap-2">
                        <Loader2 size={16} className="animate-spin" />
                        Loading videos...
                      </div>
                    ) : filteredManageProjects.length === 0 ? (
                      <div className="py-10 text-center text-gray-500 text-sm">
                        No videos in {manageFilter}.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                        {filteredManageProjects.map((proj, idx) => {
                          const catOpen = expandedCatId === proj.id;
                          return (
                            <div
                              key={proj.id}
                              className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2"
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="text-[11px] font-mono text-gray-500 w-5 text-center shrink-0">
                                  {idx + 1}
                                </span>
                                <div className="w-8 h-12 rounded-md overflow-hidden bg-black shrink-0 border border-white/10">
                                  {proj.cover_image &&
                                  (proj.cover_image.startsWith("/") ||
                                    proj.cover_image.startsWith("http")) ? (
                                    <img
                                      src={proj.cover_image}
                                      alt={proj.video_title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-gray-500">
                                      <Film size={14} />
                                    </div>
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-white truncate">
                                    {proj.video_title}
                                  </p>
                                  <p className="text-[10px] text-gray-400 truncate">
                                    {proj.client_name} · {proj.category.join(", ")}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    title="Move to top"
                                    disabled={idx === 0}
                                    onClick={() => moveProjectInManage(proj.id, "top")}
                                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowUpToLine size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    title="Move up"
                                    disabled={idx === 0}
                                    onClick={() => moveProjectInManage(proj.id, "up")}
                                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    title="Move down"
                                    disabled={idx === filteredManageProjects.length - 1}
                                    onClick={() => moveProjectInManage(proj.id, "down")}
                                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 disabled:opacity-25 cursor-pointer"
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCatId(catOpen ? null : proj.id)
                                    }
                                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                                      catOpen
                                        ? "bg-white text-black border-white"
                                        : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/15"
                                    }`}
                                  >
                                    Move
                                  </button>
                                </div>
                              </div>

                              {catOpen && (
                                <div className="pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                                  {CATEGORY_OPTIONS.map((cat) => {
                                    const active = proj.category.includes(cat);
                                    return (
                                      <button
                                        key={cat}
                                        type="button"
                                        onClick={() =>
                                          toggleProjectCategoryInManage(proj.id, cat)
                                        }
                                        className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                                          active
                                            ? "bg-white text-black border-white"
                                            : "bg-white/5 text-gray-400 border-white/10 hover:text-white"
                                        }`}
                                      >
                                        {active && <Check size={10} strokeWidth={3} />}
                                        {cat}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <Button
                      onClick={handleSaveManage}
                      disabled={manageSaving || !manageDirty}
                      className="w-full bg-white text-black hover:bg-gray-200 disabled:opacity-50"
                    >
                      {manageSaving ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving...
                        </>
                      ) : manageDirty ? (
                        "Save Order & Categories"
                      ) : (
                        "No Changes Yet"
                      )}
                    </Button>
                  </div>
                ) : (
                  <>
                <h3 className="text-lg font-semibold text-white">
                  Add New Project
                </h3>

                {/* Source Switcher: Direct R2 Upload vs Paste Link */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-white/5 border border-white/10">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setSourceMode("upload")}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all ${
                      sourceMode === "upload"
                        ? "bg-white text-black shadow"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    <Upload size={14} />
                    Upload Video
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setSourceMode("link")}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-all ${
                      sourceMode === "link"
                        ? "bg-white text-black shadow"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    <Link2 size={14} />
                    Paste Link
                  </button>
                </div>

                {sourceMode === "upload" ? (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-gray-200">
                      Video File (Uploads straight to Cloudflare R2) *
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                      onChange={handleFileChange}
                      disabled={submitting}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-2.5 px-4 py-4 rounded-xl border border-dashed border-white/20 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/40 text-sm text-gray-300 transition-colors cursor-pointer"
                    >
                      <Film size={18} className="text-blue-400 shrink-0" />
                      <span className="truncate">
                        {selectedFile
                          ? `${selectedFile.name} (${(
                              selectedFile.size /
                              (1024 * 1024)
                            ).toFixed(1)} MB)`
                          : "Tap to choose .mp4 / .mov video"}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-gray-200">
                        Video Link (Cloudflare R2 .mp4 or YouTube) *
                      </label>
                      <Input
                        placeholder="https://pub-...r2.dev/...mp4 or YouTube URL"
                        value={form.video_link}
                        onChange={(e) => updateField("video_link", e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-gray-200">
                        Cover Image URL (optional)
                      </label>
                      <Input
                        placeholder="Leave blank to auto-use video frame / YouTube thumb"
                        value={form.cover_image}
                        onChange={(e) => updateField("cover_image", e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-200">
                    Video Title *
                  </label>
                  <Input
                    placeholder="Project title"
                    value={form.video_title}
                    onChange={(e) => updateField("video_title", e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-200">Description</label>
                  <Textarea
                    placeholder="Short description (optional)"
                    value={form.video_description}
                    onChange={(e) =>
                      updateField("video_description", e.target.value)
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-200">
                    Client Brand
                  </label>
                  <div className="flex flex-wrap gap-1.5 pb-1">
                    {CLIENT_PRESETS.map((preset) => {
                      const active = form.client_name === preset.name;
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => selectClientPreset(preset)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                            active
                              ? "bg-white text-black border-white"
                              : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10"
                          }`}
                        >
                          {preset.name}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      placeholder="Client name"
                      value={form.client_name}
                      onChange={(e) =>
                        updateField("client_name", e.target.value)
                      }
                    />
                    <Input
                      placeholder="Duration (e.g. 0:45)"
                      value={form.duration}
                      onChange={(e) => updateField("duration", e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-200">Category *</label>
                  <div className="flex flex-wrap gap-2">
                    {[...CATEGORY_OPTIONS, ...extraCategories].map((cat) => {
                      const selected = form.category.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${
                            selected
                              ? "bg-white text-black border-white"
                              : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {selected && <Check size={12} strokeWidth={3} />}
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-500 pt-1">
                    {form.category.length > 0
                      ? `Selected: ${form.category.join(", ")}`
                      : "Nothing selected yet"}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Input
                      placeholder="Add a new category..."
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomCategory();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      onClick={addCustomCategory}
                      variant="outline"
                      className="shrink-0"
                    >
                      Add
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-200">
                    Software Used
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[...SOFTWARE_OPTIONS, ...extraSoftware].map((item) => {
                      const selected = form.software_used.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleSoftware(item)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all duration-200 ${
                            selected
                              ? "bg-white text-black border-white"
                              : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {selected && <Check size={12} strokeWidth={3} />}
                          {item}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-gray-500 pt-1">
                    {form.software_used.length > 0
                      ? `Selected: ${form.software_used.join(", ")}`
                      : "Nothing selected yet"}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Input
                      placeholder="Add software not listed..."
                      value={customSoftware}
                      onChange={(e) => setCustomSoftware(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomSoftware();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      onClick={addCustomSoftware}
                      variant="outline"
                      className="shrink-0"
                    >
                      Add
                    </Button>
                  </div>
                </div>

                {submitting && (
                  <div className="space-y-1.5">
                    {statusText && (
                      <div className="flex items-center justify-between text-xs text-gray-300">
                        <span>{statusText}</span>
                        {uploadProgress !== null && (
                          <span className="tabular-nums font-semibold">
                            {uploadProgress}%
                          </span>
                        )}
                      </div>
                    )}
                    {uploadProgress !== null && (
                      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-blue-500 transition-[width] duration-150"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}

                <Button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="w-full bg-white text-black hover:bg-gray-200"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      {uploadProgress !== null
                        ? `Uploading ${uploadProgress}%...`
                        : "Publishing..."}
                    </>
                  ) : sourceMode === "upload" ? (
                    "Upload to R2 & Publish"
                  ) : (
                    "Add Project"
                  )}
                </Button>
                  </>
                )}
              </div>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
