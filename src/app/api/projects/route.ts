import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { addExtraProject, getExtraProjects, deleteProjectEverywhere } from "@/lib/kv";
import { extractYouTubeId } from "@/lib/helper";
import type { VideoProject } from "@/types/videos";

function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isDirectVideoUrl(url: string): boolean {
  return (
    url.startsWith("/") ||
    /\.(mp4|mov|webm|m4v)(\?.*)?$/i.test(url) ||
    url.includes(".r2.dev/")
  );
}

export async function GET() {
  try {
    const projects = await getExtraProjects();
    return NextResponse.json({ projects });
  } catch (error) {
    console.error("Failed to fetch extra projects:", error);
    return NextResponse.json(
      { error: "Failed to fetch projects" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      password,
      video_title,
      video_link,
      cover_image,
      video_description,
      client_name,
      client_image,
      category,
      duration,
      software_used,
      tags,
    } = body;

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return NextResponse.json(
        { error: "ADMIN_PASSWORD is not set on the server." },
        { status: 500 }
      );
    }
    if (!password || password !== adminPassword) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
    }

    if (!video_title || !video_link) {
      return NextResponse.json(
        { error: "Video title and video link are required." },
        { status: 400 }
      );
    }

    const youtubeId = extractYouTubeId(video_link);
    const isDirect = isDirectVideoUrl(video_link);

    if (!youtubeId && !isDirect) {
      return NextResponse.json(
        { error: "Provide a valid Cloudflare R2 / MP4 video link or YouTube link." },
        { status: 400 }
      );
    }

    const projectId =
      youtubeId || `${slugifyId(video_title) || "video"}-${Date.now().toString(36)}`;

    const resolvedCover =
      typeof cover_image === "string" && cover_image.trim()
        ? cover_image.trim()
        : youtubeId || "";

    const newProject: VideoProject = {
      id: projectId,
      video_title,
      video_description: video_description || "",
      tags: Array.isArray(tags)
        ? tags
        : typeof tags === "string" && tags.trim()
        ? tags.split(",").map((t: string) => t.trim())
        : [],
      cover_image: resolvedCover,
      publish_date: new Date().toISOString().split("T")[0],
      client_name: client_name || "Personal Project",
      client_image: client_image || "/companies/RaazMD.png",
      client_feedback: "",
      video_link,
      project_images: [],
      category: Array.isArray(category) && category.length > 0
        ? category
        : typeof category === "string" && category.trim()
        ? category.split(",").map((c: string) => c.trim())
        : ["UGC & DTC Ads"],
      duration: duration || undefined,
      software_used: Array.isArray(software_used)
        ? software_used
        : typeof software_used === "string" && software_used.trim()
        ? software_used.split(",").map((s: string) => s.trim())
        : undefined,
    };

    const updated = await addExtraProject(newProject);
    revalidatePath("/");
    revalidatePath(`/project/${newProject.id}`);

    return NextResponse.json({ success: true, project: newProject, total: updated.length });
  } catch (error) {
    console.error("Failed to add project:", error);
    return NextResponse.json(
      { error: "Something went wrong while adding the project." },
      { status: 500 }
    );
  }
}

// DELETE: remove a project (works for both "+"-button-added projects and
// original built-in ones). Requires the correct admin password.
export async function DELETE(req: NextRequest) {
  try {
    const { password, id } = await req.json();

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword) {
      return NextResponse.json(
        { error: "ADMIN_PASSWORD is not set on the server." },
        { status: 500 }
      );
    }
    if (!password || password !== adminPassword) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 401 });
    }

    if (!id) {
      return NextResponse.json({ error: "Missing project id." }, { status: 400 });
    }

    await deleteProjectEverywhere(id);
    revalidatePath("/");
    revalidatePath(`/project/${id}`);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete project:", error);
    return NextResponse.json(
      { error: "Something went wrong while deleting the project." },
      { status: 500 }
    );
  }
}
