import { subscribe } from "@/lib/events";
import { getState } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    async start(controller) {
      const send = (chunk: string) => {
        controller.enqueue(encoder.encode(chunk));
      };
      try {
        const state = await getState();
        send(`data: ${JSON.stringify({ type: "hello", revision: state.revision })}\n\n`);
      } catch {
        send(`data: ${JSON.stringify({ type: "error" })}\n\n`);
      }
      const unsubscribe = subscribe(send);
      const heartbeat = setInterval(() => {
        try {
          send(": ping\n\n");
        } catch {
          cleanup();
        }
      }, 15000);
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      request.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
