import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { getMergedProjects } from "@/lib/helper";
import { saveProjectOrder, saveCategoryOverrides } from "@/lib/kv";

export async function GET() {
  try {
    const projects = await getMergedProjects();
    return NextResponse.json({ projects });
  } catch (error) {
    console.error("Failed to fetch projects for management:", error);
    return NextResponse.json(
      { error: "Failed to load projects." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { password, order, categoryOverrides } = body;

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

    if (Array.isArray(order)) {
      await saveProjectOrder(order);
    }

    if (categoryOverrides && typeof categoryOverrides === "object") {
      await saveCategoryOverrides(categoryOverrides);
    }

    revalidatePath("/");
    revalidatePath("/project/[id]", "page");

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to save project order/categories:", error);
    const msg =
      error instanceof Error
        ? error.message
        : "Something went wrong while saving changes.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
