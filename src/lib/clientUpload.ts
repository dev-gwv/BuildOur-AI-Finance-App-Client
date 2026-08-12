"use client";

import { extractText } from "unpdf";

/**
 * Sends a file straight from the browser to storage and returns the opaque name
 * to store on the record. Used for quotation decks, which are far larger than
 * the ~4.5 MB a serverless function can accept.
 *
 * The server hands back a URL that authorises exactly one upload to one path;
 * the bytes then go browser → Supabase without passing through the app.
 */
export async function uploadDirect(file: File): Promise<string> {
  const res = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType: file.type }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Could not start the upload");

  // Supabase's signed upload endpoint takes the file as multipart under an
  // empty field name, the same shape its own client library sends.
  const form = new FormData();
  form.append("cacheControl", "3600");
  form.append("", file);

  const put = await fetch(data.signedUrl, { method: "PUT", body: form });
  if (!put.ok) throw new Error("The upload failed. Check your connection and try again.");

  return data.name as string;
}

/** Reads a PDF's text in the browser, so the file itself never has to be uploaded to be parsed. */
export async function extractPdfTextInBrowser(file: File): Promise<string> {
  const { text } = await extractText(new Uint8Array(await file.arrayBuffer()), { mergePages: true });
  return text.replace(/\s+/g, " ");
}

/**
 * OCRs a payment screenshot in the browser. Tesseract is loaded on demand —
 * it pulls down a few MB of worker and language data, which shouldn't be paid
 * for by everyone who merely opens an invoice.
 */
export async function readImageTextInBrowser(file: File): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
