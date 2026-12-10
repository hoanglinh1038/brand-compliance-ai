// TEMPORARY dev-only helper: saves a self-contained HTML snapshot of a page to .captures/ for importing into Figma.
// Delete this file after the Figma update. Disabled outside `next dev`.
import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function POST(req: Request) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "not found" }, { status: 404 });
  const name = (new URL(req.url).searchParams.get("name") ?? "page").replace(/[^a-z0-9-]/gi, "-").slice(0, 60);
  const html = await req.text();
  const dir = join(process.cwd(), ".captures");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${name}.html`), html, "utf8");
  return NextResponse.json({ saved: `${name}.html`, bytes: html.length });
}
