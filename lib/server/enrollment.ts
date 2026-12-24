import { createCipheriv, randomBytes } from "node:crypto";
import { AppError } from "./errors";
import { isRecord, requireNonEmptyString as field } from "./validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const categories = new Map(
  Object.entries({
    Photography: "Photography & Videography",
    Catering: "Catering",
    Decoration: "Decoration & Floral",
    "Sound and lighting": "Entertainment",
    Venue: "Venues",
    Cake: "Cake",
    Transport: "Logistics & Rentals",
    Other: "Other",
  }),
);

function invalid(message: string): never {
  throw new AppError(message, 400, "VALIDATION_ERROR");
}

function encrypt(evidence: object) {
  const key = process.env.VENDOR_EVIDENCE_KEY ?? "";
  if (!/^[a-f0-9]{64}$/i.test(key))
    throw new AppError("Vendor registration is not configured.", 503);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(evidence)),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), data]
    .map((b) => b.toString("base64"))
    .join(".");
}

function documentData(value: unknown) {
  if (!isRecord(value) || typeof value.dataBase64 !== "string")
    invalid("Invalid document.");
  const bytes = Buffer.from(value.dataBase64, "base64");
  const header = bytes.subarray(0, 8).toString("hex");
  const type = header.startsWith("ffd8ff")
    ? "image/jpeg"
    : header === "89504e470d0a1a0a"
      ? "image/png"
      : header.startsWith("255044462d")
        ? "application/pdf"
        : null;
  if (
    !type ||
    bytes.length > 5 * 1024 * 1024 ||
    bytes.toString("base64") !== value.dataBase64
  )
    invalid("Upload a JPG, PNG or PDF up to 5 MB.");
  return { type, dataBase64: value.dataBase64 };
}

export function enrollment(body: Record<string, unknown>) {
  const role = field(body.role, "role").toLowerCase();
  if (role !== "client" && role !== "vendor")
    invalid("Choose Client or Vendor.");
  if (
    body[role === "vendor" ? "acceptedVendorTerms" : "acceptedClientTerms"] !==
    true
  )
    invalid("Accept the account terms.");
  const name = field(
    body.fullName ??
      [
        field(body.firstName, "firstName"),
        field(body.lastName, "lastName"),
      ].join(" "),
    "fullName",
  );
  const vendor = isRecord(body.vendorProfile) ? body.vendorProfile : body;
  const phone = field(
    body.phoneNumber ?? vendor.phoneNumber,
    "phoneNumber",
    50,
  );
  if (
    !/^\+?[\d ()-]+$/.test(phone) ||
    !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))
  )
    invalid("Invalid phone number.");
  const username = body.username
    ? field(body.username, "username", 24).toLowerCase()
    : null;
  if (username && !/^[a-z0-9._-]{3,24}$/.test(username))
    invalid("Invalid username.");
  const base = {
    p_username: username,
    p_role: role,
    p_name: name,
    p_phone: phone,
  };
  if (role === "client")
    return { ...base, p_business: null, p_category: null, p_evidence: null };
  const category = categories.get(
    field(vendor.serviceCategory, "serviceCategory"),
  );
  if (!category) invalid("Unknown service category.");
  const businessRegistrationNumber = field(
    vendor.businessRegistrationNumber,
    "businessRegistrationNumber",
    100,
  );
  const nicNumber = vendor.nicNumber
    ? field(vendor.nicNumber, "nicNumber", 50)
    : undefined;
  const document = vendor.identityDocument
    ? documentData(vendor.identityDocument)
    : undefined;
  if (!nicNumber && !document)
    invalid("Provide your NIC number or identity document.");
  return {
    ...base,
    p_business: field(vendor.businessName ?? name, "businessName"),
    p_category: category,
    p_evidence: encrypt({ businessRegistrationNumber, nicNumber, document }),
  };
}

export async function enroll(uid: string, body: Record<string, unknown>) {
  const { error } = await createAdminSupabaseClient().rpc("enroll_account", {
    p_uid: uid,
    ...enrollment(body),
  });
  if (error?.code === "23505")
    throw new AppError("Account or username already exists.", 409, "CONFLICT");
  if (error) throw new AppError("Account setup failed. Please retry.");
}
