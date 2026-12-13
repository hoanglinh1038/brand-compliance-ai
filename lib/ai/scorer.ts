/**
 * Chấm một artwork qua 3 check (7.4–7.6), áp chốt chặn (7.7–7.8), trả kết quả kèm dấu vết AI (7.9).
 * Dùng chung cho worker và script chạy bộ asset mẫu (7.10).
 */
import { CHECKS, aggregate, type CheckType, type Verdict } from "@/lib/scoring";
import { buildSystemPrompt, buildUserText, PROMPT_VERSION } from "./prompts";
import { postprocess, type FinalResult } from "./postprocess";
import { CALL_TIMEOUT_MS, getProvider, type ArtworkFile, type ScoringProvider } from "./provider";

export type CheckRecord = FinalResult & {
  model_version: string;
  prompt_version: string;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number;
  raw_response: unknown;
};

export type ScoringContext = { allowedLogos: string[]; guidelineText: string | null };

/** Bảo đảm một lần gọi không bao giờ treo worker, kể cả khi SDK không tự huỷ (kịch bản #17). */
export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label}: timed out after ${ms}ms`)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

export async function scoreArtwork(
  file: ArtworkFile,
  ctx: ScoringContext,
  onProgress?: (doneChecks: number, check: CheckType) => Promise<void> | void,
  provider: ScoringProvider = getProvider(),
): Promise<{ results: CheckRecord[]; overall: Verdict | null }> {
  // The three checks are independent, so they run in parallel: a live model takes about as long as the slowest
  // check instead of the sum of all three, which keeps one job inside a serverless time limit.
  // Progress counts finished checks (0, 1, 2) for the "check x of 3" display; results stay in CHECKS order.
  let done = 0;
  await onProgress?.(0, CHECKS[0]);
  const results: CheckRecord[] = await Promise.all(
    CHECKS.map(async (check) => {
      const system = buildSystemPrompt({ check, campaignAllowedLogos: ctx.allowedLogos, guidelineText: ctx.guidelineText });
      const res = await withTimeout(
        provider.score({ check, system, userText: buildUserText(check, file.name), file }),
        CALL_TIMEOUT_MS + 5_000,
        `${check} check`,
      );
      const final = postprocess(check, res.output, { guidelineText: ctx.guidelineText });
      done += 1;
      if (done < CHECKS.length) await onProgress?.(done, check);
      return {
        ...final,
        model_version: res.model_version,
        prompt_version: PROMPT_VERSION,
        input_tokens: res.input_tokens,
        output_tokens: res.output_tokens,
        latency_ms: res.latency_ms,
        raw_response: { ...(res.raw as object), artwork_text: res.output.artwork_text, model_score: res.output.score },
      };
    }),
  );
  return { results, overall: aggregate(results.map((r) => r.verdict)) };
}
