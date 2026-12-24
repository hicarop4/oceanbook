"""Gera PDFs de teste em formatos diferentes. Uso: python scripts/make_samples.py"""
from pathlib import Path

import fitz
from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4, A5, landscape
from reportlab.pdfgen import canvas

OUT = Path(__file__).resolve().parent.parent / "tests" / "pdfs"
OUT.mkdir(parents=True, exist_ok=True)
WIDE = (960, 540)
LOREM = ("A leitura pede luz, tempo e um lugar para apoiar o livro. "
         "Cada folha virada muda um pouco a sombra sobre a mesa. ")


def page(c, size, n, label, color):
    w, h = size
    c.setPageSize(size)
    c.setFillColor(HexColor(color))
    c.rect(0, h * 0.86, w, h * 0.14, stroke=0, fill=1)
    c.setFillColor(white)
    c.setFont("Helvetica-Bold", min(w, h) * 0.05)
    c.drawString(w * 0.08, h * 0.905, f"{label}, página {n}")
    c.setFillColor(HexColor("#222222"))
    fs = min(w, h) * 0.026
    c.setFont("Times-Roman", fs)
    words, line, y = (LOREM * 12).split(), "", h * 0.79
    for word in words:
        if c.stringWidth(line + word, "Times-Roman", fs) > w * 0.84:
            c.drawString(w * 0.08, y, line)
            line, y = "", y - fs * 1.5
            if y < h * 0.12:
                break
        line += word + " "
    # marcas de canto para conferir corte, rotação e espelhamento
    c.setFont("Helvetica-Bold", fs)
    for x, yy, t in [(4, h - fs - 2, "SE"), (w - fs * 2, h - fs - 2, "SD"), (4, 5, "IE"), (w - fs * 2, 5, "ID")]:
        c.setFillColor(white if yy > h / 2 else HexColor("#aa2222"))
        c.drawString(x, yy, t)
    c.setFillColor(HexColor("#222222"))
    c.drawCentredString(w / 2, h * 0.05, str(n))
    c.showPage()


def make(name, sizes, label, color):
    c = canvas.Canvas(str(OUT / name), pagesize=sizes[0])
    c.setTitle(label)
    for i, s in enumerate(sizes, 1):
        page(c, s, i, label, color)
    c.save()


make("retrato-a4.pdf", [A4] * 24, "Retrato A4", "#1d5c63")
make("paisagem-16x9.pdf", [WIDE] * 14, "Paisagem 16x9", "#7a3b69")
make("quadrado.pdf", [(500, 500)] * 9, "Quadrado", "#9a5b13")
make("misto.pdf", [A4, A4, landscape(A4), A4, A5, landscape(A4), A4, (300, 900)], "Formatos mistos", "#2f4b7c")
make("em-pe.pdf", [A4] * 6, "Rotacionado 90", "#445522")
make("uma-pagina.pdf", [A4], "Uma página", "#5c1d2e")
make("longo-300.pdf", [A5] * 300, "Longo", "#333366")

# Como um scanner grava: o conteúdo deitado e /Rotate para o leitor pôr em pé.
upright = fitz.open(stream=(OUT / "em-pe.pdf").read_bytes(), filetype="pdf")
sideways = fitz.open()
for source in upright:
    width, height = source.rect.width, source.rect.height
    page = sideways.new_page(width=height, height=width)
    page.show_pdf_page(page.rect, upright, source.number, rotate=90)
    page.set_rotation(90)
sideways.save(OUT / "rotacionado.pdf")
(OUT / "em-pe.pdf").unlink()

protected = fitz.open(OUT / "uma-pagina.pdf")
protected.save(OUT / "com-senha.pdf", encryption=fitz.PDF_ENCRYPT_AES_256, owner_pw="dono", user_pw="livro")
(OUT / "corrompido.pdf").write_bytes(b"isto nao e um pdf")
print(*sorted(p.name for p in OUT.glob("*.pdf")), sep="\n")
