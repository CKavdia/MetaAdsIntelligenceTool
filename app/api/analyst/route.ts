import { NextResponse } from "next/server";
import { answerQuestion } from "@/lib/analyst";
import { answerWithLLM } from "@/lib/ai/analyst";
import { hasLLM } from "@/lib/ai/config";
import { ensureDataset } from "@/lib/data";

export async function POST(req: Request) {
  try {
    await ensureDataset();
    const body = (await req.json()) as { question?: string };
    const question = String(body.question ?? "");
    if (hasLLM()) {
      try {
        const reply = await answerWithLLM(question);
        return NextResponse.json({ ...reply, source: "llm" });
      } catch (e) {
        // AI path failed — keep the app answering from verified rules.
        const reply = answerQuestion(question);
        return NextResponse.json({
          ...reply,
          source: "rules",
          error: `AI call failed, answered by rule analyst (${String(e).slice(0, 160)})`,
        });
      }
    }
    return NextResponse.json({ ...answerQuestion(question), source: "rules" });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
