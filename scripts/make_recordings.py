"""Prepara as gravações reais usadas pelo leitor (src/audio/recordings).

Baixa os originais para uma pasta à parte, corta o trecho escolhido, limpa, nivela e grava em MP3.

    python scripts/make_recordings.py <pasta-para-os-originais>

Requer ffmpeg e numpy/scipy. As licenças estão no README e no painel de sons.
"""

import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, sosfilt, sosfiltfilt

RATE = 32000
OUT = Path(__file__).resolve().parent.parent / "src" / "audio" / "recordings"

BSB = "https://bigsoundbank.com/UPLOAD/mp3/{}.mp3"
COMMONS = "https://upload.wikimedia.org/wikipedia/commons/"
HUMPHRIES_STORM = COMMONS + "a/ab/Rhumphries_-_rbh-thunder-storm.ogg"
HUMPHRIES_CLAP = COMMONS + "a/ac/Nosferatu_thunderclap_-_Richard_Humphries.wav"

# Ambientes contínuos: origem, início, duração, corte de graves, volume percebido (LUFS), kbps.
BEDS = {
    "chuva-leve": (BSB.format("0740"), 130.0, 27.0, 200, -24, 96),
    "chuva-forte": (BSB.format("0124"), 2.0, 40.0, 170, -22, 96),
    "mar-calmo": (BSB.format("1448"), 305.0, 50.0, 35, -22, 96),
    "mar-bravo": (BSB.format("2572"), 96.0, 52.0, 30, -21, 96),
    "brisa": (BSB.format("0908"), 6.0, 45.0, 60, -24, 80),
    "ventania": (BSB.format("1450"), 50.0, 42.0, 40, -21, 80),
    "passaros-poucos": (BSB.format("1859"), 20.0, 44.0, 400, -25, 80),
    "passaros-muitos": (BSB.format("1906"), 100.0, 46.0, 400, -23, 80),
    "brasa": (BSB.format("2856"), 38.0, 40.0, 40, -27, 80),
    "fogo-alto": (BSB.format("0987"), 9.0, 29.0, 40, -25, 80),
    "grilo": (BSB.format("1020"), 0.0, 36.0, 1500, -25, 64),
    "grilos-muitos": (BSB.format("1880"), 60.0, 34.0, 700, -25, 80),
}

# Embalam o sono, então não podem crescer nem estalar.
STEADY = {"chuva-leve", "chuva-forte"}

# Trovões: origem, início, duração. O chiado da chuva ao fundo some junto com o estrondo.
CLAPS = {
    "trovao-perto-1": (HUMPHRIES_CLAP, 3.05, 12.0),
    "trovao-perto-2": (HUMPHRIES_STORM, 17.15, 11.0),
    "trovao-perto-3": (HUMPHRIES_STORM, 84.85, 9.0),
    "trovao-perto-4": (HUMPHRIES_STORM, 154.95, 9.5),
    "trovao-longe-1": (HUMPHRIES_STORM, 4.05, 10.0),
    "trovao-longe-2": (HUMPHRIES_STORM, 98.8, 9.0),
    "trovao-longe-3": (BSB.format("3116"), 0.3, 15.0),
}

# Papel: sons curtos, já sem o silêncio das pontas.
SHORTS = {
    "folha-1": BSB.format("2214"),
    "folha-2": BSB.format("2215"),
    "folha-3": BSB.format("2216"),
    "folha-4": BSB.format("0362"),
    "folha-5": BSB.format("0363"),
    "capa-1": BSB.format("1410"),
    "capa-2": BSB.format("1411"),
}


def fetch(url: str, folder: Path) -> Path:
    path = folder / url.rsplit("/", 1)[1]
    if not path.exists():
        subprocess.run(["curl", "-sSfL", "-A", "Mozilla/5.0 (compatible; generic)", "-o", str(path), url], check=True)
    return path


def read(path: Path, start=0.0, seconds=None) -> np.ndarray:
    cut = ["-ss", str(start)] + (["-t", str(seconds)] if seconds else [])
    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", *cut, "-i", str(path), "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)


def filtered(x: np.ndarray, kind: str, hertz: float, order=4) -> np.ndarray:
    return sosfiltfilt(butter(order // 2, hertz, kind, fs=RATE, output="sos"), x, axis=0)


def loudness(x: np.ndarray) -> float:
    """LUFS integrado (BS.1770), com os blocos silenciosos fora da conta."""
    shelf = [[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, 0.73248077421585]]
    at48 = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-ar", "48000", "-f", "f32le", "-"],
        input=x.astype(np.float32).tobytes(), check=True, capture_output=True,
    ).stdout
    y = np.frombuffer(at48, np.float32).reshape(-1, 2).astype(float)
    y = sosfilt(np.array(shelf), y, axis=0)
    y = sosfilt(np.array([[1, -2, 1, 1, -1.99004745483398, 0.99007225036621]]), y, axis=0)
    n = 19200
    power = np.array([np.mean(y[i : i + n] ** 2, axis=0).sum() for i in range(0, max(1, len(y) - n), n // 4)]) + 1e-12
    level = lambda p: -0.691 + 10 * np.log10(np.mean(p))
    kept = power[-0.691 + 10 * np.log10(power) > -70]
    kept = kept[-0.691 + 10 * np.log10(kept) > level(kept) - 10]
    return level(kept)


def limited(x: np.ndarray, ceiling=0.89) -> np.ndarray:
    """Segura só os picos, com subida e descida suaves: um estalo de brasa não rebaixa o resto."""
    n = RATE // 1000
    peak = np.abs(x).max(axis=1)
    blocks = np.pad(peak, (0, -len(peak) % n)).reshape(-1, n).max(axis=1)
    need = np.minimum(1, ceiling / np.maximum(blocks, 1e-9))
    wide = np.array([need[max(0, i - 3) : i + 4].min() for i in range(len(need))])
    smooth = np.convolve(np.pad(wide, 3, "edge"), np.ones(7) / 7, "valid")
    gain = np.interp(np.arange(len(x)), np.arange(len(smooth)) * n + n / 2, np.minimum(smooth, wide))
    return x * gain[:, None]


def steady(x: np.ndarray, crest=4.0) -> np.ndarray:
    """Volume igual do começo ao fim. Gotas que saltam mais de `crest` vezes o nível médio são abaixadas."""
    for _ in range(3):
        # Em blocos de 10 ms, suavizados por mais de um segundo.
        n = RATE // 100
        power = (x[: len(x) // n * n] ** 2).mean(axis=1).reshape(-1, n).mean(axis=1)
        level = np.sqrt(gaussian_filter1d(power, 60, mode="nearest"))
        x = x / np.interp(np.arange(len(x)), np.arange(len(level)) * n + n / 2, level)[:, None]
        x = limited(x, crest)
    return x


def write(name: str, x: np.ndarray, kbps: int, channels=2) -> None:
    subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-ac", str(channels),
         "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-map_metadata", "-1", str(OUT / f"{name}.mp3")],
        input=x.astype(np.float32).tobytes(), check=True,
    )
    print(f"{name:18} {len(x) / RATE:5.1f}s  {loudness(x):6.1f} LUFS  pico {np.abs(x).max():.2f}  {(OUT / f'{name}.mp3').stat().st_size / 1000:.0f} KB")


def bed(name: str, folder: Path) -> None:
    url, start, seconds, low, target, kbps = BEDS[name]
    x = filtered(read(fetch(url, folder), start, seconds), "highpass", low)
    if name in STEADY:
        x = steady(x)
    x *= 10 ** ((target - loudness(x)) / 20)
    write(name, limited(x), kbps)


def clap(name: str, folder: Path) -> None:
    url, start, seconds = CLAPS[name]
    x = filtered(read(fetch(url, folder), start, seconds), "highpass", 28)
    t = np.arange(len(x)) / RATE
    # O estalo fica inteiro; depois dele o agudo que resta é só chuva, e sai aos poucos.
    peak = np.abs(filtered(x, "highpass", 1000)).max(axis=1).argmax() / RATE
    dark = np.clip((t - peak - 0.9) / 2.2, 0, 1)[:, None]
    x = x * (1 - dark) + filtered(x, "lowpass", 900) * dark
    # Um pouco mais de presença: caixas pequenas quase não reproduzem o grave do trovão.
    x += 0.9 * filtered(x, "highpass", 900, 2)
    fade = np.clip(t / 0.02, 0, 1) * np.clip((seconds - t) / (seconds * 0.35), 0, 1) ** 1.5
    x *= fade[:, None]
    x *= 0.95 / np.sort(np.abs(x).max(axis=1))[-RATE // 200]
    write(name, limited(x, 0.95), 96)


def short(name: str, folder: Path) -> None:
    x = filtered(read(fetch(SHORTS[name], folder)), "highpass", 90)
    level = np.abs(x).max(axis=1)
    loud = np.flatnonzero(level > level.max() * 0.03)
    x = x[max(0, loud[0] - RATE // 100) : loud[-1] + RATE // 20]
    t = np.arange(len(x))
    x *= (np.clip(t / 160, 0, 1) * np.clip((len(x) - t) / 1600, 0, 1))[:, None]
    write(name, x * 0.8 / np.abs(x).max(), 64, channels=1)


if __name__ == "__main__":
    originals = Path(sys.argv[1])
    originals.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [(bed, n) for n in BEDS] + [(clap, n) for n in CLAPS] + [(short, n) for n in SHORTS]
    for url in {v[0] for v in (*BEDS.values(), *CLAPS.values())} | set(SHORTS.values()):
        fetch(url, originals)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda job: job[0](job[1], originals), jobs))
    print(f"total {sum(f.stat().st_size for f in OUT.glob('*.mp3')) / 1e6:.2f} MB")
