import { NextResponse } from "next/server";
import { getSessionContext } from "@/server/auth/guards";

/** Generates a downloadable authorization letter PDF template for organization verification. */
export async function GET(request: Request) {
  const session = await getSessionContext();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const domain = (url.searchParams.get("domain") || "your-company.com").slice(0, 120);
  const orgName = (url.searchParams.get("org") || "Organization Name").slice(0, 200);

  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const lines = [
    { text: "AUTHORIZATION LETTER FOR OFFERPRINT", size: 15, isBold: true, y: 760 },
    { text: "[Print on official company letterhead]", size: 10, isBold: false, y: 735 },
    { text: `Date: ${new Date().toISOString().slice(0, 10)}`, size: 11, isBold: false, y: 700 },
    { text: "To: Offerprint Platform Verification Team", size: 11, isBold: false, y: 675 },
    {
      text: `Subject: Authorization to administer ${orgName} (${domain}) on Offerprint`,
      size: 11,
      isBold: true,
      y: 645,
    },
    {
      text: `We hereby authorize ${session.user.name} (${session.user.email})`,
      size: 11,
      isBold: false,
      y: 605,
    },
    {
      text: `to register, verify, and manage ${orgName} and domain ${domain} on Offerprint,`,
      size: 11,
      isBold: false,
      y: 587,
    },
    {
      text: "including issuing and verifying official recruitment offer letters.",
      size: 11,
      isBold: false,
      y: 569,
    },
    { text: "Authorized Signatory (Director / Partner / Registrar):", size: 11, isBold: true, y: 510 },
    { text: "Name: _______________________________________", size: 11, isBold: false, y: 482 },
    { text: "Designation: _________________________________", size: 11, isBold: false, y: 458 },
    { text: "DIN / ID (optional): ___________________________", size: 11, isBold: false, y: 434 },
    { text: "Signature & Company Stamp: ____________________", size: 11, isBold: false, y: 390 },
  ];

  for (const line of lines) {
    page.drawText(line.text, {
      x: 56,
      y: line.y,
      size: line.size,
      font: line.isBold ? bold : font,
      color: rgb(0.09, 0.13, 0.17),
    });
  }

  const bytes = await pdf.save();
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="offerprint-authorization-letter.pdf"',
      "Cache-Control": "private, no-store",
    },
  });
}
