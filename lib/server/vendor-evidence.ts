import { createDecipheriv } from "node:crypto";
import { AppError } from "@/lib/server/errors";

export interface VendorEvidenceDocument {
  contentType: "image/jpeg" | "image/png" | "application/pdf";
  bytes: Buffer;
}

export interface VendorRegistrationEvidence {
  businessRegistrationNumber: string;
  maskedNicNumber: string | null;
  document: VendorEvidenceDocument | null;
}

export function decryptVendorEvidence(
  encryptedEvidence: string,
): VendorRegistrationEvidence {
  const key = process.env.VENDOR_EVIDENCE_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(key)) {
    throw new AppError("Vendor registration evidence is not configured.", 503);
  }

  try {
    const parts = encryptedEvidence.split(".");
    if (parts.length !== 3 || parts.some((part) => !part)) {
      throw new Error("Invalid evidence envelope.");
    }
    const [encodedIv, encodedTag, encodedData] = parts;
    const iv = Buffer.from(encodedIv, "base64");
    const tag = Buffer.from(encodedTag, "base64");
    const data = Buffer.from(encodedData, "base64");
    if (
      iv.length !== 12 ||
      tag.length !== 16 ||
      data.length > 7_000_000 ||
      iv.toString("base64") !== encodedIv ||
      tag.toString("base64") !== encodedTag ||
      data.toString("base64") !== encodedData
    ) {
      throw new Error("Invalid evidence envelope.");
    }

    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
    decipher.setAuthTag(tag);
    const evidence = JSON.parse(
      Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8"),
    ) as {
      businessRegistrationNumber?: unknown;
      nicNumber?: unknown;
      document?: { type?: unknown; dataBase64?: unknown };
    };
    if (
      typeof evidence.businessRegistrationNumber !== "string" ||
      !evidence.businessRegistrationNumber.trim() ||
      (evidence.nicNumber !== undefined && typeof evidence.nicNumber !== "string")
    ) {
      throw new Error("Invalid vendor registration evidence.");
    }

    const document = evidence.document;
    let decodedDocument: VendorEvidenceDocument | null = null;
    if (document !== undefined) {
      if (
        typeof document.type !== "string" ||
        !["image/jpeg", "image/png", "application/pdf"].includes(document.type) ||
        typeof document.dataBase64 !== "string"
      ) {
        throw new Error("Invalid vendor document.");
      }

      const bytes = Buffer.from(document.dataBase64, "base64");
      if (
        bytes.length === 0 ||
        bytes.length > 5 * 1024 * 1024 ||
        bytes.toString("base64") !== document.dataBase64
      ) {
        throw new Error("Invalid vendor document.");
      }
      decodedDocument = {
        contentType: document.type as VendorEvidenceDocument["contentType"],
        bytes,
      };
    }

    return {
      businessRegistrationNumber: evidence.businessRegistrationNumber,
      maskedNicNumber:
        typeof evidence.nicNumber === "string"
          ? `****${evidence.nicNumber.slice(-4)}`
          : null,
      document: decodedDocument,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Vendor registration evidence could not be decrypted.", 500);
  }
}

