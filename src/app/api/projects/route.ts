import { NextResponse } from "next/server";
import { createProject, errorMessage, errorStatus } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { name?: unknown };
    const project = await createProject(body.name);
    return NextResponse.json(project, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: errorStatus(error) });
  }
}
