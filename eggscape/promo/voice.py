# Makes the spoken lines with Kokoro, a text-to-speech model that runs on this machine (an AI voice, not a person).
# usage: python3 voice.py [key ...]     no keys = every line in voice-lines.json
# needs: pip install kokoro-onnx soundfile, ffmpeg, and the two Kokoro v1.0 model files in KOKORO_DIR (default ./tts):
#        kokoro-v1.0.onnx and voices-v1.0.bin
# The voice is an even mix of the "af_heart" and "af_sarah" voices at speed 1.1, with a light tone lift and compression.
import sys, os, json, subprocess, tempfile, soundfile as sf
from kokoro_onnx import Kokoro
here = os.path.dirname(os.path.abspath(__file__))
tts = os.environ.get("KOKORO_DIR", os.path.join(here, "tts"))
out = os.path.join(os.environ.get("PROMO_WORK", os.path.join(here, "work")), "vo")
os.makedirs(out, exist_ok=True)
lines = json.load(open(os.path.join(here, "voice-lines.json")))
k = Kokoro(os.path.join(tts, "kokoro-v1.0.onnx"), os.path.join(tts, "voices-v1.0.bin"))
voice = 0.5 * k.get_voice_style("af_heart") + 0.5 * k.get_voice_style("af_sarah")
AF = "highpass=f=70,equalizer=f=190:t=q:w=1:g=1.8,equalizer=f=4200:t=q:w=1.2:g=2.2,acompressor=threshold=-20dB:ratio=2.5:attack=6:release=90:makeup=1.5"
for key in (sys.argv[1:] or lines.keys()):
    samples, sr = k.create(lines[key], voice=voice, speed=1.1, lang="en-us")
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        sf.write(tmp.name, samples, sr)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp.name, "-af", AF, "-ar", str(sr), "-ac", "1", "-c:a", "pcm_s16le", os.path.join(out, key + ".wav")], check=True)
    print(key, round(len(samples) / sr, 2), "s")
