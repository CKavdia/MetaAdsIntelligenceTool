import { NextResponse } from "next/server";
import { answerQuestion } from "@/lib/analyst";
import { ensureDataset } from "@/lib/data";

export async function POST(req: Request) {
  try {
    await ensureDataset();
    const body = (await req.json()) as { question?: string };
    const reply = answerQuestion(String(body.question ?? ""));
    return NextResponse.json(reply);
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
