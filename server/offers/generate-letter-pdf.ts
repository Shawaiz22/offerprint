import "server-only";
import { getEnv } from "@/lib/env";
import { formatInr, formatLpa } from "@/lib/format";

export interface GenerateOfferPdfInput {
  code: string;
  verifyToken: string;
  issuerName: string;
  issuerDomain: string;
  candidateName: string;
  candidateEmail: string;
  role: string;
  location: string | null;
  annualCtc: number;
  annualFixed: number;
  annualVariable: number | null;
  offerDate: string;
  joiningDate: string | null;
  expiresOn: string | null;
}

/** Generates an official Offerprint offer letter PDF with the offer code and verification QR code. */
export async function generateOfferLetterPdf(input: GenerateOfferPdfInput): Promise<Buffer> {
  const [{ PDFDocument, StandardFonts, rgb }, QRCode] = await Promise.all([
    import("pdf-lib"),
    import("qrcode"),
  ]);

  const env = getEnv();
  const verifyUrl = `${env.APP_URL.replace(/\/$/, "")}/verify/${input.verifyToken}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 160 });
  const qrPngBytes = Buffer.from(qrDataUrl.split(",")[1] ?? "", "base64");

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const qrImage = await pdf.embedPng(qrPngBytes);

  const ink = rgb(0.09, 0.13, 0.17);
  const muted = rgb(0.33, 0.38, 0.42);

  page.drawText(input.issuerName, { x: 56, y: 770, size: 18, font: bold, color: ink });
  page.drawText(`Verified domain: ${input.issuerDomain}`, {
    x: 56,
    y: 750,
    size: 10,
    font,
    color: muted,
  });

  page.drawImage(qrImage, { x: 445, y: 690, width: 94, height: 94 });
  page.drawText(`Offer code: ${input.code}`, { x: 56, y: 715, size: 11, font: bold, color: ink });
  page.drawText(`Offer date: ${input.offerDate}`, { x: 56, y: 698, size: 10, font, color: muted });

  const bodyLines = [
    `Dear ${input.candidateName},`,
    "",
    `We are pleased to offer you the position of ${input.role}${input.location ? ` in ${input.location}` : ""} at ${input.issuerName}.`,
    "",
    "Compensation summary (annual):",
    `  Annual CTC: ${formatInr(input.annualCtc)} (${formatLpa(input.annualCtc)})`,
    `  Annual Fixed: ${formatInr(input.annualFixed)}`,
    `  Annual Variable: ${formatInr(input.annualVariable ?? 0)}`,
    "",
    `Joining date: ${input.joiningDate ?? "To be confirmed"}`,
    `Offer valid until: ${input.expiresOn ?? "Not specified"}`,
    "",
    "This offer is digitally signed on Offerprint.",
    `Verify authenticity by scanning the QR code or visiting:`,
    verifyUrl,
  ];

  let y = 650;
  for (const line of bodyLines) {
    page.drawText(line, { x: 56, y, size: 11, font, color: ink });
    y -= 20;
  }

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
