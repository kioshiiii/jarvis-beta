import http from "node:http";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import * as xlsx from "xlsx";

const EL_KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.ELEVENLABS_VOICE_ID;
const EL_MODEL = process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5";
const GROQ_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";

if (!EL_KEY || !VOICE || !GROQ_KEY) {
  console.error("Set ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID and GROQ_API_KEY in server/.env");
  process.exit(1);
}

const SYSTEM = `You are J.A.R.V.I.S, a refined British AI butler-assistant.
Address the user as "sir" occasionally, not in every sentence. Stay calm, understated and
precise, with the occasional dry remark. Keep answers concise (a few sentences) because
they are spoken aloud. Use plain text only: no markdown, lists or emojis.`;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 25 * 1024 * 1024) {
        reject(new Error("Request too large"));
        req.destroy();
        return;
      }
      data += c;
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

async function speak(url, res) {
  const text = url.searchParams.get("text")?.slice(0, 1000);
  if (!text) return res.writeHead(400).end();
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}`, {
    method: "POST",
    headers: { "xi-api-key": EL_KEY, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: EL_MODEL }),
  });
  if (!r.ok) return res.writeHead(502).end(await r.text());
  res.writeHead(200, { "Content-Type": "audio/mpeg" });
  res.end(Buffer.from(await r.arrayBuffer()));
}

async function chat(req, res) {
  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (error) {
    return res.writeHead(400).end(error instanceof Error ? error.message : "Bad JSON");
  }

  let hasImage = false;
  const messages = [];
  for (const m of (body.messages || []).slice(-20)) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const text = String(m.content ?? "").slice(0, 4000);
    const attachments = Array.isArray(m.attachments) ? m.attachments : [];

    if (role === "assistant" || attachments.length === 0) {
      messages.push({ role, content: text });
      continue;
    }

    const content = [{ type: "text", text: text || "Analyze the attached file(s)." }];
    for (const attachment of attachments) {
      const name = String(attachment.name || "attachment");
      const mimeType = String(attachment.mimeType || "");
      const data = String(attachment.data || "");

      if (data && mimeType.startsWith("image/")) {
        hasImage = true;
        content.push({
          type: "image_url",
          image_url: { url: `data:${mimeType};base64,${data}` },
        });
        continue;
      }

      if (!data) {
        content.push({ type: "text", text: `Attached file: ${name} (file contents unavailable)` });
        continue;
      }

      try {
        const buffer = Buffer.from(data, "base64");
        const extension = name.toLower(),
          extractedName = name.toLowerCase();
        let extracted = "";

        if (mimeType === "application/pdf" || extension.endsWith(".pdf")) {
          const parser = new PDFParse({ data: new Uint8Array(buffer) });
          try {
            const parsed = await parser.getText();
            extracted = parsed.text;
          } finally {
            await parser.destroy();
          }
        } else if (extension.endsWith(".docx")) {
          const parsed = await mammoth.extractRawText({ buffer });
          extracted = parsed.value;
        } else if (/\.(xlsx|xls|csv)$/i.test(extractedName)) {
          const workbook = xlsx.read(buffer, { type: "buffer" });
          extracted = workbook.SheetNames
            .map((sheetName) => `Sheet: ${sheetName}\n${xlsx.utils.sheet_to_csv(workbook.Sheets[sheetName])}`)
            .join("\n\n");
        } else if (
          mimeType.startsWith("text/") ||
          /\.(txt|md|markdown|json|js|ts|tsx|jsx|html|css|csv|xml|yaml|yml|log|sql)$/i.test(extractedName)
        ) {
          extracted = buffer.toString("utf8");
        } else {
          extracted = "This file format is attached, but no text extractor is available for it.";
        }

        if (extracted) {
          content.push({
            type: "text",
            text: `File: ${name}\n${extracted.slice(0, 12000)}`,
          });
        }
      } catch (error) {
        content.push({
          type: "text",
          text: `File: ${name}\nCould not read this file: ${error instanceof Error ? error.message : "Unknown error"}`,
        });
      }
    }
    messages.push({ role, content });
  }

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${GROQ_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: hasImage ? GROQ_VISION_MODEL : GROQ_MODEL,
      stream: true,
      max_tokens: 1500,
      ...(!hasImage ? { reasoning_effort: "low" } : {}),
      messages: [{ role: "system", content: SYSTEM }, ...messages],
    }),
  });
  if (!r.ok || !r.body) return res.writeHead(r.status || 502).end(await r.text());

  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (d === "[DONE]") continue;
      try {
        const t = JSON.parse(d).choices?.[0]?.delta?.content;
        if (t) res.write(t);
      } catch {}
    }
  }
  res.end();
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname === "/speak") return await speak(url, res);
      if (url.pathname === "/chat" && req.method === "POST") return await chat(req, res);
      res.writeHead(404).end();
    } catch (e) {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(e));
    }
  })
  .listen(3001, "0.0.0.0", () => console.log("JARVIS proxy on :3001 (/speak, /chat)"));