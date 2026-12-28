// Single page, fixed font. Escape all database values before PDF serialization.
export function receipt(
  number: string,
  fields: Record<string, string | number>,
) {
  const lines = [
    "EventHub   /   Payment receipt",
    number,
    "",
    ...Object.entries(fields).flatMap(
      ([k, v]) =>
        (k + "    " + v).replace(/[^ -~]/g, "?").match(/.{1,79}/g) ?? [],
    ),
  ];
  const stream =
    "0.15 0.4 0.4 rg 0 760 612 32 re f\nBT /F 11 Tf 40 720 Td 16 TL\n" +
    lines
      .map((line) => "(" + line.replace(/[()\\]/g, "\\$&") + ") Tj T*")
      .join("\n") +
    "\nET\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream",
  ];
  let pdf = "%PDF-1.4\n",
    xref = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((o, i) => {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += i + 1 + " 0 obj\n" + o + "\nendobj\n";
  });
  return (
    pdf +
    xref +
    "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" +
    pdf.length +
    "\n%%EOF"
  );
}
