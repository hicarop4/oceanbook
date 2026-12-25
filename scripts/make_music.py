"""Grava as músicas compostas em scripts/musicas e gera os MP3 que o site toca.

Uso: deixe `npm run dev` aberto, rode `python scripts/make_music.py [porta]` e abra no Chrome
http://localhost:<porta>/scripts/musicas/. Termina sozinho quando todos os trechos chegarem.

Tocar as notas na hora pesava demais no celular, e o som falhava. Requer ffmpeg e numpy.
"""

import shutil
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import numpy as np

OUT = Path(__file__).parent.parent / "src" / "audio" / "recordings"
NAMES = {f"{track}-{part}" for track in ("lofi-tarde", "lofi-madrugada", "piano", "bossa") for part in (1, 2)}
PORT = sys.argv[1] if len(sys.argv) > 1 else "5173"
missing = set(NAMES)
# Mudar o projeto no meio faria o servidor recarregar a página e recomeçar a gravação.
DRAFTS = Path(tempfile.mkdtemp())


class Receiver(BaseHTTPRequestHandler):
    def reply(self, code: int) -> None:
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", f"http://localhost:{PORT}")
        self.end_headers()

    def do_POST(self) -> None:
        name = self.path.strip("/")
        if name not in NAMES:
            return self.reply(404)
        sound = np.frombuffer(self.rfile.read(int(self.headers["Content-Length"])), dtype="<f4")
        peak = float(np.abs(sound).max())
        subprocess.run(
            ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", "48000", "-ac", "2", "-i", "-", "-ar", "32000",
             "-c:a", "libmp3lame", "-b:a", "80k", "-map_metadata", "-1", str(DRAFTS / f"{name}.mp3")],
            input=sound.tobytes(), check=True,
        )
        missing.discard(name)
        print(f"{name}: {len(sound) / 96000:.1f} s, pico {peak:.2f}", flush=True)
        self.reply(204)


server = HTTPServer(("127.0.0.1", 5182), Receiver)
while missing:
    server.handle_request()
for draft in DRAFTS.iterdir():
    shutil.move(draft, OUT / draft.name)
DRAFTS.rmdir()
