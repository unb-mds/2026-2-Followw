from sigaa_client import EnrollmentReceipt, SummerEnrollmentReceipt


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _lines_for_receipt(
    receipt: EnrollmentReceipt | SummerEnrollmentReceipt,
) -> list[str]:
    if isinstance(receipt, SummerEnrollmentReceipt):
        lines = [
            "Comprovante de Matricula em Turma de Ferias (SIGAA UnB)",
            f"Periodo letivo: {receipt.semester}",
        ]
        if receipt.verification_code:
            lines.append(f"Codigo de verificacao: {receipt.verification_code}")
        lines.append("")
        if not receipt.classrooms:
            lines.append("Nenhuma turma registrada no comprovante.")
        for item in receipt.classrooms:
            detail = (
                f"{item.subject_code} - {item.subject_name} | "
                f"Turma {item.number} | {item.status}"
            )
            lines.append(detail[:95])
            meta = " | ".join(part for part in (item.schedule, item.room) if part)
            if meta:
                lines.append(f"  {meta}"[:95])
        return lines

    lines = [
        f"Comprovante de Solicitacao de Matricula N {receipt.number} (SIGAA UnB)",
        f"Periodo letivo: {receipt.semester}",
        "",
    ]
    if not receipt.classrooms:
        lines.append("Nenhuma turma registrada no comprovante.")
    for item in receipt.classrooms:
        tag = " (REMATRICULA)" if item.re_enrollment else ""
        detail = (
            f"{item.subject_code} - {item.subject_name}{tag} | "
            f"Turma {item.number} | {item.status}"
        )
        lines.append(detail[:95])
    return lines


def build_enrollment_receipt_pdf(
    receipt: EnrollmentReceipt | SummerEnrollmentReceipt,
) -> bytes:
    """Gera um PDF de uma página com os dados reais do comprovante do SIGAA."""
    lines = _lines_for_receipt(receipt)
    commands = " T* ".join(f"({_pdf_escape(line)}) Tj" for line in lines)
    content = f"BT /F1 10 Tf 16 TL 42 790 Td {commands} ET".encode(
        "cp1252", errors="replace"
    )
    objects = (
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
            b"/Resources << /Font << /F1 5 0 R >> >> >>"
        ),
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content),
        (
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica "
            b"/Encoding /WinAnsiEncoding >>"
        ),
    )
    pdf = b"%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    entries = b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    size = len(objects) + 1
    return pdf + (
        b"xref\n0 %d\n0000000000 65535 f \n%strailer\n"
        b"<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n"
        % (size, entries, size, len(pdf))
    )
