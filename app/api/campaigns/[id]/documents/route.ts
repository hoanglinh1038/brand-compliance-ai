import { NextResponse } from "next/server";
import { route } from "@/lib/api/errors";
import { addGuideline, listDocuments } from "@/lib/services/documents";

type Params = { id: string };

/** GET /api/campaigns/:id/documents — member (P5) */
export const GET = route<Params>(async (_req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await listDocuments(id));
});

/** POST /api/campaigns/:id/documents — admin (P3). multipart: file (PDF), kind */
export const POST = route<Params>(async (req, { params }) => {
  const { id } = await params;
  const result = await addGuideline(id, await req.formData());
  return NextResponse.json({ id: result.id, pages: result.pages, extracted_chars: result.chars }, { status: 201 });
});
