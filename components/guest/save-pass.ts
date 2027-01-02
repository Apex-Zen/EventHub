import { createQrMatrix } from "@/components/shared/qr-code";
import type { formatInvitation } from "@/lib/guest";

export async function savePass(event: ReturnType<typeof formatInvitation> & { pass: string }) {
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 1260;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const theme = getComputedStyle(document.documentElement);
  const token = (name: string) => theme.getPropertyValue(name).trim();
  const body = token("--font-poppins");
  const heading = token("--font-playfair-display");
  await Promise.all([
    document.fonts.load(`700 56px ${heading}`, event.guest),
    document.fonts.load(`700 34px ${body}`),
    document.fonts.load(`400 38px ${body}`, event.title + event.guest + event.venue + event.town + event.gate),
  ]);
  ctx.fillStyle = token("--color-primary-tint");
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = token("--color-primary-pressed");
  ctx.textAlign = "center";
  ctx.font = `700 34px ${body}`;
  ctx.fillText("EVENTHUB  /  ENTRY PASS", 450, 80);
  ctx.font = `700 56px ${heading}`;
  ctx.fillText(event.guest, 450, 165, 820);
  ctx.font = `38px ${body}`;
  ctx.fillText(event.title, 450, 226, 820);
  const matrix = createQrMatrix(event.pass);
  const scale = Math.floor(840 / (matrix.length + 8));
  const offset = (900 - matrix.length * scale) / 2;
  ctx.fillStyle = token("--color-ink");
  matrix.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) ctx.fillRect(offset + x * scale, 640 + (y - matrix.length / 2) * scale, scale, scale);
  }));
  ctx.font = `36px ${body}`;
  ctx.fillText(event.pass, 450, 1050);
  ctx.font = `34px ${body}`;
  ctx.fillText(`${event.date}, ${event.time}`, 450, 1130);
  ctx.fillText(`${event.venue}, ${event.town} · ${event.gate}`, 450, 1190, 820);
  const link = document.createElement("a");
  link.download = `${event.pass}.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}
